<#
.SYNOPSIS
  LEVI Leveling database deployment, one gated stage per run (docs/REMOTE_DEPLOYMENT_RUNBOOK.md).

.DESCRIPTION
  Stages, in order. Each one stops at the first problem and appends to the execution log.
    Preflight  read-only: file hashes, client/server versions, supabase/deploy/00_preflight.sql
    Backup     pg_dump of schema public into -WorkDir, verified with pg_restore --list
    Reconcile  file 1 in one transaction (+ lock_timeout), then the §9.1 items 1-5 checks   (needs G1)
    Enum       file 2 on its own, then the committed-value check in a new session          (needs G2)
    Batch      files 3-8, one transaction each, schema reload, §9.1 items 6-8 checks      (needs G3)
    Verify     read-only: every acceptance check again

  Emergency path (owner decision, runbook section 5.3):
    BuildRollback  writes WorkDir\levi-os-rollback-*.sql from the verified dump (no database writes)
    Rollback       runs that file as ONE transaction (-ConfirmRollback), then the preflight again

  Connection: $env:DATABASE_URL, the DIRECT or SESSION connection string (port 5432).
  If it is not set, the script asks for it without echoing it. It is never printed or logged.

  Works in Windows PowerShell 5.1 and PowerShell 7.

.EXAMPLE
  .\scripts\deploy\levi-os-deploy.ps1 -Step Preflight -WorkDir D:\levi-deploy
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)]
  [ValidateSet('Preflight', 'Backup', 'Reconcile', 'Enum', 'Batch', 'Verify', 'BuildRollback', 'Rollback')]
  [string]$Step,

  # Required for -Step Rollback (an owner decision; it discards everything written after the backup).
  [switch]$ConfirmRollback,

  # Folder OUTSIDE the repository for the dump and the execution log.
  [Parameter(Mandatory = $true)]
  [string]$WorkDir,

  # Required, and must equal the production ref, to run any stage against production.
  [string]$ConfirmProductionRef = '',

  # Folder holding psql/pg_dump/pg_restore. Default: PATH, then the newest C:\Program Files\PostgreSQL\<n>\bin.
  [string]$PgBin = ''
)

Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'

$ProductionRef = 'ecmetptkxmrpduqhmsxo'
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$Migrations = Join-Path $RepoRoot 'supabase\migrations'
$DeployDir = Join-Path $RepoRoot 'supabase\deploy'
$Batch = @(
  '20260913120000_quest_core_reconciliation.sql',
  '20260918093000_xp_source_achievement.sql',
  '20260918100000_core_loop_engine.sql',
  '20260918110000_plan_edit_grants.sql',
  '20260918120000_day_review_backfill.sql',
  '20260918130000_focus_sessions_and_ordering.sql',
  '20261018090000_action_history_and_analytics.sql',
  '20261129120000_ai_side_quests.sql'
)

function Write-Step([string]$Text) { Write-Host "==> $Text" -ForegroundColor Cyan }
function Write-Ok([string]$Text) { Write-Host "    ok  $Text" -ForegroundColor Green }
function Stop-Deploy([string]$Text) {
  Add-LogRow $Step '' '' 'STOPPED' $Text
  Write-Host ''
  Write-Host "STOP: $Text" -ForegroundColor Red
  Write-Host 'Change nothing else. Capture the message above and bring it to the owner (runbook section 10).' -ForegroundColor Red
  exit 1
}

# ---------------------------------------------------------------- work folder
$WorkDir = [IO.Path]::GetFullPath($WorkDir)
if ($WorkDir.TrimEnd('\').StartsWith($RepoRoot.TrimEnd('\'), [StringComparison]::OrdinalIgnoreCase)) {
  throw "WorkDir must be outside the repository; dumps and logs never go into Git."
}
if (-not (Test-Path $WorkDir)) { New-Item -ItemType Directory -Path $WorkDir | Out-Null }
$LogPath = Join-Path $WorkDir 'levi-os-deploy-log.md'
if (-not (Test-Path $LogPath)) {
  @('# LEVI Leveling deployment execution log', '',
    '| UTC | Stage | File | SHA-256 | Result | Detail |',
    '| --- | --- | --- | --- | --- | --- |') | Set-Content -Path $LogPath -Encoding UTF8
}
function Add-LogRow([string]$Stage, [string]$File, [string]$Hash, [string]$Result, [string]$Detail) {
  $clean = ($Detail -replace '\|', '/' -replace '\r?\n', ' <br> ')
  if ($clean.Length -gt 1500) { $clean = $clean.Substring(0, 1500) + ' ...' }
  $row = '| {0} | {1} | {2} | {3} | {4} | {5} |' -f (Get-Date).ToUniversalTime().ToString('yyyy-MM-dd HH:mm:ss'), $Stage, $File, $Hash, $Result, $clean
  Add-Content -Path $LogPath -Value $row -Encoding UTF8
}

# ---------------------------------------------------------------- client tools
function Find-PgTool([string]$Name) {
  if ($PgBin) {
    $candidate = Join-Path $PgBin "$Name.exe"
    if (Test-Path $candidate) { return $candidate }
    throw "$Name.exe not found in -PgBin $PgBin"
  }
  $cmd = Get-Command $Name -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  $base = 'C:\Program Files\PostgreSQL'
  if (Test-Path $base) {
    $dirs = @(Get-ChildItem $base -Directory | Where-Object { $_.Name -match '^\d+$' } | Sort-Object { [int]$_.Name } -Descending)
    foreach ($d in $dirs) {
      $candidate = Join-Path $d.FullName "bin\$Name.exe"
      if (Test-Path $candidate) { return $candidate }
    }
  }
  throw "$Name was not found. Install the PostgreSQL client tools or pass -PgBin."
}
$Psql = Find-PgTool 'psql'

# ---------------------------------------------------------------- connection
if ([string]::IsNullOrWhiteSpace($env:DATABASE_URL)) {
  $secure = Read-Host -Prompt 'Direct/session connection string (input hidden)' -AsSecureString
  $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  try { $env:DATABASE_URL = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
}
if ([string]::IsNullOrWhiteSpace($env:DATABASE_URL)) { throw 'DATABASE_URL is not set - aborting' }
if ($env:DATABASE_URL -notmatch '^postgres(ql)?://') { throw 'DATABASE_URL must be a postgres:// or postgresql:// connection string.' }
if ($env:DATABASE_URL -match ':6543(/|\?|$)') {
  throw 'This is the transaction pooler (port 6543). Use the direct or session connection string (port 5432).'
}
$IsProduction = $env:DATABASE_URL -match [regex]::Escape($ProductionRef)
if ($IsProduction) {
  if ($ConfirmProductionRef -ne $ProductionRef) {
    throw "The connection string points at the PRODUCTION project. Re-run with -ConfirmProductionRef $ProductionRef once the gate for this stage is approved."
  }
  $TargetLabel = "PRODUCTION ($ProductionRef)"
} else {
  $TargetLabel = 'non-production target'
}
$env:PGCONNECT_TIMEOUT = '15'
$env:PGAPPNAME = 'levi-os-deploy'

# Runs psql; returns @{ Code; Output }. Never echoes the connection string.
function Invoke-Psql([string[]]$Arguments) {
  $previous = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    $output = & $Psql -X -d $env:DATABASE_URL -v ON_ERROR_STOP=1 @Arguments 2>&1 | ForEach-Object { "$_" } | Out-String
    $code = $LASTEXITCODE
  } finally { $ErrorActionPreference = $previous }
  return @{ Code = $code; Output = $output.Trim() }
}
function Invoke-Check([string]$File, [string]$Label) {
  $result = Invoke-Psql @('-q', '-t', '-A', '-f', (Join-Path $DeployDir $File))
  if ($result.Code -ne 0) {
    Add-LogRow $Step $File '' 'FAILED' $result.Output
    Write-Host $result.Output
    Stop-Deploy "$Label failed."
  }
  $last = @($result.Output -split '\r?\n' | Where-Object { $_ -match 'PASSED' })
  Add-LogRow $Step $File '' 'PASSED' ($last -join ' ')
  Write-Ok $Label
}

# ---------------------------------------------------------------- integrity
function Test-BatchHashes {
  $manifest = @{}
  foreach ($line in Get-Content (Join-Path $DeployDir 'batch.sha256')) {
    if ($line -match '^([0-9A-Fa-f]{64})\s+(\S+)$') { $manifest[$Matches[2]] = $Matches[1].ToUpperInvariant() }
  }
  foreach ($name in $Batch) {
    if (-not $manifest.ContainsKey($name)) { Stop-Deploy "S7: $name is not in supabase/deploy/batch.sha256." }
    $actual = (Get-FileHash -Algorithm SHA256 (Join-Path $Migrations $name)).Hash
    if ($actual -ne $manifest[$name]) { Stop-Deploy "S7: $name has SHA-256 $actual, expected $($manifest[$name])." }
  }
  Write-Ok "the $($Batch.Count) batch files match supabase/deploy/batch.sha256"
}

function Test-BackupPresent {
  $marker = Join-Path $WorkDir 'backup.verified'
  if (-not (Test-Path $marker)) { Stop-Deploy 'P5/S6: no verified backup in WorkDir. Run -Step Backup first.' }
  $fields = (Get-Content $marker -Raw).Trim() -split '\s+'
  $dump = Join-Path $WorkDir $fields[1]
  if (-not (Test-Path $dump) -or (Get-FileHash -Algorithm SHA256 $dump).Hash -ne $fields[0]) {
    Stop-Deploy "S6: the verified dump $($fields[1]) is missing or changed since it was verified."
  }
  Write-Ok "verified backup present: $($fields[1])"
}

# Applies one batch file. -SingleTransaction wraps it with a 5 s lock_timeout.
#  A file that already succeeded (marker in WorkDir) is never applied again, so a
#  stopped batch resumes at the failed file only (runbook section 5.2).
function Invoke-Migration([string]$Name, [switch]$SingleTransaction) {
  $file = Join-Path $Migrations $Name
  $hash = (Get-FileHash -Algorithm SHA256 $file).Hash
  $marker = Join-Path $WorkDir "applied-$Name.txt"
  if (Test-Path $marker) {
    Write-Ok "$Name already applied earlier in this deployment (marker in WorkDir); not re-run"
    return
  }
  if ($SingleTransaction) {
    $result = Invoke-Psql @('-q', '-1', '-c', "set local lock_timeout = '5s';", '-f', $file)
    $mode = 'one transaction'
  } else {
    $result = Invoke-Psql @('-q', '-f', $file)
    $mode = 'alone'
  }
  if ($result.Code -ne 0) {
    Add-LogRow $Step $Name $hash 'ROLLED BACK' $result.Output
    Write-Host $result.Output
    if ($result.Output -match 'lock timeout') {
      Stop-Deploy "$Name hit the 5 s lock timeout and rolled back; nothing from it was applied. This is the one retry case: re-run this stage at a quieter moment, and stop if it recurs."
    }
    Stop-Deploy "$Name failed and its transaction rolled back (S1). Earlier files stay applied."
  }
  "$hash $((Get-Date).ToUniversalTime().ToString('o'))" | Set-Content -Path $marker -Encoding ASCII
  Add-LogRow $Step $Name $hash 'APPLIED' $mode
  Write-Ok "applied $Name ($mode)"
}

function Get-ServerMajor {
  $r = Invoke-Psql @('-q', '-t', '-A', '-c', "select current_setting('server_version_num')::int / 10000")
  if ($r.Code -ne 0) { Write-Host $r.Output; Stop-Deploy 'Could not connect to the target.' }
  return [int]($r.Output -split '\r?\n' | Select-Object -Last 1)
}
function Get-ClientMajor([string]$Tool) {
  $v = & $Tool --version
  if ("$v" -match '(\d+)(\.\d+)?') { return [int]$Matches[1] }
  throw "Could not read the version of $Tool"
}

# ---------------------------------------------------------------- stages
Write-Host "LEVI Leveling deploy - stage $Step - $TargetLabel" -ForegroundColor Yellow
Add-LogRow $Step '' '' 'START' $TargetLabel

switch ($Step) {
  'Preflight' {
    Write-Step 'File integrity (P3)'
    Test-BatchHashes
    Write-Step 'Client and server versions'
    $server = Get-ServerMajor
    foreach ($tool in @($Psql, (Find-PgTool 'pg_dump'), (Find-PgTool 'pg_restore'))) {
      $client = Get-ClientMajor $tool
      if ($client -lt $server) { Stop-Deploy "$(Split-Path $tool -Leaf) is version $client but the server is $server; install client tools >= $server." }
    }
    Write-Ok "server PostgreSQL $server; client tools are new enough"
    Write-Step 'Read-only premise checks (P9)'
    Invoke-Check '00_preflight.sql' 'preflight'
    Write-Host "`nPreflight passed. Next: -Step Backup." -ForegroundColor Green
  }

  'Backup' {
    $PgDump = Find-PgTool 'pg_dump'
    $PgRestore = Find-PgTool 'pg_restore'
    $name = 'levi-pre-reconcile-{0}.dump' -f (Get-Date).ToUniversalTime().ToString('yyyyMMdd-HHmmss')
    $dump = Join-Path $WorkDir $name
    Write-Step "pg_dump of schema public -> $name"
    $previous = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    try {
      $out = & $PgDump --dbname=$env:DATABASE_URL --format=custom --schema=public --no-password --file=$dump 2>&1 | ForEach-Object { "$_" } | Out-String
      $code = $LASTEXITCODE
    } finally { $ErrorActionPreference = $previous }
    if ($code -ne 0 -or -not (Test-Path $dump) -or (Get-Item $dump).Length -eq 0) {
      Write-Host $out
      Stop-Deploy 'S6: pg_dump failed or produced an empty file.'
    }
    Write-Step 'Verify the dump (pg_restore --list)'
    $previous = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    try { $toc = & $PgRestore --list $dump 2>&1 | ForEach-Object { "$_" }; $code = $LASTEXITCODE }
    finally { $ErrorActionPreference = $previous }
    if ($code -ne 0) { Write-Host ($toc | Out-String); Stop-Deploy 'S6: pg_restore could not read the dump.' }
    $missing = @()
    foreach ($t in 'profiles', 'quests', 'quest_steps', 'xp_ledger') {
      foreach ($kind in 'TABLE', 'TABLE DATA') {
        $pattern = ' ' + $kind + ' public ' + [regex]::Escape($t) + ' '
        if (-not ($toc | Select-String -SimpleMatch -Pattern $pattern -Quiet)) { $missing += "$kind $t" }
      }
    }
    if ($missing.Count -gt 0) { Stop-Deploy ('S6: dump rejected; missing entries: ' + ($missing -join ', ')) }
    $hash = (Get-FileHash -Algorithm SHA256 $dump).Hash
    "$hash $name" | Set-Content -Path (Join-Path $WorkDir 'backup.verified') -Encoding ASCII
    Add-LogRow $Step $name $hash 'VERIFIED' ("{0} TOC entries; TABLE + TABLE DATA for profiles, quests, quest_steps, xp_ledger" -f @($toc).Count)
    Write-Ok "dump verified ($(@($toc).Count) entries, $([math]::Round((Get-Item $dump).Length / 1KB)) KB). Keep it outside Git; treat it as sensitive."
    Write-Host "`nBackup done. Next: owner confirms PITR (P5) and approves G1, then -Step Reconcile." -ForegroundColor Green
  }

  'Reconcile' {
    Test-BatchHashes
    Test-BackupPresent
    if (-not (Test-Path (Join-Path $WorkDir "applied-$($Batch[0]).txt"))) {
      Write-Step 'Preflight again (the state must not have moved since)'
      Invoke-Check '00_preflight.sql' 'preflight'
    }
    Write-Step 'File 1 of 7 in one transaction'
    Invoke-Migration $Batch[0] -SingleTransaction
    Write-Step 'Acceptance checks, section 9.1 items 1-5'
    Invoke-Check '10_after_reconcile.sql' 'after-reconcile checks'
    Write-Host "`nReconciliation applied and checked. Next: owner approves G2, then -Step Enum." -ForegroundColor Green
  }

  'Enum' {
    Test-BatchHashes
    Write-Step 'State check: the reconciliation is in place'
    Invoke-Check '10_after_reconcile.sql' 'after-reconcile checks'
    Write-Step 'File 2 of 7 on its own (commits immediately)'
    Invoke-Migration $Batch[1]
    Write-Step 'Committed-value check in a new session'
    Invoke-Check '20_after_enum.sql' 'enum check'
    Write-Host "`nEnum committed. Next: owner approves G3, then -Step Batch." -ForegroundColor Green
  }

  'Batch' {
    Test-BatchHashes
    Write-Step 'State check: the enum value is committed'
    Invoke-Check '20_after_enum.sql' 'enum check'
    Write-Step 'Files 3-8, one transaction each'
    for ($i = 2; $i -lt $Batch.Count; $i++) { Invoke-Migration $Batch[$i] -SingleTransaction }
    Write-Step 'Ask PostgREST to reload the schema'
    $r = Invoke-Psql @('-q', '-c', "notify pgrst, 'reload schema';")
    if ($r.Code -ne 0) { Write-Host $r.Output; Stop-Deploy 'notify pgrst failed.' }
    Add-LogRow $Step '' '' 'DONE' "notify pgrst, 'reload schema'"
    Write-Ok 'schema reload requested'
    Write-Step 'Acceptance checks, section 9.1 items 6-8'
    Invoke-Check '30_after_batch.sql' 'after-batch checks'
    Write-Host "`nBatch applied and checked. Next: the app smoke tests (runbook 9.2), then -Step Verify." -ForegroundColor Green
  }

  'Verify' {
    Invoke-Check '10_after_reconcile.sql' 'after-reconcile checks'
    Invoke-Check '20_after_enum.sql' 'enum check'
    Invoke-Check '30_after_batch.sql' 'after-batch checks'
    Write-Host "`nAll acceptance checks pass." -ForegroundColor Green
  }

  'BuildRollback' {
    Test-BackupPresent
    $PgRestore = Find-PgTool 'pg_restore'
    $dumpName = ((Get-Content (Join-Path $WorkDir 'backup.verified') -Raw).Trim() -split '\s+')[1]
    $dump = Join-Path $WorkDir $dumpName
    $stamp = (Get-Date).ToUniversalTime().ToString('yyyyMMdd-HHmmss')
    Write-Step 'Filter the dump''s table of contents'
    $previous = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    try { $toc = @(& $PgRestore --list $dump 2>&1 | ForEach-Object { "$_" }); $code = $LASTEXITCODE }
    finally { $ErrorActionPreference = $previous }
    if ($code -ne 0) { Stop-Deploy 'pg_restore could not read the dump.' }
    # Never touch schema public itself, and keep handle_new_user(): the trigger on
    # auth.users depends on it (the batch does not change it) and postgres cannot
    # drop that trigger on a hosted project.
    $excluded = @($toc | Where-Object {
        $_ -match '^\d+; .* (SCHEMA - public|COMMENT - SCHEMA public|ACL - SCHEMA public) ' -or
        $_ -match '^\d+; .* FUNCTION public handle_new_user\(' -or
        $_ -match '^\d+; .* ACL public FUNCTION handle_new_user\(' })
    $kept = @($toc | Where-Object { $excluded -notcontains $_ })
    $listFile = Join-Path $WorkDir "rollback-$stamp.list"
    $kept | Set-Content -Path $listFile -Encoding ASCII
    Write-Ok ("excluded {0} entries: schema public, its comment/ACL, handle_new_user() and its ACL" -f $excluded.Count)

    Write-Step 'Render the restore as SQL (part 2)'
    $part2 = Join-Path $WorkDir "rollback-$stamp.part2.sql"
    $previous = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    try { $out = & $PgRestore --clean --if-exists --no-owner -L $listFile -f $part2 $dump 2>&1 | Out-String; $code = $LASTEXITCODE }
    finally { $ErrorActionPreference = $previous }
    if ($code -ne 0) { Write-Host $out; Stop-Deploy 'pg_restore could not render the restore script.' }
    # Raw text, never split into lines: function bodies and COPY data must reach the
    # server byte for byte (line-based rewriting changes line endings inside bodies).
    $utf8 = New-Object Text.UTF8Encoding($false)
    $restoreSql = [IO.File]::ReadAllText($part2, $utf8)
    if ($restoreSql -match '(?m)^\s*(DROP|CREATE) SCHEMA\b') {
      Stop-Deploy 'The rendered restore still drops or creates a schema; refusing.'
    }
    $server = Get-ServerMajor
    if ($server -lt 17) {
      # transaction_timeout exists from PostgreSQL 17; newer pg_restore always emits it.
      $restoreSql = [regex]::Replace($restoreSql, '(?m)^SET transaction_timeout = 0;\r?\n', '')
      Write-Ok "server is PostgreSQL ${server}: removed the PG17+ 'SET transaction_timeout' line"
    }

    $rollback = Join-Path $WorkDir "levi-os-rollback-$stamp.sql"
    $header = @(
      '-- LEVI Leveling rollback, generated by levi-os-deploy.ps1 -Step BuildRollback',
      "-- Source dump: $dumpName",
      '-- Run ONLY with: levi-os-deploy.ps1 -Step Rollback -ConfirmRollback (one transaction).',
      '-- Part 1: supabase/deploy/rollback/01_remove_batch_objects.sql',
      '-- Part 2: pg_restore --clean --if-exists --no-owner of the dump, filtered list',
      '\set ON_ERROR_STOP on', '')
    $part1 = [IO.File]::ReadAllText((Join-Path $DeployDir 'rollback\01_remove_batch_objects.sql'), $utf8)
    $text = ($header -join "`n") + "`n" + $part1.TrimEnd() + "`n`n-- ---- part 2 ----`n" + $restoreSql
    [IO.File]::WriteAllText($rollback, $text, $utf8)
    Remove-Item $part2
    $hash = (Get-FileHash -Algorithm SHA256 $rollback).Hash
    "$hash $(Split-Path $rollback -Leaf)" | Set-Content -Path (Join-Path $WorkDir 'rollback.ready') -Encoding ASCII
    $drops = ([regex]::Matches($restoreSql, '(?m)^DROP ')).Count
    Add-LogRow $Step (Split-Path $rollback -Leaf) $hash 'BUILT' "$drops DROP statements in part 2; nothing executed"
    Write-Ok "wrote $(Split-Path $rollback -Leaf). Review it before any rollback; it contains the backed-up rows."
  }

  'Rollback' {
    if (-not $ConfirmRollback) { throw 'Rollback discards every change and every row written after the backup. Re-run with -ConfirmRollback once the owner has decided.' }
    $ready = Join-Path $WorkDir 'rollback.ready'
    if (-not (Test-Path $ready)) { Stop-Deploy 'No rollback file. Run -Step BuildRollback first and review it.' }
    $fields = (Get-Content $ready -Raw).Trim() -split '\s+'
    $file = Join-Path $WorkDir $fields[1]
    if (-not (Test-Path $file) -or (Get-FileHash -Algorithm SHA256 $file).Hash -ne $fields[0]) { Stop-Deploy 'The rollback file is missing or changed since it was built.' }
    Write-Step "Run $($fields[1]) as one transaction"
    $result = Invoke-Psql @('-q', '-1', '-f', $file)
    if ($result.Code -ne 0) {
      Add-LogRow $Step $fields[1] $fields[0] 'ROLLED BACK' $result.Output
      Write-Host $result.Output
      Stop-Deploy 'The rollback failed and its transaction rolled back: the database is exactly as it was before this stage.'
    }
    Add-LogRow $Step $fields[1] $fields[0] 'APPLIED' 'one transaction'
    Write-Ok 'rollback committed'
    foreach ($m in @(Get-ChildItem $WorkDir -Filter 'applied-*.txt')) { Rename-Item $m.FullName ($m.Name -replace '\.txt$', '.rolledback') }
    Write-Step 'The pre-batch premise holds again'
    Invoke-Check '00_preflight.sql' 'preflight after rollback'
    Write-Host "`nRolled back to the backup. Ask PostgREST to reload: notify pgrst, 'reload schema';" -ForegroundColor Green
    $r = Invoke-Psql @('-q', '-c', "notify pgrst, 'reload schema';")
    if ($r.Code -eq 0) { Write-Ok 'schema reload requested' }
  }
}
Add-LogRow $Step '' '' 'END' 'stage completed'
Write-Host "Log: $LogPath"

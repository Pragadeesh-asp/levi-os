<#
.SYNOPSIS
  Turns a NEW, EMPTY throwaway Supabase project into the audited pre-batch state,
  so the real deployment stages can be rehearsed on hosted Supabase (runbook §5.4).

.DESCRIPTION
  Applies, as the project's `postgres` role, the three files the audited remote
  already carries (initial_core, quest_engine, phase2_hardening) and the
  rehearsal seed data (two test users and a few quests). Refuses the production
  project, the transaction pooler, and any project whose schema public already
  has a `quests` table.

  Connection: $env:DATABASE_URL = the throwaway project's DIRECT or SESSION
  connection string (port 5432). Asked for (hidden) if unset; never printed.

.EXAMPLE
  .\scripts\deploy\prepare-throwaway.ps1
#>
[CmdletBinding()]
param([string]$PgBin = '')

Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'
$ProductionRef = 'ecmetptkxmrpduqhmsxo'
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path

if ([string]::IsNullOrWhiteSpace($env:DATABASE_URL)) {
  $secure = Read-Host -Prompt 'THROWAWAY project connection string (input hidden)' -AsSecureString
  $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  try { $env:DATABASE_URL = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
}
if ($env:DATABASE_URL -match [regex]::Escape($ProductionRef)) { throw 'This is the PRODUCTION project. prepare-throwaway never runs there.' }
if ($env:DATABASE_URL -notmatch '^postgres(ql)?://') { throw 'DATABASE_URL must be a postgres:// connection string.' }
if ($env:DATABASE_URL -match ':6543(/|\?|$)') { throw 'Use the direct or session connection string (port 5432), not the transaction pooler.' }

if ($PgBin) { $Psql = Join-Path $PgBin 'psql.exe' }
else {
  $cmd = Get-Command psql -ErrorAction SilentlyContinue
  if ($cmd) { $Psql = $cmd.Source }
  else {
    $dir = @(Get-ChildItem 'C:\Program Files\PostgreSQL' -Directory -ErrorAction SilentlyContinue | Where-Object { $_.Name -match '^\d+$' } | Sort-Object { [int]$_.Name } -Descending | Select-Object -First 1)
    if ($dir.Count -eq 0) { throw 'psql not found; pass -PgBin.' }
    $Psql = Join-Path $dir[0].FullName 'bin\psql.exe'
  }
}

function Invoke-File([string]$Path, [string]$Label) {
  $previous = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
  try { $out = & $Psql -X -d $env:DATABASE_URL -v ON_ERROR_STOP=1 -q -1 -f $Path 2>&1 | ForEach-Object { "$_" } | Out-String; $code = $LASTEXITCODE }
  finally { $ErrorActionPreference = $previous }
  if ($code -ne 0) { Write-Host $out; throw "$Label failed (its transaction rolled back)." }
  Write-Host "    ok  $Label" -ForegroundColor Green
}

$previous = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
try { $exists = (& $Psql -X -d $env:DATABASE_URL -t -A -c "select to_regclass('public.quests') is not null" 2>&1 | Out-String).Trim(); $code = $LASTEXITCODE }
finally { $ErrorActionPreference = $previous }
if ($code -ne 0) { Write-Host $exists; throw 'Could not connect.' }
if ($exists -ne 'f') { throw 'This project already has public.quests. Use a NEW, EMPTY throwaway project.' }

Write-Host '==> Building the audited pre-batch state on the throwaway project' -ForegroundColor Cyan
foreach ($f in '202609110001_initial_core.sql', '20260911055031_quest_engine.sql', '20260911140000_phase2_hardening.sql') {
  Invoke-File (Join-Path $RepoRoot "supabase\migrations\$f") $f
}
Invoke-File (Join-Path $RepoRoot 'supabase\deploy\rehearsal\20_seed.sql') 'rehearsal seed (2 test users, quests, one completed subquest)'
Write-Host "`nReady. Now run the stages from runbook section 5.4 against this same connection string." -ForegroundColor Green

# Moves LEVI Leveling's accounts and records into a new, empty Supabase project.
#
#   move-database.ps1            copy everything (the old project is only read)
#   move-database.ps1 -Connect   afterwards: point this PC at the new project and copy
#                                the two settings Vercel needs to the clipboard
#
# Run by the owner, who types the database passwords here; they are never shown or saved.
# The new project gets its tables from this repo's migrations, then the rows, then a check of
# every object and every row against the old project, all in ONE transaction: if anything
# differs, nothing is kept. Other apps' sh_* objects in the old project are left out.
# People's open sign-ins are not copied: everyone signs in once more, with the same password.
param([switch]$Connect)
$ErrorActionPreference = 'Stop'
$oldRef = 'ecmetptkxmrpduqhmsxo'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$utf8 = New-Object System.Text.UTF8Encoding($false)

function Read-NewRef {
    while ($true) {
        $text = Read-Host 'Paste the NEW project''s address (https://....supabase.co)'
        if ($text -match '(?:https://|^\s*)([a-z]{20})(?:\.supabase\.co|\s*$)') {
            if ($Matches[1] -ne $oldRef) { return $Matches[1] }
            Write-Host 'That is the OLD project. Paste the new one.' -ForegroundColor Yellow
        } else { Write-Host 'That does not look like a project address.' -ForegroundColor Yellow }
    }
}

if ($Connect) {
    $ref = Read-NewRef
    do { $key = (Read-Host 'Paste the NEW project''s publishable key (starts with sb_publishable_)').Trim() } until ($key -match '^sb_publishable_\S{20,}$')
    $envFile = Join-Path $root '.env.local'
    $backup = Join-Path $root '.env.old-supabase.local'
    if (-not (Test-Path -LiteralPath $backup)) { Copy-Item -LiteralPath $envFile -Destination $backup }
    $settings = "NEXT_PUBLIC_SUPABASE_URL=https://$ref.supabase.co", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=$key"
    $rest = @(Get-Content -LiteralPath $envFile | Where-Object { $_ -notmatch '^\s*NEXT_PUBLIC_SUPABASE_(URL|PUBLISHABLE_KEY)\s*=' })
    [IO.File]::WriteAllLines($envFile, [string[]]($settings + $rest), $utf8)
    Set-Clipboard -Value ($settings -join "`r`n")
    Write-Host 'Done. This PC now uses the new project, and the two settings for Vercel are on the clipboard.' -ForegroundColor Green
    return
}

$bin = Get-ChildItem 'C:\Program Files\PostgreSQL' -Directory | Where-Object { $_.Name -match '^\d+$' -and (Test-Path (Join-Path $_.FullName 'bin\pg_dump.exe')) } |
    Sort-Object { [int]$_.Name } -Descending | Select-Object -First 1
if (-not $bin) { throw 'PostgreSQL is not installed on this PC.' }
$bin = Join-Path $bin.FullName 'bin'

# Runs one PostgreSQL tool. Its messages are kept apart from its output.
function Invoke-Pg([string]$tool, [hashtable]$db, [string[]]$arguments) {
    $env:PGPASSWORD = $db.password; $env:PGSSLMODE = $db.ssl; $env:PGCONNECT_TIMEOUT = '20'; $env:PGCLIENTENCODING = 'UTF8'; $env:PGTZ = 'UTC'
    $before = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    try {
        $all = & (Join-Path $bin "$tool.exe") -h $db.server -p $db.port -U $db.user -d postgres -w @arguments 2>&1
        $code = $LASTEXITCODE
    } finally { $env:PGPASSWORD = $null; $ErrorActionPreference = $before }
    @{ ok = ($code -eq 0); out = @($all | Where-Object { $_ -isnot [Management.Automation.ErrorRecord] }); err = (@($all | Where-Object { $_ -is [Management.Automation.ErrorRecord] }) -join "`n") }
}

# Asks for the password and finds the project's pooler (it also works without IPv6).
function Connect-Project([string]$name, [string]$ref, [string[]]$regions) {
    $hosts = @(foreach ($region in $regions) { "aws-1-$region.pooler.supabase.com"; "aws-0-$region.pooler.supabase.com" })
    while ($true) {
        $secret = Read-Host "Database password of the $name project (typing stays hidden)" -AsSecureString
        $password = (New-Object Net.NetworkCredential('', $secret)).Password
        if (-not $password) { continue }
        Write-Host "  Connecting to the $name project..."
        $wrong = $false; $last = ''
        foreach ($server in $hosts) {
            $db = @{ server = $server; port = 5432; user = "postgres.$ref"; password = $password; ssl = 'require' }
            $try = Invoke-Pg 'psql' $db @('-X', '-A', '-t', '-c', 'select 1')
            if ($try.ok) { return $db }
            $last = $try.err
            if ($last -match 'password authentication|SASL') { $hosts = @($server); $wrong = $true; break }
        }
        if ($wrong) { Write-Host '  That password is wrong. Try again.' -ForegroundColor Yellow }
        else { throw "Could not reach the $name project. Is it still being set up? Last message: $last" }
    }
}

$work = Join-Path ([IO.Path]::GetTempPath()) ('levi-move-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $work | Out-Null
try {
    if ($env:LEVI_MOVE_TEST) {
        # Rehearsal only (scripts/rehearse-move.mjs): two throwaway local databases, no passwords.
        $ports = $env:LEVI_MOVE_TEST -split ','
        $old = @{ server = '127.0.0.1'; port = $ports[0]; user = 'postgres'; password = ''; ssl = 'disable' }
        $new = @{ server = '127.0.0.1'; port = $ports[1]; user = 'postgres'; password = ''; ssl = 'disable' }
    } else {
        Write-Host 'This copies LEVI Leveling to the new project. The old project is only read.'
        Write-Host 'Nobody should use LEVI Leveling until the website is switched.'
        $newRef = Read-NewRef
        $old = Connect-Project 'OLD' $oldRef @('ap-southeast-2')
        $new = Connect-Project 'NEW' $newRef @('ap-south-1', 'ap-southeast-2', 'ap-southeast-1', 'ap-northeast-1', 'ap-northeast-2', 'us-east-1', 'us-east-2', 'us-west-1', 'us-west-2', 'eu-west-1', 'eu-west-2', 'eu-west-3', 'eu-central-1', 'eu-central-2', 'eu-north-1', 'ca-central-1', 'sa-east-1')
    }

    # One line per object and per table (names, row counts and checksums only).
    $shape = [IO.File]::ReadAllText((Join-Path $root 'supabase\deploy\fingerprint.sql')).Trim().TrimEnd(';')
    $facts = @"
select line from (
  select f.kind || ' ' || regexp_split_to_table(f.objects_md5, '(?<=:[0-9a-f]{6}) ') as line from (
$shape
  ) f
  union all
  select 'rows ' || c.relname || ' ' || (xpath('/row/n/text()', x.doc))[1]::text || ' ' || (xpath('/row/h/text()', x.doc))[1]::text
  from pg_class c cross join lateral (select query_to_xml(format(
    'select count(*) as n, md5(coalesce(string_agg(to_jsonb(t)::text, E''\n'' order by to_jsonb(t)::text collate "C"), '''')) as h from public.%I t', c.relname), false, true, '') as doc) x
  where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname not like 'sh\_%'
  union all
  select 'sequence ' || sequencename || ' ' || coalesce(last_value::text, '-') from pg_sequences where schemaname = 'public' and sequencename not like 'sh\_%'
  union all
  select 'sign-up ' || pg_get_triggerdef(oid) || tgenabled::text from pg_trigger where tgrelid = 'auth.users'::regclass and not tgisinternal
  union all
  select 'accounts ' || count(*) || ' ' || md5(coalesce(string_agg(concat_ws('|', j ->> 'id', j ->> 'email', j ->> 'encrypted_password', j ->> 'email_confirmed_at'), E'\n' order by j ->> 'id'), ''))
  from (select to_jsonb(u) as j from auth.users u) a
  union all
  select 'identities ' || count(*) || ' ' || md5(coalesce(string_agg(concat_ws('|', j ->> 'user_id', j ->> 'provider', j ->> 'provider_id'), E'\n' order by j ->> 'user_id', j ->> 'provider'), ''))
  from (select to_jsonb(i) as j from auth.identities i) b
) every_line where line not like 'function rls_auto_enable(%'
"@
    $factsFile = Join-Path $work 'facts.sql'
    [IO.File]::WriteAllText($factsFile, "$facts;", $utf8)

    Write-Host '1/3 Reading the old project...'
    $dump = Join-Path $work 'data.sql'
    $r = Invoke-Pg 'pg_dump' $old @('--data-only', '--no-owner', '--no-privileges', '-t', 'public.*', '-t', 'auth.users', '-t', 'auth.identities', '-T', 'public.sh_*', '-f', $dump)
    if (-not $r.ok) { throw "Reading the old project failed: $($r.err)" }
    $r = Invoke-Pg 'psql' $old @('-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-f', $factsFile)
    if (-not $r.ok) { throw "Checking the old project failed: $($r.err)" }
    $expected = @($r.out | ForEach-Object { "$_" } | Where-Object { $_ })
    if ($expected.Count -lt 500) { throw 'The old project does not look complete. Nothing was changed.' }

    $start = Join-Path $work 'start.sql'
    [IO.File]::WriteAllText($start, @'
do $$ begin
  if exists (select 1 from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r', 'v'))
    or exists (select 1 from auth.users) then
    raise exception 'The new project is not empty. Nothing was changed.';
  end if;
end $$;
-- The stock starting point, whichever options the project was created with.
alter default privileges for role postgres in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant all on sequences to anon, authenticated, service_role;
'@, $utf8)
    $before = Join-Path $work 'before.sql'
    # Rows arrive exactly as they were: no triggers, and none of the starter rows. Hosted projects
    # don't allow session_replication_role, so each table's own triggers are switched off instead.
    [IO.File]::WriteAllText($before, @'
do $$ declare t text; begin
  for t in select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' loop
    execute format('alter table public.%I disable trigger user', t);
    execute format('delete from public.%I', t);
  end loop;
end $$;
'@, $utf8)
    # The trigger that makes a profile for each new account comes after the accounts are in.
    $base = [IO.File]::ReadAllText((Join-Path $root 'supabase\deploy\rehearsal\10_live_replica_20261129.sql'))
    $signUp = [regex]::Match($base, '(?m)^CREATE TRIGGER on_auth_user_created .*;').Value
    if (-not $signUp) { throw 'The sign-up trigger is missing from the base file.' }
    $tables = Join-Path $work 'tables.sql'
    [IO.File]::WriteAllText($tables, $base.Replace($signUp, ''), $utf8)
    $values = ($expected | ForEach-Object { "('" + $_.Replace("'", "''") + "')" }) -join ",`n"
    $after = Join-Path $work 'after.sql'
    [IO.File]::WriteAllText($after, @"
reset search_path;
do `$`$ declare t text; begin
  for t in select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' loop
    execute format('alter table public.%I enable trigger user', t);
  end loop;
end `$`$;
$signUp
create temp table expected (line text) on commit drop;
insert into expected values
$values;
create temp table actual on commit drop as $facts;
do `$`$ declare missing text; extra text; begin
  select string_agg(left(line, 120), '; ') into missing from (select line from expected except select line from actual order by 1 limit 15) m;
  select string_agg(left(line, 120), '; ') into extra from (select line from actual except select line from expected order by 1 limit 15) e;
  if missing is not null or extra is not null then
    raise exception 'The copy is not identical, so nothing was kept. Old: %  New: %', missing, extra;
  end if;
end `$`$;
"@, $utf8)

    Write-Host '2/3 Building the tables, copying and comparing...'
    $batch = @(Get-Content (Join-Path $root 'supabase\deploy\batch.sha256') | Where-Object { $_ -match '^[0-9A-F]{64}\s+(\S+)$' } | ForEach-Object { ($_ -split '\s+')[1] })
    $later = @(Get-ChildItem (Join-Path $root 'supabase\migrations') -Filter *.sql | Where-Object { [string]::CompareOrdinal($_.Name, $batch[-1]) -gt 0 } | Sort-Object Name | ForEach-Object Name)
    $files = @($start, $tables) +
        @($batch + $later | ForEach-Object { Join-Path $root "supabase\migrations\$_" }) + @($before, $dump, $after)
    $arguments = @('-X', '-q', '-v', 'ON_ERROR_STOP=1', '-1', '-o', 'NUL') + @($files | ForEach-Object { '-f'; $_ })
    $r = Invoke-Pg 'psql' $new $arguments
    if (-not $r.ok) { throw "The copy stopped and nothing was kept in the new project.`n$($r.err)" }

    Write-Host '3/3 Done. Everything matches the old project:' -ForegroundColor Green
    $expected | Where-Object { $_ -match '^accounts (\d+)' } | ForEach-Object { Write-Host "  accounts: $(($_ -split ' ')[1])" }
    $expected | Where-Object { $_ -match '^rows ' } | ForEach-Object { $p = $_ -split ' '; if ($p[2] -ne '0') { Write-Host "  $($p[1]): $($p[2])" } }
} finally {
    $env:PGPASSWORD = $null
    Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
}

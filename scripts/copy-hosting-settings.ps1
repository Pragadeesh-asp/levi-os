# Copies the settings the online copy needs to the clipboard, ready to paste into Vercel's
# Environment Variables box. Shows the names only, never the values. AI keys are left out:
# FreeLLMAPI on this PC can't be reached from the internet.
param([Parameter(Mandatory)][string]$OwnerEmail)
$ErrorActionPreference = 'Stop'
$names = 'NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'
$file = Get-Content -LiteralPath (Join-Path $PSScriptRoot '..\.env.local')
$lines = foreach ($name in $names) {
    $line = $file | Where-Object { $_ -match "^\s*$name\s*=\s*\S" } | Select-Object -First 1
    if (-not $line) { throw "$name is missing from .env.local" }
    $line.Trim()
}
$lines = @($lines) + "LEVI_OWNER_EMAIL=$OwnerEmail"
Set-Clipboard -Value ($lines -join "`r`n")
Write-Host "Copied $($lines.Count) settings: $(($names + 'LEVI_OWNER_EMAIL') -join ', ')"

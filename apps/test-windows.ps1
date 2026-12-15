# Installs a LEVI app on a throwaway Windows computer (GitHub), starts it, and takes a picture.
param([Parameter(Mandatory)][string]$Setup, [Parameter(Mandatory)][string]$Title, [Parameter(Mandatory)][string]$Shot)
$ErrorActionPreference = 'Stop'
Start-Process $Setup -ArgumentList '/S' -Wait
$entry = Get-ChildItem HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall | Get-ItemProperty | Where-Object DisplayName -eq $Title
if (-not $entry) { throw "$Title is not in the list of installed apps." }
$folder = $entry.InstallLocation.Trim('"')
$exe = Get-ChildItem $folder -Filter *.exe | Where-Object Name -ne 'uninstall.exe' | Select-Object -First 1
$app = Start-Process $exe.FullName -PassThru
Start-Sleep 25
$app.Refresh()
if ($app.HasExited) { throw "$Title closed by itself with code $($app.ExitCode)." }
if ($app.MainWindowTitle -notlike "*$Title*") { throw "The window is called '$($app.MainWindowTitle)'." }
$second = Start-Process $exe.FullName -PassThru
if (-not $second.WaitForExit(15000)) { throw 'A second start opened a second copy.' }
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$size = [System.Windows.Forms.SystemInformation]::VirtualScreen
$picture = New-Object System.Drawing.Bitmap $size.Width, $size.Height
[System.Drawing.Graphics]::FromImage($picture).CopyFromScreen(0, 0, 0, 0, $picture.Size)
$picture.Save((Join-Path (Get-Location) $Shot))
Stop-Process -Id $app.Id
Start-Process (Join-Path $folder 'uninstall.exe') -ArgumentList '/S' -Wait
Write-Host "OK: $Title installs, starts once, and can be removed."

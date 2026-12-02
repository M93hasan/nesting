$ErrorActionPreference = 'Stop'
foreach ($location in @('DesktopDirectory', 'Programs')) {
    $link = Join-Path ([Environment]::GetFolderPath($location)) 'Serula Nesting Pro.lnk'
    if (Test-Path -LiteralPath $link) { Remove-Item -LiteralPath $link -Force }
}
$exe = Join-Path $env:LOCALAPPDATA 'SerulaDesktop\Serula.exe'
if (Test-Path -LiteralPath $exe) { Remove-Item -LiteralPath $exe -Force }
# Preserve Edge account data and the independent Serula transfer bridge.

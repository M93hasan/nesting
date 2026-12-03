$ErrorActionPreference = 'Stop'
$source = Join-Path $PSScriptRoot 'Serula.exe'
if (-not (Test-Path -LiteralPath $source -PathType Leaf)) { throw 'Serula.exe not found. Extract the entire ZIP first.' }
$folder = Join-Path $env:LOCALAPPDATA 'SerulaDesktop'
New-Item -ItemType Directory -Path $folder -Force | Out-Null
$exe = Join-Path $folder 'Serula.exe'
Copy-Item -LiteralPath $source -Destination $exe -Force
$shell = New-Object -ComObject WScript.Shell
foreach ($location in @('DesktopDirectory', 'Programs')) {
    $directory = [Environment]::GetFolderPath($location)
    $link = $shell.CreateShortcut((Join-Path $directory 'Serula Nesting Pro.lnk'))
    $link.TargetPath = $exe
    $link.WorkingDirectory = $folder
    $link.Save()
}
Start-Process -FilePath $exe

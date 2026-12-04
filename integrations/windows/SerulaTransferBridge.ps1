# Serula Nesting local transfer bridge.
param([int]$Port=43842)
$ErrorActionPreference='Stop'
$origin='https://serula.site'
$folder=Join-Path $env:LOCALAPPDATA 'SerulaBridge\Transfers'
[System.IO.Directory]::CreateDirectory($folder) | Out-Null
Get-ChildItem -LiteralPath $folder -Filter '*.dxf' -File -ErrorAction SilentlyContinue |
  Where-Object {$_.LastWriteTime -lt (Get-Date).AddDays(-7)} |
  Remove-Item -Force -ErrorAction SilentlyContinue
$listener=New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://127.0.0.1:$Port/")
try {$listener.Start()}catch {
  Write-Host "Serula Bridge dinleyemiyor. URL ACL ve portu kontrol edin."
  throw
}
function Get-CorelProgIds {
  # Prefer the registered default, then try installed releases from newest to oldest.
  'CorelDRAW.Application'
  $majors = foreach ($view in @('Registry64','Registry32')) {
    $root = $null
    try {
      $root = [Microsoft.Win32.RegistryKey]::OpenBaseKey('ClassesRoot', $view)
      foreach ($name in $root.GetSubKeyNames()) {
        if ($name -match '^CorelDRAW\.Application\.(\d{1,5})$') {
          [int]$Matches[1]
        }
      }
    } catch {
      Write-Verbose "CorelDRAW registry view unavailable: $view"
    } finally {
      if ($root) { $root.Dispose() }
    }
  }
  foreach ($major in ($majors | Sort-Object -Descending -Unique)) {
    "CorelDRAW.Application.$major"
  }
}
function Find-RDWorks {
  $namePattern = '^RDWorks(?:V[0-9]+)?\.exe$'
  $appPaths = 'Microsoft\Windows\CurrentVersion\App Paths'
  if ($env:SERULA_RDWORKS_PATH) {
    $override = [Environment]::ExpandEnvironmentVariables($env:SERULA_RDWORKS_PATH.Trim().Trim('"'))
    if ([IO.Path]::IsPathRooted($override) -and [IO.Path]::GetExtension($override) -eq '.exe' -and
        (Test-Path -LiteralPath $override -PathType Leaf)) { return $override }
  }
  $uninstall = 'Microsoft\Windows\CurrentVersion\Uninstall'
  $candidates = @(
    foreach ($hive in @('HKCU:', 'HKLM:')) {
      foreach ($prefix in @('', 'WOW6432Node\')) {
        $registry = "$hive\SOFTWARE\" + $prefix
        Get-ChildItem -LiteralPath ($registry + $appPaths) -ErrorAction SilentlyContinue |
          Where-Object { $_.PSChildName -match $namePattern } |
          ForEach-Object { $_.GetValue('') }
        Get-ItemProperty -Path ($registry + $uninstall + '\*') -ErrorAction SilentlyContinue |
          Where-Object { $_.DisplayName -match 'RDWorks' -and $_.InstallLocation } |
          ForEach-Object {
            if (Test-Path -LiteralPath $_.InstallLocation.Trim('"') -PathType Container) {
              Get-ChildItem -LiteralPath $_.InstallLocation.Trim('"') -Filter 'RDWorks*.exe' -File -ErrorAction SilentlyContinue |
                Where-Object { $_.Name -match $namePattern } | Select-Object -ExpandProperty FullName
            }
          }
      }
    }
    $roots = @($env:ProgramFiles, ${env:ProgramFiles(x86)}, $env:LOCALAPPDATA,
      (Join-Path $env:LOCALAPPDATA 'Programs'))
    $roots += [IO.DriveInfo]::GetDrives() |
      Where-Object { $_.DriveType -eq [IO.DriveType]::Fixed -and $_.IsReady } |
      ForEach-Object { $_.RootDirectory.FullName }
    foreach ($root in ($roots | Where-Object { $_ } | Select-Object -Unique)) {
      foreach ($parent in @($root, (Join-Path $root 'Ruida'))) {
        Get-ChildItem -LiteralPath $parent -Filter 'RDWorks*' -Directory -ErrorAction SilentlyContinue |
          ForEach-Object {
            Get-ChildItem -LiteralPath $_.FullName -Filter 'RDWorks*.exe' -File -ErrorAction SilentlyContinue |
              Where-Object { $_.Name -match $namePattern } | Select-Object -ExpandProperty FullName
          }
      }
    }
  )
  foreach ($candidate in $candidates) {
    if (!$candidate) { continue }
    $path = [Environment]::ExpandEnvironmentVariables($candidate.Trim().Trim('"'))
    if ([IO.Path]::IsPathRooted($path) -and [IO.Path]::GetFileName($path) -match $namePattern -and
        (Test-Path -LiteralPath $path -PathType Leaf)) { return $path }
  }

  $shell = New-Object -ComObject WScript.Shell
  try {
    foreach ($location in @('Programs', 'CommonPrograms', 'DesktopDirectory', 'CommonDesktopDirectory')) {
      $directory = [Environment]::GetFolderPath($location)
      if (!$directory) { continue }
      $shortcuts = Get-ChildItem -LiteralPath $directory -Filter '*RDWorks*.lnk' -File -Recurse -ErrorAction SilentlyContinue
      foreach ($shortcut in $shortcuts) {
        $path = $shell.CreateShortcut($shortcut.FullName).TargetPath
        if ([IO.Path]::GetFileName($path) -match $namePattern -and (Test-Path -LiteralPath $path -PathType Leaf)) { return $path }
      }
    }
  } finally { $null = [Runtime.InteropServices.Marshal]::ReleaseComObject($shell) }
}
function Reply($context,[int]$status,$payload){
  $response=$context.Response
  $response.StatusCode=$status
  $response.ContentType='application/json; charset=utf-8'
  $response.Headers.Add('Access-Control-Allow-Origin',$origin)
  $response.Headers.Add('Access-Control-Allow-Methods','GET, POST, OPTIONS')
  $response.Headers.Add('Access-Control-Allow-Headers','content-type')
  $response.Headers.Add('Access-Control-Allow-Private-Network','true')
  $response.Headers.Add('Vary','Origin')
  $data=[Text.Encoding]::UTF8.GetBytes(($payload | ConvertTo-Json -Compress -Depth 8))
  $response.ContentLength64=$data.Length
  $response.OutputStream.Write($data,0,$data.Length)
  $response.OutputStream.Close()
}
try {
  while($listener.IsListening){
    $ctx=$listener.GetContext()
    try{
      $req=$ctx.Request
      if($req.HttpMethod -eq 'GET' -and $req.Url.AbsolutePath -eq '/health'){
        Reply $ctx 200 @{ok=$true;service='serula-bridge';version='1.10';supportedTargets=@('corel','rdworks')}
        continue
      }
      if($req.Headers['Origin'] -ne $origin){
        Reply $ctx 403 @{ok=$false;error='Origin izinli değil.'}
        continue
      }
      if($req.HttpMethod -eq 'OPTIONS'){
        Reply $ctx 200 @{ok=$true}
        continue
      }
      if($req.HttpMethod -ne 'POST' -or $req.Url.AbsolutePath -ne '/transfer'){
        Reply $ctx 404 @{ok=$false;error='Bilinmeyen istek.'}
        continue
      }
      if($req.ContentLength64 -gt 15000000){
        Reply $ctx 413 @{ok=$false;error='DXF aktarımı 15 MB sınırını aşıyor.'}
        continue
      }
      $reader=New-Object System.IO.StreamReader($req.InputStream,[Text.Encoding]::UTF8)
      try{$raw=$reader.ReadToEnd()}finally{$reader.Close()}
      if($raw.Length -gt 15000000){
        Reply $ctx 413 @{ok=$false;error='Çok büyük istek.'}
        continue
      }
      $payload=$raw | ConvertFrom-Json
      $target=[string]$payload.target
      $ticket=[string]$payload.ticket
      $dxf=[string]$payload.dxf
      if($target -notin @('corel','rdworks') -or $ticket -notmatch '^[a-f0-9]{64}$' -or
        $dxf.Length -lt 20 -or $dxf -notmatch '(?m)^EOF\s*$'){
        Reply $ctx 400 @{ok=$false;error='Geçersiz aktarım verisi.'}
        continue
      }
      if($target -eq 'rdworks'){
        $rdworksPath=Find-RDWorks
        if(!$rdworksPath){
          Reply $ctx 409 @{ok=$false;error='RDWorks bulunamadı. RDWorks için bir Başlat menüsü kısayolu oluşturun veya SERULA_RDWORKS_PATH kullanıcı değişkenini programın .exe yoluna ayarlayıp köprüyü yeniden başlatın.'}
          continue
        }
        if(Get-Process -Name ([IO.Path]::GetFileNameWithoutExtension($rdworksPath)) -ErrorAction SilentlyContinue){
          Reply $ctx 409 @{ok=$false;error="Açık çiziminizi kaydedip RDWorks’ü kapatın ve aktarımı yeniden deneyin."}
          continue
        }
      }
      try{
        $permission=Invoke-RestMethod -Uri "$origin/api/transfer/redeem" -Method POST -ContentType 'application/json' -Body (@{ticket=$ticket;target=$target} | ConvertTo-Json -Compress) -TimeoutSec 15
        if($permission.ok -ne $true){throw 'Yetki reddedildi.'}
      }catch{
        Reply $ctx 403 @{ok=$false;error='Aktarım izni doğrulanamadı.'}
        continue
      }
      $tempPath=Join-Path $folder (([guid]::NewGuid().ToString('N'))+'.dxf')
      [System.IO.File]::WriteAllText($tempPath,$dxf,(New-Object System.Text.UTF8Encoding($false)))
      if($target -eq 'rdworks'){
        Start-Process -FilePath $rdworksPath -WorkingDirectory (Split-Path -Parent $rdworksPath) -ArgumentList ('"'+$tempPath+'"')
        Reply $ctx 200 @{ok=$true;message="RDWorks başlatıldı. Çizim otomatik açılmazsa Dosya → İçe Aktar ile şu DXF’yi açın: $tempPath"}
        continue
      }
      $app=$null
      foreach($progId in (Get-CorelProgIds)){
        try{$app=New-Object -ComObject $progId;break}catch{}
      }
      if($null -eq $app){throw 'CorelDRAW COM otomasyonu bulunamadı. Program kurulu mu?'}
      $app.Visible=$true
      $null=$app.OpenDocument($tempPath)
      Reply $ctx 200 @{ok=$true;message='DXF CorelDRAW uygulamasında açıldı.'}
    }catch{
      try{Reply $ctx 500 @{ok=$false;error=$_.Exception.Message}}catch{}
    }
  }
}finally{$listener.Stop();$listener.Close()}

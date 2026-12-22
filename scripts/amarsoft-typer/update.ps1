# update.ps1 - the typer keeps itself up to date on every shop PC (owner, 22 Dec 2026).
# main holds release.json { version, sha256 } and amarsoft-typer-install.zip (made by release.ps1). The typer looks at
# start-up and every 30 min, only between sales; another version there = download, check the sha256 and that every
# script parses, keep a backup, replace the files, restart. config.json / device.dat / resume.json are never touched.
# Nothing is sent: two plain downloads from the public repo. Whoever can push to main can change what the PCs run.
$script:AT_UpdateBase = 'https://raw.githubusercontent.com/mkharam/jewel-sight-manager/main/scripts/amarsoft-typer'

function Get-ATVersion([string]$Dir) { try { ([IO.File]::ReadAllText((Join-Path $Dir 'version.txt'))).Trim() } catch { '' } }

function Get-ATBytes([string]$Url) {
  $wc = New-Object Net.WebClient
  $wc.CachePolicy = New-Object Net.Cache.RequestCachePolicy ([Net.Cache.RequestCacheLevel]::NoCacheNoStore)
  try { return ,$wc.DownloadData($Url) } finally { $wc.Dispose() }
}

# Returns the new version when it replaced the files in $Dir, '' when there was nothing to do. Throws when the download is bad
# (nothing is replaced then).
function Update-ATFiles([string]$Dir, [string]$Base = $script:AT_UpdateBase) {
  $rel = [Text.Encoding]::UTF8.GetString((Get-ATBytes "$Base/release.json")).TrimStart([char]0xFEFF) | ConvertFrom-Json
  if ([string]$rel.version -notmatch '^\d{8}-\d{4}$' -or [string]$rel.sha256 -notmatch '^[0-9a-fA-F]{64}$') { throw 'release.json is not valid' }
  if ([string]$rel.version -eq (Get-ATVersion $Dir)) { return '' }
  $zip = Get-ATBytes "$Base/amarsoft-typer-install.zip"
  $sha = [BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($zip)) -replace '-', ''
  if ($sha -ne [string]$rel.sha256) { throw 'the zip does not match release.json (half published?)' }
  Add-Type -AssemblyName System.IO.Compression
  $files = @{}
  $ms = New-Object IO.MemoryStream (,$zip)
  $za = New-Object IO.Compression.ZipArchive ($ms, [IO.Compression.ZipArchiveMode]::Read)
  try {
    foreach ($e in $za.Entries) {
      # file name only (never a path from the zip), and only the typer's own kinds of files
      $n = ($e.FullName -split '[\\/]')[-1]
      if ($n -notmatch '^[A-Za-z0-9._-]+\.(ps1|md|txt)$' -or $n -eq 'install.ps1') { continue }
      $o = New-Object IO.MemoryStream; $s = $e.Open(); try { $s.CopyTo($o) } finally { $s.Dispose() }
      $files[$n] = $o.ToArray()
    }
  } finally { $za.Dispose() }
  foreach ($n in 'amarsoft-typer.ps1', 'amarsoft.ps1', 'screen.ps1', 'auth.ps1', 'update.ps1', 'version.txt') { if (-not $files.ContainsKey($n)) { throw "the zip has no $n" } }
  if ([Text.Encoding]::UTF8.GetString($files['version.txt']).Trim() -ne [string]$rel.version) { throw 'the zip holds another version' }
  foreach ($n in @($files.Keys | Where-Object { $_ -like '*.ps1' })) {
    $err = $null; $txt = (New-Object IO.StreamReader ((New-Object IO.MemoryStream (,$files[$n])), [Text.Encoding]::UTF8)).ReadToEnd()
    [void][Management.Automation.Language.Parser]::ParseInput($txt, [ref]$null, [ref]$err)
    if (@($err).Count) { throw "$n does not parse" }
  }
  $bak = Join-Path $Dir 'backup-update'
  if (Test-Path $bak) { Remove-Item $bak -Recurse -Force }
  New-Item -ItemType Directory $bak | Out-Null
  $old = @(Get-ChildItem $Dir -File | Where-Object { $_.Extension -in '.ps1', '.md', '.txt' })
  $old | Copy-Item -Destination $bak
  try {
    # version.txt last: a copy cut half way (power) is done again next time
    foreach ($n in @($files.Keys | Where-Object { $_ -ne 'version.txt' }) + 'version.txt') { [IO.File]::WriteAllBytes((Join-Path $Dir $n), $files[$n]) }
  } catch { Get-ChildItem $bak -File | Copy-Item -Destination $Dir -Force; throw }
  return [string]$rel.version
}

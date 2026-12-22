# release.ps1 - make the version every shop PC gets: version.txt, amarsoft-typer-install.zip and release.json.
# Run after changing anything here, then commit all three; once on main, the PCs take it by themselves (update.ps1).
# Changes on main without a new release reach nobody.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression
$version = Get-Date -Format 'yyyyMMdd-HHmm'
$utf8 = New-Object Text.UTF8Encoding $false
[IO.File]::WriteAllText((Join-Path $PSScriptRoot 'version.txt'), $version, $utf8)
$folder = 'تركيب كاتب الفواتير'
$ms = New-Object IO.MemoryStream
$za = New-Object IO.Compression.ZipArchive ($ms, [IO.Compression.ZipArchiveMode]::Create, $true, [Text.Encoding]::UTF8)
function Add-Entry([string]$name, [byte[]]$bytes) { $s = $za.CreateEntry("$folder/$name").Open(); $s.Write($bytes, 0, $bytes.Length); $s.Dispose() }
Get-ChildItem $PSScriptRoot -File | Where-Object { $_.Extension -in '.ps1', '.md', '.txt' -and $_.Name -ne 'release.ps1' } | ForEach-Object { Add-Entry $_.Name ([IO.File]::ReadAllBytes($_.FullName)) }
Get-ChildItem (Join-Path $PSScriptRoot 'branches') -Filter *.json | ForEach-Object { Add-Entry "branches/$($_.Name)" ([IO.File]::ReadAllBytes($_.FullName)) }
$cmd = ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'install.cmd')) -replace "`r?`n", "`r`n")
Add-Entry 'تركيب كاتب الفواتير.cmd' ($utf8.GetBytes($cmd))
$za.Dispose()
$zip = $ms.ToArray()
[IO.File]::WriteAllBytes((Join-Path $PSScriptRoot 'amarsoft-typer-install.zip'), $zip)
$sha = ([BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($zip)) -replace '-', '').ToLower()
[IO.File]::WriteAllText((Join-Path $PSScriptRoot 'release.json'), "{ `"version`": `"$version`", `"sha256`": `"$sha`" }`n", $utf8)
"release $version ($($zip.Length) bytes)"

# auth.ps1 - the typer's link to the app (Supabase) WITHOUT an account or password.
# A new PC asks for a 4-digit code (typer_pair_request) and shows it; the owner approves that code in the app
# («بيع من التلفون», top card); the PC then receives its «device key» once (typer_pair_poll). The key works for this
# PC's branch only, is sent as the x-typer-token header, and is kept encrypted for this Windows user (DPAPI).
# The database keeps only its sha256. Never prints or logs the key. Removing the PC in the app cuts it off.
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$script:AT_Dir     = Join-Path $env:LOCALAPPDATA 'AmarsoftTyper'
$script:AT_Device  = Join-Path $script:AT_Dir 'device.dat'   # DPAPI: the device key
$script:AT_Pair    = Join-Path $script:AT_Dir 'pair.dat'     # DPAPI: the waiting request {id, secret} until approved
$script:AT_Config  = Join-Path $script:AT_Dir 'config.json'
$script:AT_Base    = 'https://iiyaytfdxfvjcvzlnlpp.supabase.co'
$script:AT_ApiKey  = 'sb_publishable_QKc39JrtZOOvnjICFx_5Lw_DD33A7Ha'   # public (publishable) key, not a secret

function Get-ATConfig {
  if (Test-Path $script:AT_Config) { return Get-Content $script:AT_Config -Raw -Encoding UTF8 | ConvertFrom-Json }
  return [pscustomobject]@{ branch = '01' }
}

function Invoke-ATJson([string]$Method, [string]$Url, $Body, [hashtable]$Headers) {
  $h = @{ 'apikey' = $script:AT_ApiKey }
  if ($Headers) { foreach ($k in $Headers.Keys) { $h[$k] = $Headers[$k] } }
  $bytes = $null
  if ($null -ne $Body) { $bytes = [Text.Encoding]::UTF8.GetBytes(($Body | ConvertTo-Json -Compress -Depth 6)) }
  try {
    $r = Invoke-WebRequest -Method $Method -Uri $Url -Headers $h -Body $bytes -ContentType 'application/json; charset=utf-8' -UseBasicParsing -TimeoutSec 30
    $txt = [Text.Encoding]::UTF8.GetString($r.RawContentStream.ToArray())
    if ($txt) { return $txt | ConvertFrom-Json } else { return $null }
  } catch {
    $msg = $_.Exception.Message; $code = $null
    try {
      $resp = $_.Exception.Response; $code = [int]$resp.StatusCode
      $sr = New-Object IO.StreamReader($resp.GetResponseStream(), [Text.Encoding]::UTF8); $b = $sr.ReadToEnd()
      try { $j = $b | ConvertFrom-Json; if ($j.message) { $msg = $j.message } elseif ($j.error_description) { $msg = $j.error_description } elseif ($j.msg) { $msg = $j.msg } } catch { if ($b) { $msg = $b } }
    } catch {}
    throw "HTTP $code : $msg"
  }
}

# DPAPI (this Windows user only)
function Protect-AT([string]$Text, [string]$Path) {
  ConvertFrom-SecureString (ConvertTo-SecureString $Text -AsPlainText -Force) | Set-Content -Path $Path -Encoding ASCII
}
function Unprotect-AT([string]$Path) {
  if (-not (Test-Path $Path)) { return $null }
  try { $sec = (Get-Content $Path -Raw).Trim() | ConvertTo-SecureString } catch { return $null }
  $p = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($p) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p) }
}
function New-ATSecret { $b = New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); -join ($b | ForEach-Object { $_.ToString('x2') }) }

function Test-ATPaired { [bool](Unprotect-AT $script:AT_Device) }

# One pairing step (call every few seconds until it says paired):
#   @{ state = 'paired' }  or  @{ state = 'waiting'; code = '4821' }
function Step-ATPairing {
  $req = $null
  $raw = Unprotect-AT $script:AT_Pair
  if ($raw) { try { $req = $raw | ConvertFrom-Json } catch { $req = $null } }
  if ($req) {
    $r = Invoke-ATJson 'POST' "$($script:AT_Base)/rest/v1/rpc/typer_pair_poll" @{ p_id = $req.id; p_secret = $req.secret } $null
    if ($r.state -eq 'approved' -and $r.token) {
      Protect-AT ([string]$r.token) $script:AT_Device
      Remove-Item $script:AT_Pair -Force -ErrorAction SilentlyContinue
      return @{ state = 'paired' }
    }
    if ($r.state -eq 'pending') { return @{ state = 'waiting'; code = [string]$r.code } }
    Remove-Item $script:AT_Pair -Force -ErrorAction SilentlyContinue   # expired / refused: ask with a new code
  }
  $c = Get-ATConfig; $secret = New-ATSecret
  $r = Invoke-ATJson 'POST' "$($script:AT_Base)/rest/v1/rpc/typer_pair_request" @{ p_branch = [string]$c.branch; p_pc = $env:COMPUTERNAME; p_secret = $secret } $null
  Protect-AT (@{ id = [string]$r.id; secret = $secret } | ConvertTo-Json -Compress) $script:AT_Pair
  return @{ state = 'waiting'; code = [string]$r.code }
}

# The typer's calls. No key, or the key was removed in the app / is for another branch → 'NOT_PAIRED' (pair again).
function Invoke-ATRpc([string]$Name, [hashtable]$Params) {
  $k = Unprotect-AT $script:AT_Device
  if (-not $k) { throw 'NOT_PAIRED' }
  try { return Invoke-ATJson 'POST' "$($script:AT_Base)/rest/v1/rpc/$Name" $Params @{ 'x-typer-token' = $k } }
  catch {
    if ($_.Exception.Message -match 'مش متاحلك') { Remove-Item $script:AT_Device -Force -ErrorAction SilentlyContinue; throw 'NOT_PAIRED' }
    throw
  }
}

function Get-ATFeed       { $c = Get-ATConfig; Invoke-ATRpc 'phone_sale_feed'      @{ p_branch = $c.branch } }
function Set-ATTyped($id) { Invoke-ATRpc 'phone_sale_mark_typed' @{ p_id = $id; p_undo = $false } }
function Undo-ATTyped($id){ Invoke-ATRpc 'phone_sale_mark_typed' @{ p_id = $id; p_undo = $true } }

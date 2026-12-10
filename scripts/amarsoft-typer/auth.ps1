# auth.ps1 - shared helpers: sign-in session for the app (Supabase), stored encrypted for this Windows user.
# Never prints or logs tokens or passwords.
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$script:AT_Dir     = Join-Path $env:LOCALAPPDATA 'AmarsoftTyper'
$script:AT_Session = Join-Path $script:AT_Dir 'session.dat'   # DPAPI-encrypted refresh token
$script:AT_Config  = Join-Path $script:AT_Dir 'config.json'
$script:AT_Base    = 'https://iiyaytfdxfvjcvzlnlpp.supabase.co'
$script:AT_ApiKey  = 'sb_publishable_QKc39JrtZOOvnjICFx_5Lw_DD33A7Ha'   # public (publishable) key, not a secret
$script:AT_Access  = $null
$script:AT_Expires = [DateTime]::MinValue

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

function Save-ATRefresh([string]$Refresh) {
  $sec = ConvertTo-SecureString $Refresh -AsPlainText -Force
  ConvertFrom-SecureString $sec | Set-Content -Path $script:AT_Session -Encoding ASCII
}

function Read-ATRefresh {
  if (-not (Test-Path $script:AT_Session)) { return $null }
  $sec = (Get-Content $script:AT_Session -Raw).Trim() | ConvertTo-SecureString   # Set-Content adds a line break
  $p = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($p) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p) }
}

function Set-ATTokens($t) {
  $script:AT_Access  = $t.access_token
  $script:AT_Expires = (Get-Date).AddSeconds([int]$t.expires_in - 60)
  Save-ATRefresh $t.refresh_token   # refresh tokens rotate: always keep the newest
}

function Connect-ATPassword([string]$Email, [Security.SecureString]$Password) {
  $p = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($Password)
  try {
    $plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($p)
    $t = Invoke-ATJson 'POST' "$($script:AT_Base)/auth/v1/token?grant_type=password" @{ email = $Email; password = $plain } $null
  } finally { $plain = $null; [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p) }
  Set-ATTokens $t
  return $t.user.email
}

function Get-ATAccessToken {
  if ($script:AT_Access -and (Get-Date) -lt $script:AT_Expires) { return $script:AT_Access }
  $r = Read-ATRefresh
  if (-not $r) { throw 'NOT_SIGNED_IN' }
  try { $t = Invoke-ATJson 'POST' "$($script:AT_Base)/auth/v1/token?grant_type=refresh_token" @{ refresh_token = $r } $null }
  catch { throw "NOT_SIGNED_IN ($($_.Exception.Message))" }
  Set-ATTokens $t
  return $script:AT_Access
}

function Invoke-ATRpc([string]$Name, [hashtable]$Params) {
  $tok = Get-ATAccessToken
  return Invoke-ATJson 'POST' "$($script:AT_Base)/rest/v1/rpc/$Name" $Params @{ Authorization = "Bearer $tok" }
}

function Get-ATFeed       { $c = Get-ATConfig; Invoke-ATRpc 'phone_sale_feed'      @{ p_branch = $c.branch } }
function Set-ATTyped($id) { Invoke-ATRpc 'phone_sale_mark_typed' @{ p_id = $id; p_undo = $false } }
function Undo-ATTyped($id){ Invoke-ATRpc 'phone_sale_mark_typed' @{ p_id = $id; p_undo = $true } }

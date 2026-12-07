<#
  كاتب الفواتير — يجرّب الرابط: يقرا مفتاح كمبيوتر المحل ويطبع بيعات التلفون اللي تستنى فاتورة أمارسوفت.
  ما يكتبش حتى حاجة لا في أمارسوفت ولا في البرنامج.

  المفتاح: الإدارة تطلّعه من «بيع من التلفون» ← «كمبيوتر المحل»، وصاحب المحل يلصقه بيده في
  %LOCALAPPDATA%\AmarsoftTyper\key.txt (سطر واحد).

  powershell -ExecutionPolicy Bypass -File feed-test.ps1
#>
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
[Console]::OutputEncoding = [Text.Encoding]::UTF8

$dir = Join-Path $env:LOCALAPPDATA 'AmarsoftTyper'
$keyFile = Join-Path $dir 'key.txt'
if (-not (Test-Path $keyFile)) {
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    Write-Output "ما فيش مفتاح. الصق المفتاح في: $keyFile"
    exit 1
}
$key = (Get-Content -Raw -Encoding UTF8 $keyFile).Trim()
if ($key -notmatch '^psd_[0-9a-f]{48}$') { Write-Output 'المفتاح في الملف مش بالشكل الصحيح (psd_ و48 حرف).'; exit 1 }

$url = 'https://iiyaytfdxfvjcvzlnlpp.supabase.co/functions/v1/phone-sale-feed?action=pending'
try {
    $feed = Invoke-RestMethod -Uri $url -Headers @{ 'x-device-key' = $key } -Method Get -TimeoutSec 20
} catch {
    $code = $_.Exception.Response.StatusCode.value__
    if ($code -eq 401) { Write-Output 'المفتاح مرفوض (غلط ولا متوقّف) — طلّع مفتاح جديد من الصفحة.' } else { Write-Output "ما وصلش للبرنامج: $($_.Exception.Message)" }
    exit 1
}

Write-Output ("الفرع {0} · {1} · الوقت {2}" -f $feed.branch, $feed.device, $feed.now)
Write-Output ("البياعين في أمارسوفت: " + (($feed.salesmen | ForEach-Object { "$($_.code) $($_.name)" }) -join ' · '))
if (-not $feed.sales -or $feed.sales.Count -eq 0) { Write-Output 'ما فيش بيعات تستنى.'; exit 0 }
foreach ($s in $feed.sales) {
    $tags = ($s.items | ForEach-Object { if ($_.tag) { $_.tag } else { 'بلا باركود' } }) -join ', '
    $who = if ($s.sman) { "$($s.sman) $($s.sman_name)" } else { "$($s.seller) (اختار البياع)" }
    $cust = if ($s.guest_code) { "زبون رقم $($s.guest_code) $($s.guest_name)" } else { "$($s.customer_name) $($s.customer_phone)" }
    Write-Output ''
    Write-Output ("{0} · البياع: {1} · الزبون: {2}" -f $s.at, $who, $cust)
    Write-Output ("  الباركود: {0}" -f $tags)
    Write-Output ("  القيمة {0} · الخصم {1} ({2}%) · الصافي {3} · الدفع {4}{5}" -f $s.gross_ld, $s.discount_ld, $s.loyalty_pct, $s.net_ld, $s.amarsoft_payment,
        $(if ($s.payment -eq 'credit') { " (مقدّم $($s.paid_ld)، آجل $($s.credit_ld))" } else { '' }))
    if ($s.typed_at) { Write-Output ("  انكتبت في أمارسوفت {0} — تستنى الحفظ" -f $s.typed_at) }
}

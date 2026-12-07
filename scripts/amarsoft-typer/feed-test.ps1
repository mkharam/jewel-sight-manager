<#
  كاتب الفواتير — يجرّب الدخول والبيعات: يدخل بحساب البرنامج العادي (اسم المستخدم وكلمة السر متاع الموظف)،
  ويطبع بيعات التلفون اللي تستنى فاتورة أمارسوفت في فرعه. ما يحفظ شي، وما يكتبش حتى حاجة لا في أمارسوفت ولا في البرنامج.

  powershell -ExecutionPolicy Bypass -File feed-test.ps1            (فرع الحساب)
  powershell -ExecutionPolicy Bypass -File feed-test.ps1 -Branch 03 (الإدارة: أي فرع)
#>
param([string]$Branch = '')
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
[Console]::OutputEncoding = [Text.Encoding]::UTF8

$Url = 'https://iiyaytfdxfvjcvzlnlpp.supabase.co'
# مفتاح التطبيق العام (anon) — نفس اللي في البرنامج على الويب، مش سر.
$Anon = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImlpeWF5dGZkeGZ2amN2emxubHBwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODM1NDM0NDEsImV4cCI6MjA5OTExOTQ0MX0.VeavWASezLZ5oMtCQXpiC8aNwUBJBOCa0Tc6dcF4sZU'

# نفس قاعدة صفحة الدخول: admin → admin@lamaa.com، فيه @ يقعد زي ما هو، غير هكي <الاسم>@lamaa.local
function To-Email([string]$u) {
    $v = $u.Trim().ToLower()
    if ($v -eq 'admin') { return 'admin@lamaa.com' }
    if ($v.Contains('@')) { return $v }
    return "$v@lamaa.local"
}

$user = Read-Host 'اسم المستخدم'
$secure = Read-Host 'كلمة السر' -AsSecureString
$plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure))
$body = @{ email = (To-Email $user); password = $plain } | ConvertTo-Json -Compress
$plain = $null
try {
    $login = Invoke-RestMethod -Uri "$Url/auth/v1/token?grant_type=password" -Method Post -Headers @{ apikey = $Anon } `
        -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($body)) -TimeoutSec 20
} catch {
    Write-Output 'ما دخلش: اسم المستخدم ولا كلمة السر غلط (ولا ما فيش نت).'
    exit 1
}
$body = $null
$h = @{ apikey = $Anon; Authorization = "Bearer $($login.access_token)" }
$args_ = if ($Branch) { @{ p_branch = $Branch } } else { @{} }
try {
    $feed = Invoke-RestMethod -Uri "$Url/rest/v1/rpc/phone_sale_feed" -Method Post -Headers $h `
        -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes(($args_ | ConvertTo-Json -Compress))) -TimeoutSec 20
} catch {
    Write-Output "ما جابش البيعات (الحساب مش مربوط بفرع؟ ولا الفرع مش متاحله): $($_.Exception.Message)"
    exit 1
}

Write-Output ("الفرع {0} · الحساب {1} · الوقت {2}" -f $feed.branch, $feed.user, $feed.now)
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

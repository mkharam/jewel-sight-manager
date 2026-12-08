# login.ps1 - the owner signs in with the app account. The password is typed here only, never saved.
[Console]::OutputEncoding = [Text.Encoding]::UTF8
. (Join-Path $PSScriptRoot 'auth.ps1')
Write-Host ''
Write-Host '  كاتب الفواتير — الدخول بحساب التطبيق' -ForegroundColor Yellow
Write-Host '  (كلمة السر ما تتحفظش، نحفظ بس جلسة مشفرة على هذا الجهاز)'
Write-Host ''
$email = Read-Host '  الإيميل'
$pw = Read-Host '  كلمة السر' -AsSecureString
try {
  $who = Connect-ATPassword $email.Trim() $pw
  Write-Host ''
  Write-Host "  ✅ تم الدخول: $who" -ForegroundColor Green
  $f = Get-ATFeed
  Write-Host "  الفرع: $($f.branch) — المستخدم: $($f.user) — مبيعات مستنية: $(@($f.sales).Count)" -ForegroundColor Green
} catch {
  Write-Host ''
  Write-Host "  ❌ ما تمش الدخول: $($_.Exception.Message)" -ForegroundColor Red
}
Write-Host ''
Read-Host '  اضغط Enter باش تسكّر'

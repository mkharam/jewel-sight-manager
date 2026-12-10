# feed-test.ps1 - lists pending phone sales (uses the saved sign-in; prints no tokens, masks phones)
[Console]::OutputEncoding = [Text.Encoding]::UTF8
. (Join-Path $PSScriptRoot 'auth.ps1')
$json = Get-ATFeed
Write-Host "branch=$($json.branch) user=$($json.user) now=$($json.now)"
Write-Host ("salesmen: " + (($json.salesmen | ForEach-Object { "$($_.code) $($_.name)" }) -join ' | '))
Write-Host "pending sales: $(@($json.sales).Count)"
foreach ($s in @($json.sales)) {
  $tags = ($s.items | ForEach-Object { if ($_.tag) { $_.tag } else { "(no tag: $($_.type_name) $($_.karat)K $($_.grams)g)" } }) -join ', '
  $ph = if ($s.customer_phone) { '***' + $s.customer_phone.Substring([Math]::Max(0,$s.customer_phone.Length-3)) } else { '-' }
  Write-Host "- $($s.at) | seller=$($s.seller) sman=$($s.sman) | cust=$($s.customer_name) $ph guest=$($s.guest_code) | items: $tags | gross=$($s.gross_ld) disc=$($s.discount_ld) net=$($s.net_ld) | pay=$($s.amarsoft_payment) paid=$($s.paid_ld) credit=$($s.credit_ld) | typed=$($s.typed_at)"
}

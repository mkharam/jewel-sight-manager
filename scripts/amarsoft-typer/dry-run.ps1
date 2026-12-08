# dry-run.ps1 - types TEST sales into Amarsoft and discards them (never saves). Cycles through 3 kinds of sale.
param([int]$Count = 1, [int]$Start = 1)
[Console]::OutputEncoding = [Text.Encoding]::UTF8
. (Join-Path $PSScriptRoot 'amarsoft.ps1')
function P($a, $b) { [pscustomobject]@{ account = $a; amount_ld = $b } }
function I($t, $p) { [pscustomobject]@{ tag = $t; price_ld = $p } }
$kinds = @(
  # credit: part cash, rest on credit, with a loyalty discount
  @{ items = @((I '01004370' 45000)); discount_ld = 2000; net_ld = 43000; payments = @((P 'CASH' 13000), (P 'SELL' 30000)) },
  # two pieces, plain cash, no discount
  @{ items = @((I '01004413' 300), (I '01004370' 45000)); discount_ld = 0; net_ld = 45300; payments = @((P 'CASH' 45300)) },
  # bank transfer with a discount
  @{ items = @((I '01004370' 46000)); discount_ld = 1000; net_ld = 45000; payments = @((P 'BANK' 45000)) }
)
$ok = 0
foreach ($n in $Start..($Start + $Count - 1)) {
  $k = $kinds[($n - 1) % $kinds.Count]
  $sale = [pscustomobject]@{ id = "dry-$n"; sman = '03'; customer_name = 'تجربة كلود'; customer_phone = '0919730636'; guest_code = $null
    items = $k.items; discount_ld = $k.discount_ld; net_ld = $k.net_ld; payments = $k.payments }
  try { $r = AM-TypeSale $sale 'dry'; $ok++; AM-Log "DRY RUN $n (kind $((($n - 1) % $kinds.Count) + 1)): OK" }
  catch { AM-Log "DRY RUN $n (kind $((($n - 1) % $kinds.Count) + 1)): FAILED $($_.Exception.Message)"; AM-Discard }
  try { [void](AM-FindAnchor); AM-Log ("after run $n : record " + (AM-Read 470 -86 552 -64)) } catch {}
  Start-Sleep -Seconds 2
}
AM-Log "DRY RUNS DONE: $ok/$Count ok"

# amarsoft-typer.ps1 — «كاتب الفواتير»: يجيب بيعات التلفون ويكتبها في أمارسوفت (Remote Desktop) زي الموظف.
# الوضع (config.json → mode):
#   review = يكتب الفاتورة لما تضغط الزر، ويتأكد منها خانة خانة، ويخليها مفتوحة: الموظف يراجع ويحفظ ويطبع.
#   autotype = نفس review، لكن يبدا وحده أول ما توصل بيعة والكمبيوتر ما حد لمسه 45 ثانية.
#   auto   = نفس الشي، وكان كل خانة مطابقة يحفظها وحده. لو أي فرق: يوقف، يخلي الفاتورة للموظف، ويبلّغ التطبيق.
# الطباعة (print، مفتوحة إلا لو false): أول ما الفاتورة اللي كتبها تنحفظ، يضغط F8 مرة وحدة، وما يجاوبش على أي نافذة.
# ما يكتبش في ملفات أمارسوفت أبداً — الشاشة بس. ما يفتحش Remote Desktop: يخدم على النافذة المفتوحة.
param([switch]$NoAuto)
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
. (Join-Path $PSScriptRoot 'auth.ps1')
. (Join-Path $PSScriptRoot 'amarsoft.ps1')
$ErrorActionPreference = 'Continue'

if (-not ('ATIdle' -as [type])) {
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class ATIdle {
  [StructLayout(LayoutKind.Sequential)] struct LII { public uint cbSize; public uint dwTime; }
  [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref LII p);
  public static uint IdleMs() { LII l = new LII(); l.cbSize = (uint)Marshal.SizeOf(l); GetLastInputInfo(ref l); return (uint)Environment.TickCount - l.dwTime; }
}
'@
}

$cfg = Get-ATConfig
$mode = if ($cfg.mode) { [string]$cfg.mode } else { 'review' }
if ($NoAuto) { $mode = 'review' }
# config.json → print (default on): after the employee saves an invoice the typer wrote, it presses F8 to print it.
$script:printAuto = -not ($cfg.PSObject.Properties['print'] -and $cfg.print -eq $false)
# config.json → print_shortcut: printer «Properties» → «Printing Shortcuts» entry to pick each time (حي الأندلس: 'hey' = A5 ملوّن)
if ($cfg.print_shortcut) { $script:AM_PrintShortcut = [string]$cfg.print_shortcut }
$script:printWait = $null
$script:busy = $false
$script:paused = $false
$script:feed = $null
$script:lastInputBefore = 0

# ---------------- window ----------------
$form = New-Object Windows.Forms.Form
$form.Text = 'كاتب الفواتير'
$form.RightToLeft = 'Yes'; $form.RightToLeftLayout = $true
$form.TopMost = $true; $form.FormBorderStyle = 'FixedToolWindow'
$form.Font = New-Object Drawing.Font('Segoe UI', 11)
$form.Size = New-Object Drawing.Size(470, 330)
$wa = [Windows.Forms.Screen]::PrimaryScreen.WorkingArea
$form.StartPosition = 'Manual'; $form.Location = New-Object Drawing.Point(($wa.Right - 480), ($wa.Bottom - 340))

$status = New-Object Windows.Forms.Label
$status.Dock = 'Top'; $status.Height = 54; $status.Padding = '6,4,6,4'
$status.Font = New-Object Drawing.Font('Segoe UI', 11, [Drawing.FontStyle]::Bold)
$form.Controls.Add($status)

$list = New-Object Windows.Forms.ListView
$list.View = 'Details'; $list.FullRowSelect = $true; $list.Dock = 'Fill'; $list.RightToLeftLayout = $true
[void]$list.Columns.Add('الوقت', 60); [void]$list.Columns.Add('البياع', 90); [void]$list.Columns.Add('الزبون', 110)
[void]$list.Columns.Add('القطع', 60); [void]$list.Columns.Add('الصافي', 80)
$form.Controls.Add($list)

$bar = New-Object Windows.Forms.FlowLayoutPanel
$bar.Dock = 'Bottom'; $bar.Height = 44; $bar.FlowDirection = 'RightToLeft'
$btnType = New-Object Windows.Forms.Button; $btnType.Text = 'اكتب في أمارسوفت'; $btnType.AutoSize = $true
$btnUndo = New-Object Windows.Forms.Button; $btnUndo.Text = 'رجّعها'; $btnUndo.AutoSize = $true
$btnPause = New-Object Windows.Forms.Button; $btnPause.AutoSize = $true; $btnPause.MinimumSize = '110,34'
# simple for the shop: in the automatic modes only «وقّف / كمّل»; the hand buttons are for review mode
$btnType.Visible = ($mode -eq 'review'); $btnUndo.Visible = ($mode -eq 'review')
$bar.Controls.AddRange(@($btnPause, $btnType, $btnUndo))
$form.Controls.Add($bar)
$list.BringToFront()   # the Fill control must dock last, or the status line covers the list's header and first row

function Set-Status([string]$t, [string]$color = 'Black') { $status.Text = $t; $status.ForeColor = [Drawing.Color]::FromName($color); [Windows.Forms.Application]::DoEvents() }
function Update-PauseButton { $btnPause.Text = if ($script:paused) { 'كمّل' } else { 'وقّف' }; $btnPause.Visible = ($mode -ne 'review') }
$script:skip = @()   # sales whose «مين البياع؟» was cancelled: not typed by itself again (the button still works)
Update-PauseButton

function Mask-Phone($p) { if (-not $p) { return '' }; $d = ($p -replace '\D', ''); if ($d.Length -le 3) { return $d }; '***' + $d.Substring($d.Length - 3) }

function Refresh-Feed {
  if ($script:busy) { return }
  try {
    $script:feed = Get-ATFeed
    $list.Items.Clear()
    foreach ($s in @($script:feed.sales)) {
      $it = New-Object Windows.Forms.ListViewItem(($s.at -split ' ')[-1])
      [void]$it.SubItems.Add([string]$(if ($s.sman_name) { $s.sman_name } else { $s.seller }))
      [void]$it.SubItems.Add([string]$s.customer_name)
      [void]$it.SubItems.Add([string](@($s.items).Count))
      [void]$it.SubItems.Add([string]$s.net_ld)
      $it.Tag = $s
      if ($s.typer_state -eq 'needs_employee') { $it.BackColor = [Drawing.Color]::LightYellow }
      elseif ($s.typed_at) { $it.BackColor = [Drawing.Color]::LightBlue }
      [void]$list.Items.Add($it)
    }
    $n = @($script:feed.sales).Count
    if (-not $script:busy) {
      $m = if ($mode -ne 'review' -and $script:paused) { 'موقوف' }
           elseif ($mode -eq 'auto') { if ($script:printAuto) { 'يكتب ويحفظ ويطبع وحده' } else { 'يكتب ويحفظ وحده' } }
           elseif ($mode -eq 'autotype') { 'يكتب وحده والموظف يحفظ' }
           else { 'يكتب والموظف يحفظ' }
      Set-Status "$($script:feed.user) · فرع $($script:feed.branch) · $n بيعة تستنى · $m"
    }
  } catch {
    $msg = $_.Exception.Message
    if ($msg -like 'NOT_PAIRED*') { $script:feed = $null; $list.Items.Clear(); Start-Pairing }
    else { Set-Status "ما قدرتش نجيب البيعات: $msg" 'DarkRed' }
  }
}

# ---------------- new PC: no sign-in, the owner approves a code in the app ----------------
$pairTick = New-Object Windows.Forms.Timer; $pairTick.Interval = 4000
function Start-Pairing { if (-not $pairTick.Enabled) { $pairTick.Start(); Step-Pairing } }
function Step-Pairing {
  try {
    $r = Step-ATPairing
    if ($r.state -eq 'paired') { $pairTick.Stop(); AM-Log 'this PC was approved in the app'; Set-Status 'تمام — الكمبيوتر هذا توا يكتب الفواتير' 'DarkGreen'; Refresh-Feed; return }
    Set-Status "كمبيوتر جديد: افتح التطبيق ← «بيع من التلفون» ووافق على الكود  $($r.code)" 'DarkBlue'
  } catch { Set-Status "ما قدرتش نوصل للتطبيق (الإنترنت؟): $($_.Exception.Message)" 'DarkRed' }
}
$pairTick.Add_Tick({ Step-Pairing })

function Report($sale, [string]$state, [string]$message, [string]$invoiceNo) {
  try { [void](Invoke-ATRpc 'phone_sale_typer_result' @{ p_id = $sale.id; p_state = $state; p_message = $message; p_invoice_no = $invoiceNo }) }
  catch { AM-Log "report failed: $($_.Exception.Message)" }
}

# A sale recorded from an account that isn't a salesman (e.g. the admin): ask who sold it. $null = cancelled.
function Select-Sman($sale) {
  $d = New-Object Windows.Forms.Form
  $d.Text = 'مين البياع؟'; $d.RightToLeft = 'Yes'; $d.RightToLeftLayout = $true; $d.TopMost = $true
  $d.Font = New-Object Drawing.Font('Segoe UI', 12); $d.FormBorderStyle = 'FixedDialog'; $d.MaximizeBox = $false; $d.MinimizeBox = $false
  $d.StartPosition = 'CenterScreen'; $d.ClientSize = New-Object Drawing.Size(380, 330)
  $l = New-Object Windows.Forms.Label; $l.Text = "البيعة هذي ما فيهاش بياع ($($sale.customer_name)).`nاختار البياع اللي يتكتب في أمارسوفت:"
  $l.Location = '12,10'; $l.Size = '356,56'; $d.Controls.Add($l)
  $lb = New-Object Windows.Forms.ListBox; $lb.Location = '12,70'; $lb.Size = '356,190'; $lb.RightToLeft = 'No'
  $codes = @()
  foreach ($s in @($script:feed.salesmen)) { if ([string]$s.code -match '^\d\d$') { [void]$lb.Items.Add("$($s.code)  $($s.name)"); $codes += [string]$s.code } }
  $d.Controls.Add($lb)
  $ok = New-Object Windows.Forms.Button; $ok.Text = 'اكتب'; $ok.Location = '12,272'; $ok.Size = '120,42'; $ok.DialogResult = 'OK'; $ok.Enabled = $false
  $no = New-Object Windows.Forms.Button; $no.Text = 'إلغاء'; $no.Location = '142,272'; $no.Size = '100,42'; $no.DialogResult = 'Cancel'
  $d.Controls.AddRange(@($ok, $no)); $d.AcceptButton = $ok; $d.CancelButton = $no
  $lb.Add_SelectedIndexChanged({ $ok.Enabled = ($lb.SelectedIndex -ge 0) })
  $lb.Add_DoubleClick({ if ($lb.SelectedIndex -ge 0) { $d.DialogResult = 'OK'; $d.Close() } })
  # in front of the full-screen Remote Desktop, with a sound, so someone sees it
  $d.Add_Shown({ [void][ATWin2]::Front($d.Handle); $d.Activate(); [Media.SystemSounds]::Question.Play() })
  $r = $d.ShowDialog($form); $i = $lb.SelectedIndex; $d.Dispose()
  if ($r -ne 'OK' -or $i -lt 0) { return $null }
  return $codes[$i]
}

# Types one sale. $save: true = auto mode. Returns $true when it went all the way.
function Type-Sale($sale, [bool]$save) {
  if (-not $sale.sman) {
    # busy while asking: the 20 s timer keeps ticking under an open dialog and must not ask again
    if ($script:busy) { return $false }
    $script:busy = $true
    try { $code = Select-Sman $sale } finally { $script:busy = $false }
    if (-not $code) { $script:skip += $sale.id; Set-Status 'ما تكتبتش: ما اخترتش البياع' 'DarkRed'; return $false }
    $sale | Add-Member -NotePropertyName sman -NotePropertyValue $code -Force
  }
  $script:busy = $true
  $form.WindowState = 'Minimized'; [Windows.Forms.Application]::DoEvents(); Start-Sleep -Milliseconds 400
  try {
    $amMode = if ($save) { 'save' } else { 'type' }
    # the salesman list is recognised by this branch's codes
    $codes = @($script:feed.salesmen | ForEach-Object { [string]$_.code } | Where-Object { $_ -match '^\d\d$' })
    if ($codes.Count) { $script:AM_SmanCodes = $codes }
    $r = AM-TypeSale $sale $amMode
    if ($r.gold -and $r.gold -gt 0) { try { [void](Invoke-ATRpc 'phone_sale_set_rate' @{ p_branch = $script:feed.branch; p_gold = $r.gold }) } catch {} }
    if ($save) {
      Report $sale 'saved' $null $r.invoice_no
      AM-Log "SAVED sale $($sale.id) as invoice $($r.invoice_no)"
      $done = "✅ انحفظت فاتورة $($r.invoice_no)"; $color = 'DarkGreen'
      if ($script:printAuto) {
        try { if ((AM-PrintSaved $r.invoice_no) -eq 'printed') { $done += ' وانطبعت 🖨️' } }
        catch { $pm = $_.Exception.Message; AM-Log "print failed: $pm"; $done += ' — ⚠️ ' + $(if ($pm -like 'AMFAIL|*') { ($pm -split '\|', 3)[2] } else { 'ما انطبعتش، اطبعها بيدك (F8)' }); $color = 'DarkOrange' }
      }
      $form.WindowState = 'Normal'; Set-Status $done $color
    } else {
      try { [void](Set-ATTyped $sale.id) } catch {}
      AM-Log "TYPED sale $($sale.id) (waiting for the employee to save)"
      if ($script:printAuto -and $r.invoice_no) {
        $script:printWait = @{ no = [string]$r.invoice_no; since = Get-Date }; $printTick.Start()
        $form.WindowState = 'Normal'; Set-Status "راجع الفاتورة $($r.invoice_no) واحفظها — الطباعة نديرها أنا (ما تضغطش F8)" 'DarkBlue'
      } else {
        $form.WindowState = 'Normal'; Set-Status 'راجع الفاتورة في أمارسوفت، احفظها واطبعها' 'DarkBlue'
      }
      [Media.SystemSounds]::Asterisk.Play()
    }
    return $true
  } catch {
    $raw = $_.Exception.Message
    $msg = if ($raw -like 'AMFAIL|*') { ($raw -split '\|', 3)[2] } else { $raw }
    AM-Log "STOPPED sale $($sale.id): $raw"
    Report $sale 'needs_employee' $msg $null
    $script:paused = $true; Update-PauseButton
    $form.WindowState = 'Normal'
    Set-Status "⚠️ وقفت: $msg — كمّلها بيدك ولا ألغيها، وبعدين اضغط «كمّل»" 'DarkRed'
    [Windows.Media.SystemSounds]::Exclamation.Play() 2>$null
    return $false
  } finally { $script:busy = $false; Refresh-Feed }
}

$btnType.Add_Click({
  if ($script:busy) { return }
  $sel = $list.SelectedItems | Select-Object -First 1
  if (-not $sel) { Set-Status 'اختار بيعة من القائمة' 'DarkRed'; return }
  [void](Type-Sale $sel.Tag $false)
})
$btnUndo.Add_Click({
  $sel = $list.SelectedItems | Select-Object -First 1
  if (-not $sel) { return }
  try { [void](Undo-ATTyped $sel.Tag.id); Refresh-Feed } catch { Set-Status $_.Exception.Message 'DarkRed' }
})
$btnPause.Add_Click({ $script:paused = -not $script:paused; Update-PauseButton; Refresh-Feed })

# ---------------- automatic modes ----------------
# autotype = types by itself, the employee checks, saves and prints. auto = types and saves by itself.
# Starts a sale only when: not paused, nothing running, the PC untouched for 45 s (nobody is working in Amarsoft),
# the sale wasn't already typed or stopped once (those wait for the employee), and Amarsoft has no invoice with
# something typed in it open (someone is working, or the last one still waits to be saved): then it just waits.
$tick = New-Object Windows.Forms.Timer; $tick.Interval = 20000
$tick.Add_Tick({
  Refresh-Feed
  if ($mode -eq 'review' -or $script:paused -or $script:busy -or $script:printWait -or -not $script:feed) { return }
  if ([ATIdle]::IdleMs() -lt 45000) { return }
  $next = @($script:feed.sales) | Where-Object { -not $_.typer_state -and -not $_.typed_at -and $script:skip -notcontains $_.id } | Select-Object -First 1
  if (-not $next) { return }
  $script:busy = $true
  try { $open = AM-OpenInvoice } catch { $open = 'error' } finally { $script:busy = $false }
  if ($open -eq 'busy') { Set-Status 'بيعة تستنى: فيه فاتورة مفتوحة في أمارسوفت — احفظها، وبعدها نكتب الجاية' 'DarkBlue'; return }
  if ($open -eq 'error') { Set-Status 'بيعة تستنى: افتح «مبيعات المفرق» في أمارسوفت' 'DarkRed'; return }
  [void](Type-Sale $next ($mode -eq 'auto'))
})
# Printing: after the typer left an invoice for the employee, watch (every 3 s, looking only) until it's saved, then
# press F8 once. Cancelled (another number on screen) or 15 min without saving = stop watching, print nothing.
$printTick = New-Object Windows.Forms.Timer; $printTick.Interval = 3000
$printTick.Add_Tick({
  $w = $script:printWait
  if (-not $w) { $printTick.Stop(); return }
  if ($script:busy) { return }
  if (((Get-Date) - $w.since).TotalMinutes -gt 15) {
    AM-Log "print $($w.no): not saved in 15 min, stopped watching"; $script:printWait = $null; $printTick.Stop()
    Set-Status "الفاتورة $($w.no) ما تحفظتش — لو حفظتها، اطبعها بيدك (F8)" 'DarkRed'; return
  }
  $script:busy = $true
  try {
    $st = AM-SavedState $w.no
    if ($st -eq 'gone') {
      AM-Log "print $($w.no): invoice not on screen any more (cancelled?), nothing printed"
      $script:printWait = $null; $printTick.Stop(); Set-Status "الفاتورة $($w.no) ما تحفظتش (تلغت؟) — ما طبعتش" 'DarkRed'
    } elseif ($st -eq 'saved') {
      $script:printWait = $null; $printTick.Stop()
      Start-Sleep -Milliseconds 1200   # let Amarsoft finish saving
      $res = AM-PrintSaved $w.no
      if ($res -eq 'already') { Set-Status "الفاتورة $($w.no) انحفظت — الطباعة مفتوحة" 'DarkGreen' }
      else { Set-Status "✅ الفاتورة $($w.no) انحفظت وانطبعت 🖨️" 'DarkGreen' }
    }
  } catch {
    $pm = $_.Exception.Message; AM-Log "print $($w.no): $pm"; $script:printWait = $null; $printTick.Stop()
    Set-Status ("⚠️ " + $(if ($pm -like 'AMFAIL|*') { ($pm -split '\|', 3)[2] } else { "الفاتورة $($w.no): ما قدرتش نطبع — اطبعها بيدك (F8)" })) 'DarkRed'
  } finally { $script:busy = $false }
})
$form.Add_Shown({ Refresh-Feed; $tick.Start() })
[void]$form.ShowDialog()

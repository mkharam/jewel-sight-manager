# amarsoft-typer.ps1 — «كاتب الفواتير»: يجيب بيعات التلفون ويكتبها في أمارسوفت (Remote Desktop) زي الموظف.
# الوضع (config.json → mode):
#   review = يكتب الفاتورة لما تضغط الزر، ويتأكد منها خانة خانة، ويخليها مفتوحة: الموظف يراجع ويحفظ ويطبع.
#   autotype = نفس review، لكن يبدا وحده أول ما توصل بيعة من التلفون (يشيّك كل 5 ثواني).
#   auto   = نفس الشي، وكان كل خانة مطابقة يحفظها وحده. لو أي فرق: يوقف، يخلي الفاتورة للموظف، ويبلّغ التطبيق.
# الطباعة (print، مفتوحة إلا لو false): أول ما الفاتورة اللي كتبها تنحفظ، يضغط F8 مرة وحدة، وما يجاوبش على أي نافذة.
# ما يكتبش في ملفات أمارسوفت أبداً — الشاشة بس. ما يفتحش Remote Desktop: يخدم على النافذة المفتوحة.
param([switch]$NoAuto)
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
# Its own taskbar button (not grouped under PowerShell's icon), before any window: minimized, it's easy to find.
if (-not ('AT.App' -as [type])) { Add-Type -Namespace AT -Name App -MemberDefinition '[DllImport("shell32.dll", CharSet = CharSet.Unicode)] public static extern int SetCurrentProcessExplicitAppUserModelID(string id);' }
try { [void][AT.App]::SetCurrentProcessExplicitAppUserModelID('Makhrram.AmarsoftTyper') } catch {}
# One copy only: it opens with Windows and from the desktop icon, and two copies would type the same sale twice.
$isFirst = $false
$script:onlyOne = New-Object Threading.Mutex($true, 'Local\Makhrram.AmarsoftTyper', [ref]$isFirst)
if (-not $isFirst) {
  [void][Windows.Forms.MessageBox]::Show('كاتب الفواتير شغال من قبل (مخفي) — تلقاه جنب الساعة: دائرة ذهبية فيها «ف» (لو مش باينة، اضغط السهم ^ جنب الساعة).', 'كاتب الفواتير', 'OK', 'Information', 'Button1', 'RightAlign, RtlReading')
  exit
}
. (Join-Path $PSScriptRoot 'auth.ps1')
. (Join-Path $PSScriptRoot 'amarsoft.ps1')
. (Join-Path $PSScriptRoot 'update.ps1')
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

# While it types, the main window hides and this small red «وقّف» stays on top of Remote Desktop, in the bottom right
# corner (Amarsoft shows only its black background there). It never takes the keyboard from Remote Desktop (no
# activation, a label not a button), and every screen picture paints it black (SC_Mask), so the reading never sees it.
if (-not ('ATStopBar' -as [type])) {
Add-Type -ReferencedAssemblies System.Windows.Forms, System.Drawing -TypeDefinition @'
public class ATStopBar : System.Windows.Forms.Form {
  protected override bool ShowWithoutActivation { get { return true; } }
  protected override System.Windows.Forms.CreateParams CreateParams {
    get { System.Windows.Forms.CreateParams cp = base.CreateParams; cp.ExStyle |= 0x08000000 | 0x00000008 | 0x00000080; return cp; }
  }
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
# config.json → print_color: true = pick «اللون» in the printer's Properties each time (النوفليين)
if ($cfg.print_color) { $script:AM_PrintColor = $true }
# config.json → gen_codes: Amarsoft stock code of no-barcode pieces («18K GEN»), per karat (النوفليين: {"18": "18KGENRAL"})
if ($cfg.gen_codes) { foreach ($p in $cfg.gen_codes.PSObject.Properties) { $script:AM_GenCodes["$($cfg.branch)|$($p.Name)"] = [string]$p.Value } }
$script:printWait = $null
$script:busy = $false
$script:typing = $false
# Where the last sale stopped («وقّف» or a problem) on an invoice it had opened: resume.json, so «كمّل» goes on from
# that point, even after a restart. A stop point = paused at start-up.
$script:ResumeFile = Join-Path $script:AT_Dir 'resume.json'
$script:resume = $null
if (Test-Path $script:ResumeFile) { try { $script:resume = Get-Content $script:ResumeFile -Raw -Encoding UTF8 | ConvertFrom-Json } catch { $script:resume = $null } }
$script:paused = [bool]$script:resume
$script:feed = $null
$script:listSig = $null
$script:lastInputBefore = 0

# ---------------- window ----------------
$form = New-Object Windows.Forms.Form
$form.Text = "كاتب الفواتير $(Get-ATVersion $PSScriptRoot)".Trim()   # the version, to see at a glance which PC has what
$form.RightToLeft = 'Yes'; $form.RightToLeftLayout = $true
# Hidden (owner, 31 Dec 2026): no taskbar button, so nobody closes it by mistake. While it types only the red «وقّف»
# shows; the window opens by itself only when someone is needed (stopped, print failed, invoice to review, new PC
# code, no connection for 3 min). Its X hides it again (it keeps running); the gold «ف» by the clock opens it.
$form.TopMost = $true; $form.FormBorderStyle = 'FixedSingle'; $form.MaximizeBox = $false; $form.MinimizeBox = $false
$form.ShowInTaskbar = $false; $form.Opacity = 0   # starts hidden: the first Shown hides it before it is drawn
$script:quitting = $false
# icon: a gold circle with «ف» (فواتير), on the window and its taskbar button
try {
  $ib = New-Object Drawing.Bitmap 64, 64; $ig = [Drawing.Graphics]::FromImage($ib); $ig.SmoothingMode = 'AntiAlias'; $ig.TextRenderingHint = 'AntiAliasGridFit'
  $ig.FillEllipse((New-Object Drawing.SolidBrush ([Drawing.Color]::FromArgb(184, 134, 11))), 1, 1, 62, 62)
  $sf = New-Object Drawing.StringFormat; $sf.Alignment = 'Center'; $sf.LineAlignment = 'Center'
  $ig.DrawString('ف', (New-Object Drawing.Font('Segoe UI', 30, [Drawing.FontStyle]::Bold)), [Drawing.Brushes]::White, (New-Object Drawing.RectangleF 0, -2, 64, 64), $sf); $ig.Dispose()
  $form.Icon = [Drawing.Icon]::FromHandle($ib.GetHicon())
} catch {}
function Show-Main { $form.Opacity = 1; if (-not $form.Visible) { $form.Show() }; $form.WindowState = 'Normal'; [Windows.Forms.Application]::DoEvents() }
function Hide-Main { if ($form.Visible) { $form.Hide() }; [Windows.Forms.Application]::DoEvents() }
# after a sale: shown only when something needs the employee; all fine = stays hidden
function Show-Window([bool]$fine) { if (-not $fine) { Show-Main } }
# X = hide, not close. Paused, it stays open: a hidden paused typer would type nothing without anyone knowing.
$form.Add_FormClosing({
  param($s, $e)
  if ($script:quitting -or $e.CloseReason -ne 'UserClosing') { return }
  $e.Cancel = $true
  if ($script:paused -and $mode -ne 'review') { Show-Note 'كاتب الفواتير موقوف — اضغط «كمّل» قبل ما تسكّره' 'DarkRed'; return }
  Hide-Main
})
# the gold «ف» next to the clock: click = open the window
$tray = New-Object Windows.Forms.NotifyIcon
$tray.Text = 'كاتب الفواتير'
$tray.Icon = if ($form.Icon) { $form.Icon } else { [Drawing.SystemIcons]::Application }
$tray.Visible = $true
$tray.Add_Click({ Show-Main; $form.Activate() })
$form.Font = New-Object Drawing.Font('Segoe UI', 11)
$form.Size = New-Object Drawing.Size(470, 352)
$wa = [Windows.Forms.Screen]::PrimaryScreen.WorkingArea
$form.StartPosition = 'Manual'; $form.Location = New-Object Drawing.Point(($wa.Right - 480), ($wa.Bottom - 362))

$status = New-Object Windows.Forms.Label
$status.Dock = 'Top'; $status.Height = 76; $status.Padding = '6,4,6,4'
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
# status: line 1 = the summary (every 5 s), then the last thing that happened (stays until the next sale / «كمّل»)
$script:summary = ''; $script:note = $null
function Render-Status { if ($script:note) { Set-Status "$($script:summary)`n$($script:note.t)" $script:note.c } else { Set-Status $script:summary } }
function Show-Note([string]$t, [string]$color = 'Black') { $script:note = if ($t) { @{ t = $t; c = $color } } else { $null }; Render-Status }
function Update-PauseButton { $btnPause.Text = if ($script:paused) { 'كمّل' } else { 'وقّف' }; $btnPause.Enabled = $true; $btnPause.Visible = ($mode -ne 'review') }

$stopBar = New-Object ATStopBar
$stopBar.FormBorderStyle = 'None'; $stopBar.ShowInTaskbar = $false; $stopBar.TopMost = $true; $stopBar.StartPosition = 'Manual'
$stopBar.Size = New-Object Drawing.Size(240, 64)
$scrB = [Windows.Forms.Screen]::PrimaryScreen.Bounds
$stopBar.Location = New-Object Drawing.Point(($scrB.Right - 250), ($scrB.Bottom - 140))
$stopLbl = New-Object Windows.Forms.Label
$stopLbl.Dock = 'Fill'; $stopLbl.TextAlign = 'MiddleCenter'; $stopLbl.RightToLeft = 'Yes'; $stopLbl.Cursor = [Windows.Forms.Cursors]::Hand
$stopLbl.Font = New-Object Drawing.Font('Segoe UI', 16, [Drawing.FontStyle]::Bold); $stopLbl.ForeColor = [Drawing.Color]::White
$stopBar.Controls.Add($stopLbl)
$stopLbl.Add_Click({
  if ($script:typing -and -not $script:AM_PauseAsked) {
    $script:AM_PauseAsked = $true; $stopLbl.Text = 'يوقف…'; $stopLbl.BackColor = [Drawing.Color]::DimGray; $stopLbl.Refresh()
  }
})
function Show-StopBar {
  $stopLbl.Text = 'وقّف'; $stopLbl.BackColor = [Drawing.Color]::Firebrick; $stopBar.Show(); $stopBar.Refresh()
  $script:SC_Mask = New-Object Drawing.Rectangle($stopBar.Left, $stopBar.Top, $stopBar.Width, $stopBar.Height)
}
function Hide-StopBar { $script:SC_Mask = $null; $stopBar.Hide() }

function Where-Text($at, $sale) {
  if (-not $at -or -not $at.qayd) { return 'قبل ما تنفتح الفاتورة' }
  $n = @($sale.items).Count
  switch ([string]$at.step) {
    'line'        { if ([int]$at.line -gt $n) { "فاتورة $($at.qayd)، بعد ما دخلت القطع" } else { "فاتورة $($at.qayd)، القطعة $($at.line) من $n" } }
    'after_items' { "فاتورة $($at.qayd)، بعد القطع (الخصم والدفع)" }
    'saving'      { "فاتورة $($at.qayd)، بعد ما ضغطت «حفظ»" }
    default       { "فاتورة $($at.qayd)، قبل الزبون" }
  }
}
function Save-Resume($sale) {
  $at = $script:AM_At
  $o = [ordered]@{ sale_id = [string]$sale.id; sman = [string]$sale.sman; step = [string]$at.step; line = [int]$at.line; qayd = [string]$at.qayd; at = (Get-Date).ToString('s') }
  $script:resume = [pscustomobject]$o
  [IO.File]::WriteAllText($script:ResumeFile, ($o | ConvertTo-Json -Compress), (New-Object Text.UTF8Encoding $false))
}
function Clear-Resume { $script:resume = $null; Remove-Item $script:ResumeFile -Force -ErrorAction SilentlyContinue }
function Clear-ResumeFor($id) { if ($script:resume -and $script:resume.sale_id -eq $id) { Clear-Resume } }
function Resume-Target { if ($script:resume -and $script:feed) { @($script:feed.sales) | Where-Object { $_.id -eq $script:resume.sale_id } | Select-Object -First 1 } }
$script:skip = @()   # sales whose «مين البياع؟» was cancelled: not typed by itself again (the button still works)
Update-PauseButton

function Mask-Phone($p) { if (-not $p) { return '' }; $d = ($p -replace '\D', ''); if ($d.Length -le 3) { return $d }; '***' + $d.Substring($d.Length - 3) }

function Refresh-Feed {
  if ($script:busy) { return }
  try {
    $script:feed = Get-ATFeed
    $script:feedFailSince = $null
    # redraw only when something changed: every 5 s it would flicker and lose the selected sale
    $sig = ConvertTo-Json @($script:feed.sales) -Compress -Depth 6
    if ($sig -ne $script:listSig) { $script:listSig = $sig; $list.Items.Clear()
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
    } }
    $n = @($script:feed.sales).Count
    if (-not $script:busy) {
      $m = if ($mode -ne 'review' -and $script:paused) { 'موقوف' }
           elseif ($mode -eq 'auto') { if ($script:printAuto) { 'يكتب ويحفظ ويطبع وحده' } else { 'يكتب ويحفظ وحده' } }
           elseif ($mode -eq 'autotype') { 'يكتب وحده والموظف يحفظ' }
           else { 'يكتب والموظف يحفظ' }
      $script:summary = "$($script:feed.user) · فرع $($script:feed.branch) · $n بيعة تستنى · $m"; Render-Status
    }
  } catch {
    $msg = $_.Exception.Message
    if ($msg -like 'NOT_PAIRED*') { $script:feed = $null; $script:listSig = $null; $list.Items.Clear(); Start-Pairing }
    else {
      Set-Status "ما قدرتش نجيب البيعات: $msg" 'DarkRed'
      # a short internet cut doesn't open the window; 3 minutes without the sales list does
      if (-not $script:feedFailSince) { $script:feedFailSince = Get-Date }
      elseif (((Get-Date) - $script:feedFailSince).TotalMinutes -ge 3) { Show-Main }
    }
  }
}

# ---------------- new PC: no sign-in, the owner approves a code in the app ----------------
$pairTick = New-Object Windows.Forms.Timer; $pairTick.Interval = 4000
function Start-Pairing { if (-not $pairTick.Enabled) { $pairTick.Start(); Step-Pairing } }
function Step-Pairing {
  try {
    $r = Step-ATPairing
    if ($r.state -eq 'paired') { $pairTick.Stop(); AM-Log 'this PC was approved in the app'; Set-Status 'تمام — الكمبيوتر هذا توا يكتب الفواتير' 'DarkGreen'; Refresh-Feed; Hide-Main; return }
    Show-Main; Set-Status "كمبيوتر جديد: افتح التطبيق ← «بيع من التلفون» ووافق على الكود  $($r.code)" 'DarkBlue'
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
  $r = if ($form.Visible) { $d.ShowDialog($form) } else { $d.ShowDialog() }; $i = $lb.SelectedIndex; $d.Dispose()
  if ($r -ne 'OK' -or $i -lt 0) { return $null }
  return $codes[$i]
}

# Types one sale. $save: true = auto mode. $resume: where an earlier try stopped (resume.json), or $null.
# Returns $true when it went all the way.
function Type-Sale($sale, [bool]$save, $resume = $null) {
  if (-not $sale.sman) {
    # busy while asking: the 5 s timer keeps ticking under an open dialog and must not ask again
    if ($script:busy) { return $false }
    $script:busy = $true
    try { $code = Select-Sman $sale } finally { $script:busy = $false }
    if (-not $code) { $script:skip += $sale.id; Show-Note 'ما تكتبتش: ما اخترتش البياع' 'DarkRed'; return $false }
    $sale | Add-Member -NotePropertyName sman -NotePropertyValue $code -Force
  }
  $script:busy = $true; $script:typing = $true; $script:AM_PauseAsked = $false; $script:note = $null
  Hide-Main; Show-StopBar; [Windows.Forms.Application]::DoEvents(); Start-Sleep -Milliseconds 400
  try {
    $amMode = if ($save) { 'save' } else { 'type' }
    # the salesman list is recognised by this branch's codes
    $codes = @($script:feed.salesmen | ForEach-Object { [string]$_.code } | Where-Object { $_ -match '^\d\d$' })
    if ($codes.Count) { $script:AM_SmanCodes = $codes }; $script:AM_Branch = [string]$script:feed.branch
    $r = AM-TypeSale $sale $amMode $resume
    Clear-ResumeFor $sale.id
    if ($r.state -eq 'by_hand') {
      Report $sale 'saved' $null $r.invoice_no
      AM-Log "sale $($sale.id): invoice $($r.invoice_no) was saved by hand"
      Show-Window $true; Show-Note "الفاتورة $($r.invoice_no) انحفظت بيدكم — اطبعوها لو ما انطبعتش" 'DarkGreen'
      return $true
    }
    if ($r.state -eq 'gone') {
      Show-Main
      Show-Note "الفاتورة $($r.invoice_no) ما عادش مفتوحة (تلغت؟) — ما عاودتش كتبتها وحدي. لو تبوها تنكتب: دبل كليك عليها في القائمة" 'DarkOrange'
      return $false
    }
    if ($r.gold -and $r.gold -gt 0) { try { [void](Invoke-ATRpc 'phone_sale_set_rate' @{ p_branch = $script:feed.branch; p_gold = $r.gold }) } catch {} }
    if ($save) {
      Report $sale 'saved' $null $r.invoice_no
      AM-Log "SAVED sale $($sale.id) as invoice $($r.invoice_no)"
      $done = Print-Saved $r.invoice_no
      Show-Window ($done[1] -eq 'DarkGreen'); Show-Note $done[0] $done[1]
    } else {
      try { [void](Set-ATTyped $sale.id) } catch {}
      AM-Log "TYPED sale $($sale.id) (waiting for the employee to save)"
      if ($script:printAuto -and $r.invoice_no) {
        $script:printWait = @{ no = [string]$r.invoice_no; since = Get-Date }; $printTick.Start()
        Show-Main; Show-Note "راجع الفاتورة $($r.invoice_no) واحفظها — الطباعة نديرها أنا (ما تضغطش F8)" 'DarkBlue'
      } else {
        Show-Main; Show-Note 'راجع الفاتورة في أمارسوفت، احفظها واطبعها' 'DarkBlue'
      }
      [Media.SystemSounds]::Asterisk.Play()
    }
    # «وقّف» pressed while it saved / printed: nothing left to stop in this one, so stop before the next
    if ($script:AM_PauseAsked) { $script:paused = $true; Update-PauseButton }
    return $true
  } catch {
    $raw = $_.Exception.Message
    $at = $script:AM_At
    $where = Where-Text $at $sale
    $script:paused = $true; Update-PauseButton
    Show-Main
    if ($raw -like 'AMPAUSE|*') {
      Save-Resume $sale
      AM-Log "PAUSED sale $($sale.id) at $($at.step) $($at.line) (invoice $($at.qayd))"
      Show-Note "⏸ موقوف عند $where — «كمّل» يكمّل من هنا" 'DarkBlue'
      return $false
    }
    $msg = if ($raw -like 'AMFAIL|*') { ($raw -split '\|', 3)[2] } else { $raw }
    AM-Log "STOPPED sale $($sale.id) at $(if ($at) { "$($at.step) $($at.line) (invoice $($at.qayd))" } else { 'start' }): $raw"
    Report $sale 'needs_employee' "$msg ($where)" $null
    if ($at -and $at.qayd) {
      # its own invoice is open: «كمّل» goes on from the last safe point
      Save-Resume $sale
      Show-Note "⚠️ وقفت عند ${where}: $msg — صلّحها واضغط «كمّل» يكمّل من هنا (ولا كمّلها بيدك واحفظها)" 'DarkRed'
    } else {
      Clear-ResumeFor $sale.id
      Show-Note "⚠️ ما بديتش البيعة: $msg — صلّحها واضغط «كمّل» (البيعة: دبل كليك عليها تنكتب من جديد)" 'DarkRed'
    }
    [Windows.Media.SystemSounds]::Exclamation.Play() 2>$null
    return $false
  } finally { Hide-StopBar; $script:typing = $false; $script:busy = $false; Refresh-Feed }
}

# After a save: print (if on) and say how it went. Returns @(text, colour).
function Print-Saved([string]$no) {
  $done = "✅ انحفظت فاتورة $no"; $color = 'DarkGreen'
  if ($script:printAuto) {
    try { if ((AM-PrintSaved $no) -eq 'printed') { $done += ' وانطبعت 🖨️' } }
    catch { $pm = $_.Exception.Message; AM-Log "print failed: $pm"; $done += ' — ⚠️ ' + $(if ($pm -like 'AMFAIL|*') { ($pm -split '\|', 3)[2] } else { 'ما انطبعتش، اطبعها بيدك (F8)' }); $color = 'DarkOrange' }
  }
  return @($done, $color)
}

# «كمّل» after it had pressed «حفظ» and couldn't see the result, when the sale already left the list (the app matches
# it to the invoice as soon as the sync brings it, seconds after the save): look at the screen; that invoice saved =
# report it and print it, like a normal save. Never types anything.
function Finish-Saving($r) {
  $sale = [pscustomobject]@{ id = [string]$r.sale_id; sman = [string]$r.sman; items = @() }
  $script:busy = $true; $script:typing = $true; $script:AM_PauseAsked = $false; $script:note = $null
  Hide-Main; Show-StopBar; [Windows.Forms.Application]::DoEvents(); Start-Sleep -Milliseconds 400
  try {
    AM-FindAnchor | Out-Null
    $shown = (AM-Read 470 -86 552 -64) -replace '\D', ''; $editing = AM-IsEditing
    AM-Log "finish after save: screen shows $shown editing=$editing (wanted $($r.qayd))"
    Clear-Resume
    Show-Main
    if ($shown -ne [string]$r.qayd -or $editing) { Show-Note "الفاتورة $($r.qayd) مش ظاهرة محفوظة في أمارسوفت (الشاشة فيها $shown) — شوفها بيدك" 'DarkRed'; return }
    Report $sale 'saved' $null $r.qayd
    AM-Log "SAVED sale $($r.sale_id) as invoice $($r.qayd) (seen after resume)"
    Hide-Main
    $done = Print-Saved $r.qayd
    Show-Window $true; Show-Note $done[0] $done[1]
  } catch {
    $m = $_.Exception.Message; AM-Log "finish after save failed: $m"; Show-Main
    $script:paused = $true; Update-PauseButton   # resume.json stays: «كمّل» tries again
    Show-Note ('⚠️ ' + $(if ($m -like 'AMFAIL|*') { ($m -split '\|', 3)[2] } else { $m })) 'DarkRed'
  } finally { Hide-StopBar; $script:typing = $false; $script:busy = $false; Refresh-Feed }
}

# «كمّل» after a stop on an invoice it had opened: go on from that point (resume.json).
function Resume-Last {
  Refresh-Feed
  $s = Resume-Target
  if (-not $s -and $script:resume.step -eq 'saving') { Finish-Saving $script:resume; return }
  if (-not $s) {
    Clear-Resume
    Show-Note 'البيعة اللي وقف فيها ما عادش في القائمة (تلغت من التطبيق؟) — لو فاتورتها لسه مفتوحة في أمارسوفت ألغيها' 'DarkRed'
    return
  }
  if ($script:resume.sman -and -not $s.sman) { $s | Add-Member -NotePropertyName sman -NotePropertyValue ([string]$script:resume.sman) -Force }
  [void](Type-Sale $s ($mode -eq 'auto') $script:resume)
}

$btnType.Add_Click({
  if ($script:busy) { return }
  $sel = $list.SelectedItems | Select-Object -First 1
  if (-not $sel) { Show-Note 'اختار بيعة من القائمة' 'DarkRed'; return }
  $r = if ($script:resume -and $script:resume.sale_id -eq $sel.Tag.id) { $script:resume } else { $null }
  [void](Type-Sale $sel.Tag $false $r)
})
$btnUndo.Add_Click({
  $sel = $list.SelectedItems | Select-Object -First 1
  if (-not $sel) { return }
  try { [void](Undo-ATTyped $sel.Tag.id); Refresh-Feed } catch { Show-Note $_.Exception.Message 'DarkRed' }
})
# «وقّف» / «كمّل». While typing, «وقّف» (here or the red one on top of Remote Desktop) stops at the next safe point.
$btnPause.Add_Click({
  if ($script:typing) { $script:AM_PauseAsked = $true; $btnPause.Text = 'يوقف…'; $btnPause.Enabled = $false; return }
  if ($script:busy) { return }
  if (-not $script:paused) { $script:paused = $true; Update-PauseButton; Show-Note 'موقوف — ما يكتبش لين تضغط «كمّل»' 'DarkBlue'; return }
  $script:paused = $false; Update-PauseButton; $script:note = $null
  if ($script:resume) { Resume-Last } else { Refresh-Feed }
})
# Double click on a sale = type it (again) now: for a sale that stopped and was cancelled in Amarsoft.
$list.Add_DoubleClick({
  if ($script:busy) { return }
  $sel = $list.SelectedItems | Select-Object -First 1
  if (-not $sel) { return }
  $s = $sel.Tag
  if ($s.typed_at) { Show-Note 'البيعة هذي انكتبت قبل وتستنى الحفظ — شوفها في أمارسوفت' 'DarkBlue'; return }
  $q = [Windows.Forms.MessageBox]::Show($form, "نكتب بيعة $($s.customer_name) ($($s.net_ld) د.ل) في أمارسوفت توا؟", 'كاتب الفواتير', 'YesNo', 'Question', 'Button2', 'RightAlign, RtlReading')
  if ($q -ne 'Yes') { return }
  $r = if ($script:resume -and $script:resume.sale_id -eq $s.id) { $script:resume } else { $null }
  $script:paused = $false; Update-PauseButton
  [void](Type-Sale $s ($mode -eq 'auto') $r)
})

# ---------------- automatic modes ----------------
# autotype = types by itself, the employee checks, saves and prints. auto = types and saves by itself.
# Starts a sale as soon as it arrives, even if someone is touching the PC (owner, 15 Dec), when: not paused, nothing running,
# the sale wasn't already typed or stopped once (those wait for the employee), and Amarsoft has no invoice with
# something typed in it open (someone is working, or the last one still waits to be saved): then it just waits.
# Every look brings Remote Desktop to the front, so after such a «wait» it looks again only when the PC has been untouched
# for 10 s, and at most every 20 s: the employee can finish the open invoice in peace. Same for a NEW invoice still
# empty (it would be cancelled): someone touching the PC may be about to fill it.
$script:heldAt = $null
$tick = New-Object Windows.Forms.Timer; $tick.Interval = 5000
$tick.Add_Tick({
  Refresh-Feed
  if ($mode -eq 'review' -or $script:paused -or $script:busy -or $script:printWait -or -not $script:feed) { return }
  $next = @($script:feed.sales) | Where-Object { -not $_.typer_state -and -not $_.typed_at -and $script:skip -notcontains $_.id } | Select-Object -First 1
  if (-not $next) { $script:heldAt = $null; Check-Update; return }
  $touched = [ATIdle]::IdleMs() -lt 10000   # before looking: bringing Remote Desktop forward may count as a touch
  if ($script:heldAt -and ($touched -or ((Get-Date) - $script:heldAt).TotalSeconds -lt 20)) { return }
  $script:busy = $true
  try { $open = AM-OpenInvoice } catch { $open = 'error' } finally { $script:busy = $false }
  if ($open -eq 'empty' -and $touched) { $open = 'busy' }
  if ($open -eq 'busy') { $script:heldAt = Get-Date; Show-Note 'بيعة تستنى: فيه فاتورة مفتوحة في أمارسوفت — احفظها، وبعدها نكتب الجاية' 'DarkBlue'; return }
  if ($open -eq 'error') { $script:heldAt = Get-Date; Show-Note 'بيعة تستنى: افتح «مبيعات المفرق» في أمارسوفت' 'DarkRed'; return }
  $script:heldAt = $null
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
    Show-Note "الفاتورة $($w.no) ما تحفظتش — لو حفظتها، اطبعها بيدك (F8)" 'DarkRed'; return
  }
  $script:busy = $true
  try {
    $st = AM-SavedState $w.no
    if ($st -eq 'gone') {
      AM-Log "print $($w.no): invoice not on screen any more (cancelled?), nothing printed"
      $script:printWait = $null; $printTick.Stop(); Show-Note "الفاتورة $($w.no) ما تحفظتش (تلغت؟) — ما طبعتش" 'DarkRed'
    } elseif ($st -eq 'saved') {
      $script:printWait = $null; $printTick.Stop()
      Start-Sleep -Milliseconds 1200   # let Amarsoft finish saving
      $res = AM-PrintSaved $w.no
      if ($res -eq 'already') { Show-Note "الفاتورة $($w.no) انحفظت — الطباعة مفتوحة" 'DarkGreen' }
      else { Show-Note "✅ الفاتورة $($w.no) انحفظت وانطبعت 🖨️" 'DarkGreen'; Hide-Main }
    }
  } catch {
    $pm = $_.Exception.Message; AM-Log "print $($w.no): $pm"; $script:printWait = $null; $printTick.Stop()
    Show-Note ("⚠️ " + $(if ($pm -like 'AMFAIL|*') { ($pm -split '\|', 3)[2] } else { "الفاتورة $($w.no): ما قدرتش نطبع — اطبعها بيدك (F8)" })) 'DarkRed'
  } finally { $script:busy = $false }
})
# ---------------- updates from main (update.ps1) ----------------
# Only the installed copy, and only between sales: nothing running, waiting, paused or half typed.
$script:nextUpdate = Get-Date
$script:updateError = ''
function Check-Update {
  if ($script:busy -or $script:paused -or $script:printWait -or $script:resume -or (Get-Date) -lt $script:nextUpdate) { return }
  if (-not $script:feed -or @($script:feed.sales | Where-Object { -not $_.typer_state -and -not $_.typed_at }).Count) { return }
  if ($PSScriptRoot -ne $script:AT_Dir) { return }
  $script:nextUpdate = (Get-Date).AddMinutes(30)
  $script:busy = $true
  try {
    $v = Update-ATFiles $PSScriptRoot
    $script:updateError = ''
    if (-not $v) { return }
    AM-Log "updated to $v, restarting"
    $tick.Stop(); $script:onlyOne.Dispose()   # let the new copy in
    $ps = Join-Path $env:WINDIR 'System32\WindowsPowerShell\v1.0\powershell.exe'
    (New-Object -ComObject Shell.Application).ShellExecute($ps, "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$(Join-Path $PSScriptRoot 'amarsoft-typer.ps1')`"", $PSScriptRoot)
    $script:quitting = $true; $tray.Visible = $false; $form.Close()
  } catch {
    $m = $_.Exception.Message
    if ($m -ne $script:updateError) { $script:updateError = $m; AM-Log "update check: $m" }   # once, not every 30 min
  } finally { $script:busy = $false }
}
$form.Add_Shown({
  Hide-Main; $form.Opacity = 1
  Refresh-Feed
  if ($script:resume) { Show-Main; $s = Resume-Target; Show-Note "⏸ موقوف عند $(Where-Text $script:resume $s) — «كمّل» يكمّل من هنا" 'DarkBlue' }
  $tick.Start()
})
$script:feedFailSince = $null
# Application.Run, not ShowDialog: hiding a ShowDialog window would end it
[Windows.Forms.Application]::Run($form)
$tray.Visible = $false; $tray.Dispose()

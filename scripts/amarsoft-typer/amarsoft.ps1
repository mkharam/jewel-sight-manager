# amarsoft.ps1 - drives Amarsoft's «مبيعات المفرق» screen through Remote Desktop, like a person (keys, mouse, clipboard).
# NEVER writes Amarsoft files. Saves only in mode 'save' and only when every check passes.
. (Join-Path $PSScriptRoot 'screen.ps1')

$script:AM_K = 1920.0 / 1456.0     # offsets below were measured on 1456-wide screenshots
$script:AM_C = $null               # centre of the grid header «VAT %» in screen pixels (anchor)
$script:AM_LogFile = Join-Path $env:LOCALAPPDATA 'AmarsoftTyper\typer.log'

function AM-Log([string]$m) { $line = "{0:yyyy-MM-dd HH:mm:ss} {1}" -f (Get-Date), $m; Add-Content -Path $script:AM_LogFile -Value $line -Encoding UTF8; Write-Host $line }
function AM-Fail([string]$code, [string]$arabic) {
  # Keep a picture of the screen at the moment it stopped (only the last 10), to see what went wrong.
  try {
    $dir = Join-Path $env:LOCALAPPDATA 'AmarsoftTyper\fails'; New-Item -ItemType Directory -Force $dir | Out-Null
    $b = SC-Grab 0 0 1920 1080; $b.Save((Join-Path $dir ("{0:yyyyMMdd-HHmmss}-{1}.png" -f (Get-Date), $code))); $b.Dispose()
    Get-ChildItem $dir -Filter *.png | Sort-Object LastWriteTime -Descending | Select-Object -Skip 10 | Remove-Item -Force
  } catch {}
  throw "AMFAIL|$code|$arabic"
}

# offset (in 1456-screenshot pixels from the «VAT %» header centre) -> screen point
function AM-P([double]$dx, [double]$dy) { @([double]($script:AM_C[0] + $dx * $script:AM_K), [double]($script:AM_C[1] + $dy * $script:AM_K)) }
function AM-Click([double]$dx, [double]$dy, [int]$n = 1) { $p = AM-P $dx $dy; SC-Click $p[0] $p[1] $n }
function AM-ReadBox($a, $b) {
  foreach ($pad in 0, 5) { foreach ($sc in 3.0, 2.0, 4.0) {
    $t = SC-OcrText ([int]$a[0]) ([int]($a[1] - $pad)) ([int]($b[0] - $a[0])) ([int]($b[1] - $a[1] + 2 * $pad)) $sc
    if ($t -and $t.Trim()) { return $t }
  } }
  return ''
}
function AM-Read([double]$dx1, [double]$dy1, [double]$dx2, [double]$dy2) { AM-ReadBox (AM-P $dx1 $dy1) (AM-P $dx2 $dy2) }
# «رقم القيد»: the longest digit run. A new invoice's box reads «1090 1» (its edge as a 1; النوفليين 2026-12-15).
# Any real amount in an OCR text: numbers with a decimal point, cut to 3 decimals, above 0. A box edge read as an extra
# «1» («0.0001», or a lone «1») does not count.
function AM-AnyAmount([string]$t) {
  foreach ($m in [regex]::Matches(($t -replace '[Oo]', '0'), '\d[\d,]*\.\d+')) {
    $p = ($m.Value -replace ',', '') -split '\.'; $v = [decimal]::Parse($p[0] + '.' + $p[1].Substring(0, [Math]::Min(3, $p[1].Length)), [Globalization.CultureInfo]::InvariantCulture)
    if ($v -gt 0) { return $true }
  }
  return $false
}
if (-not ('ATKeyb' -as [type])) {
Add-Type -TypeDefinition @"
using System; using System.Runtime.InteropServices;
public static class ATKeyb { [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra); }
"@
}
# Ctrl+V held long enough for Remote Desktop to pass the Ctrl on (SendKeys' fast ^v sometimes arrived as a plain «v»).
function AM-PasteSlow([string]$s) {
  if (-not [ATWin]::SetArabicClipboard($s)) { throw 'CLIPBOARD_BUSY' }
  Start-Sleep -Milliseconds 500
  SC-Guard
  [ATKeyb]::keybd_event(0x11, 0x1D, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 120
  [ATKeyb]::keybd_event(0x56, 0x2F, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 60
  [ATKeyb]::keybd_event(0x56, 0x2F, 2, [UIntPtr]::Zero); Start-Sleep -Milliseconds 120
  [ATKeyb]::keybd_event(0x11, 0x1D, 2, [UIntPtr]::Zero); Start-Sleep -Milliseconds 500
}
# Dark columns inside the new-customer card's name box («العميل»), measured from the card's phone word (gx, gy).
function AM-NameInk([double]$gx, [double]$gy, [double]$K) {
  $x0 = [int]($gx - 180 * $K); $y0 = [int]($gy + 12 * $K); $w = [int](280 * $K); $h = [int](13 * $K)
  $b = SC-Grab $x0 $y0 $w $h; $n = 0
  for ($x = 0; $x -lt $b.Width; $x++) { for ($y = 0; $y -lt $b.Height; $y++) { $c = $b.GetPixel($x, $y); if ($c.R -lt 110 -and $c.G -lt 110 -and $c.B -lt 110) { $n++; break } } }
  $b.Dispose(); return $n
}
function AM-Qayd { $r = @([regex]::Matches((AM-Read 470 -86 552 -64), '\d+') | ForEach-Object { $_.Value } | Sort-Object Length -Descending); if ($r.Count) { return [string]$r[0] }; return '' }

# Amarsoft shows every amount with 3 decimals («250.000»). OCR sometimes drops the dot or reads it as a comma
# («250000», «250,000»; the net as «24,750000»), and SC-Num then reads 250 thousand. 13 Dec, sale cb5a9b23: the
# discount 250 was read as 250000 and the invoice stopped at the final check, right before saving. When the expected
# amount is known, also try «all the digits ÷ 1000» (the last 3 digits are the decimals). A really wrong amount still
# differs: 250000 on screen is «250,000.000» → 250000 either way.
function AM-NumAs([string]$t, [decimal]$want) {
  $v = SC-Num $t
  if ($null -ne $v -and [Math]::Abs($v - $want) -lt 1) { return $v }
  $c = $t -replace '[Oo]', '0' -replace '[lI|]', '1' -replace '\s*([.,])\s*', '$1'
  $m = [regex]::Match($c, '\d[\d.,]*\d')
  if ($m.Success) {
    $d = $m.Value -replace '\D', ''
    if ($d.Length -ge 4 -and $d.Length -le 16) { $a = [decimal]$d / 1000; if ([Math]::Abs($a - $want) -lt 1) { return $a } }
  }
  return $v
}

# The grid header «VAT %»: OCR reads it as «VAT» or, often in browse mode, «VAT%» in one word. (The item dialog's
# «VAT Apply On» is skipped.) Topmost one wins.
function AM-AnchorWord($lines) {
  $best = $null
  foreach ($l in $lines) { if ($l.Text -match 'Apply') { continue }
    foreach ($w in $l.Words) { if ($w.Text -match '^VAT%?$' -and (-not $best -or $w.Y -lt $best.Y)) { $best = $w } } }
  return $best
}
# Where is «VAT %» now? Near $near first (if known), then the whole screen, then the screen in tiles: the narrow
# header is often missed on the whole screen but read on a part of it (13 Dec: missed on the whole screen in 4 stop
# pictures, found in all 4 by 480x240 tiles at zoom 1.5). Returns the anchor point, or $null.
function AM-LocateVAT($near) {
  $pt = { param($w) , @([double]($w.X + 17 * $script:AM_K), [double]($w.Y + 3.5 * $script:AM_K)) }
  if ($near) {
    $rx = [int][Math]::Max(0, $near[0] - 160); $ry = [int][Math]::Max(0, $near[1] - 60)
    foreach ($sc in 3.0, 2.5) { $b = AM-AnchorWord (SC-Ocr $rx $ry 320 120 $sc); if ($b) { return (& $pt $b) } }
  }
  foreach ($sc in 1.5, 2.0) { $b = AM-AnchorWord (SC-Ocr 0 0 1920 1080 $sc); if ($b) { return (& $pt $b) } }
  foreach ($sc in 1.5, 2.0) {
    foreach ($y in 0, 220, 440, 660, 840) { foreach ($x in 0, 400, 800, 1200, 1440) {
      $b = AM-AnchorWord (SC-Ocr $x $y 480 240 $sc); if ($b) { return (& $pt $b) } } }
  }
  return $null
}
function AM-FindAnchor {
  if (-not (SC-FocusRdp)) { AM-Fail 'NO_FOCUS' 'ما قدرتش نجيب نافذة Remote Desktop لقدام' }
  Start-Sleep -Milliseconds 400
  for ($try = 0; $try -lt 2; $try++) {
    if ($try) { Start-Sleep -Milliseconds 1000 }
    $p = AM-LocateVAT $script:AM_C
    if ($p) { $script:AM_C = @([double]$p[0], [double]$p[1]); return $true }
  }
  AM-Fail 'NO_SCREEN' 'شاشة «مبيعات المفرق» مش ظاهرة — افتحها في أمارسوفت وخليها قدام'
}

# The item dialog «تفاصيل الصنف» is centred on the screen, not on the invoice window: it has its own anchor,
# the centre of the label «VAT Apply On». Offsets below are 1456-screenshot pixels from that point.
$script:AM_D = $null
# The branch's salesman codes (the typer window sets them from the feed; 01..04 = حي الأندلس).
$script:AM_SmanCodes = @('01', '02', '03', '04')
# Pieces without a barcode: the phone sends «18K GEN». Each branch's Amarsoft has its own stock code (owner).
# Key = branch|karat, filled from config gen_codes (the branch file, e.g. branches\05.json: {"18": "18KGENRAL"}).
$script:AM_Branch = ''
$script:AM_GenCodes = @{}
function AM-GenCode([string]$tag) { if ($tag -match '^\s*(\d\d)\s*K\s*GEN') { return [string]$script:AM_GenCodes["$($script:AM_Branch)|$($Matches[1])"] }; return $null }
function AM-IsGen([string]$tag) { return ($tag -match '^\s*\d\d\s*K\s*GEN') }
function AM-SmanListOpen {
  $ws = @(); foreach ($l in (SC-Ocr 0 0 1920 1080 1.5)) { foreach ($w in $l.Words) { if ($w.Text -match '^\d\d$' -and $script:AM_SmanCodes -contains $w.Text) { $ws += $w } } }
  foreach ($a in $ws) {
    $col = @($ws | Where-Object { [Math]::Abs($_.X - $a.X) -le 6 } | Sort-Object Y)
    if ($col.Count -ge [Math]::Min(3, $script:AM_SmanCodes.Count)) {
      $okGap = $true; for ($i = 1; $i -lt $col.Count; $i++) { $d = $col[$i].Y - $col[$i-1].Y; if ($d -lt 10 -or $d -gt 80) { $okGap = $false } }
      if ($okGap) { return $true }
    }
  }
  return $false
}
function AM-FindDialog([int]$tries = 1) {
  for ($t = 0; $t -lt $tries; $t++) {
    if ($t -gt 0) { Start-Sleep -Milliseconds 1000 }
    foreach ($l in (SC-Ocr 0 0 1920 1080 1.5)) { if ($l.Text -match 'VAT\s*Apply') { $w = $l.Words[0]; $last = $l.Words[-1]
      $script:AM_D = @([double](($w.X + $last.X + $last.W) / 2), [double]($w.Y + $w.H / 2)); return $true } }
  }
  $script:AM_D = $null; return $false
}
function AM-DP([double]$dx, [double]$dy) { @([double]($script:AM_D[0] + $dx * $script:AM_K), [double]($script:AM_D[1] + $dy * $script:AM_K)) }
function AM-DClick([double]$dx, [double]$dy, [int]$n = 1) { $p = AM-DP $dx $dy; SC-Click $p[0] $p[1] $n }
function AM-DRead([double]$dx1, [double]$dy1, [double]$dx2, [double]$dy2) { AM-ReadBox (AM-DP $dx1 $dy1) (AM-DP $dx2 $dy2) }

function AM-ScreenHas([string]$pattern) { ((SC-Ocr 0 0 1920 1080 1.5) | Where-Object { $_.Text -match $pattern }).Count -gt 0 }
function AM-AlertText { AM-DRead -95 -6 173 104 }   # AMARSoft Alert box area (over the item dialog)

# The «تجاهل التغييرات» alert is centred on the screen: find its Yes button by OCR, not by the invoice window.
function AM-ClickYes {
  for ($k = 0; $k -lt 4; $k++) {
    foreach ($l in (SC-Ocr 0 0 1920 1080 1.5)) { foreach ($w in $l.Words) { if ($w.Text -eq 'Yes') { SC-Click ($w.X + $w.W / 2) ($w.Y + $w.H / 2); Start-Sleep -Milliseconds 1200; return $true } } }
    Start-Sleep -Milliseconds 500
  }
  return $false
}
# Re-find the anchor between steps. Someone touching the mouse must not stop the typer (the owner's rule: only «وقّف»
# stops it), so: look near the old place first (small region, big zoom: the narrow «VAT %» header is often missed on
# the whole screen), then the whole screen, for ~10 s. If the invoice window moved, follow it: every position is
# relative to the anchor, and the final check reads everything back before saving.
function AM-Steady([string]$step) {
  $old = $script:AM_C; $now = $null
  for ($try = 0; $try -lt 4 -and -not $now; $try++) {
    if ($try) { Start-Sleep -Milliseconds 800; try { SC-Guard } catch {} }
    $now = AM-LocateVAT $old
  }
  if (-not $now) { AM-Fail 'SCREEN_GONE' "شاشة الفاتورة اختفت ($step)" }
  if ([Math]::Abs($now[0] - $old[0]) -gt 6 -or [Math]::Abs($now[1] - $old[1]) -gt 6) {
    AM-Log "invoice window moved at $step ($([int]$old[0]),$([int]$old[1]) -> $([int]$now[0]),$([int]$now[1])): following it"
    $script:AM_C = $now
  }
}
# The accounts list (payments): its code column shows BANK / C / CASH / SELL.
function AM-AccountListOpen {
  # Open list (empty search) shows all of BANK, CASH and SELL; the invoice alone shows at most the 2 chosen ones.
  $t = @((SC-Ocr 0 0 1920 1080 1.5) | ForEach-Object { $_.Words } | ForEach-Object { $_.Text.ToUpper() })
  return (@(@('BANK', 'CASH', 'SELL') | Where-Object { $t -contains $_ }).Count -ge 3)
}
# Share of very dark pixels in a box: a focused, selected Amarsoft field is drawn white-on-BLACK.
function AM-DarkShare([double]$dx1, [double]$dy1, [double]$dx2, [double]$dy2) {
  $a = AM-P $dx1 $dy1; $b = AM-P $dx2 $dy2
  $bmp = SC-Grab ([int]$a[0]) ([int]$a[1]) ([int]($b[0] - $a[0])) ([int]($b[1] - $a[1]))
  $n = 0; $t = 0
  for ($x = 0; $x -lt $bmp.Width; $x += 2) { for ($y = 0; $y -lt $bmp.Height; $y += 2) { $c = $bmp.GetPixel($x, $y); $t++; if (($c.R + $c.G + $c.B) -lt 150) { $n++ } } }
  $bmp.Dispose(); if ($t -eq 0) { return 0 }; return $n / $t
}
# Browse vs editing: in browse mode Amarsoft draws all bottom buttons greyed (no dark text); while an invoice is being
# typed they have dark text. Measured: browse 0 dark pixels on «حفظ», new invoice ~39.
function AM-IsEditing {
  $p = AM-P (-107 - 20) (247 - 6); $q = AM-P (-107 + 20) (247 + 6)
  $b = SC-Grab ([int]$p[0]) ([int]$p[1]) ([int]($q[0] - $p[0])) ([int]($q[1] - $p[1])); $n = 0
  for ($x = 0; $x -lt $b.Width; $x++) { for ($y = 0; $y -lt $b.Height; $y++) { $c = $b.GetPixel($x, $y); if (($c.R * 0.3 + $c.G * 0.59 + $c.B * 0.11) -lt 90) { $n++ } } }
  $b.Dispose(); return ($n -gt 12)
}
# Is an invoice open in «مبيعات المفرق»? 'none' (browse mode), 'empty' (a NEW invoice nobody typed in: employees often
# press إضافة/F5 and leave it) or 'busy' (something typed: someone is working, or the last one waits to be saved).
function AM-OpenInvoice {
  AM-FindAnchor | Out-Null
  if (-not (AM-IsEditing)) { return 'none' }
  $mob0 = (AM-Read 255 -100 390 -84) -replace '\D', ''
  $sman0 = (AM-Read 362 -67 400 -49) -replace '\D', ''
  $grid0 = SC-Num ((AM-Read -230 85 -90 115) -split '\|' | Select-Object -First 1)
  $net0 = SC-Num (AM-Read -200 182 -110 200)
  AM-Log "open invoice: mobile='$mob0' sman='$sman0' grid=$grid0 net=$net0"
  if ($mob0.Length -ge 3 -or $sman0 -or ($grid0 -and $grid0 -ne 0) -or ($net0 -and $net0 -ne 0)) { return 'busy' }
  return 'empty'
}
# After the typer left invoice $no for the employee: has it been saved? Looks only (no keys, no focus change) and
# only while Remote Desktop is already in front. 'saved' (browse mode showing $no), 'open' (still being edited),
# 'gone' (browse mode on another number: cancelled), 'unknown' (RDP not in front / screen not readable).
function AM-SavedState([string]$no) {
  $p = SC-RdpWindow; if (-not $p -or [ATWin]::GetForegroundWindow() -ne $p.MainWindowHandle) { return 'unknown' }
  $p = AM-LocateVAT $script:AM_C
  if (-not $p) { return 'unknown' }
  $script:AM_C = @([double]$p[0], [double]$p[1])
  if (AM-IsEditing) { return 'open' }
  $shown = (AM-Qayd)
  if ($shown -eq $no) { return 'saved' }
  if ($shown) { return 'gone' }
  return 'unknown'
}

# Print the saved invoice on screen, like the shop does (measured 2026-12-10 on Remote Desktop full screen):
#   F8 -> Amarsoft «مبيعات التجزئة» (from/to = the invoice number, customer copy ticked) -> list «عرض/طباعة»: PDF,
#   عرض, طباعة -> «طباعة» -> «إنشاء» -> Windows «Print» (shop printer through Remote Desktop) -> OK.
# Every window is found before it's touched; if one doesn't show up (e.g. «عرض» opened a preview) it stops and
# leaves the screen to the employee. Pictures of each print in AmarsoftTyper\print (last 9).
function AM-PrintPair([string]$no) {
  # Amarsoft's print window: its «من» and «إلى» boxes both show the invoice number on one line. Returns «من».
  $ws = @(foreach ($l in (SC-Ocr 0 0 1920 1080 2.0)) { foreach ($w in $l.Words) { if ($w.Text -eq $no) { $w } } })
  foreach ($a in $ws) { foreach ($b in $ws) { if ($a.X - $b.X -gt 60 -and $a.X - $b.X -lt 250 -and [Math]::Abs($a.Y - $b.Y) -lt 4) { return $a } } }
  return $null
}
function AM-WinPrintDialog {
  # Windows «Print» window, found by its «Number of copies» line. Returns where its OK button is
  # (OCR is English-only and doesn't read OK/Cancel; «Properties» is sometimes missed, «Number» isn't).
  foreach ($l in (SC-Ocr 0 0 1920 1080 2.0)) {
    if ($l.Text -notmatch 'Number of copies') { continue }
    $w = @($l.Words | Where-Object { $_.Text -eq 'Number' })[0]; if (-not $w) { $w = $l.Words[0] }
    return [pscustomobject]@{ X = $w.X + $w.W / 2 + 34; Y = $w.Y + $w.H / 2 + 95 }   # OK, seen at (356, 398)
  }
  return $null
}

# config print_shortcut (e.g. 'hey' at حي الأندلس: A5, colour): in the Windows «Print» window press «Properties» and pick
# that «Printing Shortcuts» entry (A5, black) before OK. The printer's «Properties» window (HP: hpPE.exe, WPF) opens on
# THIS PC, not inside Remote Desktop, so it is driven by UI Automation (names of its controls), not by OCR.
$script:AM_PrintShortcut = ''
# config print_color (النوفليين): Amarsoft starts every print in black and white; pick «اللون» in Properties each time.
$script:AM_PrintColor = $false
$script:SC_OcrAr = $null
function AM-OcrAr([int]$x, [int]$y, [int]$w, [int]$h, [double]$sc = 1.5) {
  if (-not $script:SC_OcrAr) {
    $null = [Windows.Globalization.Language, Windows.Globalization, ContentType = WindowsRuntime]
    $script:SC_OcrAr = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage([Windows.Globalization.Language]::new('ar-SA'))
  }
  if (-not $script:SC_OcrAr) { return @() }
  $keep = $script:SC_Ocr; $script:SC_Ocr = $script:SC_OcrAr
  try { return @(SC-Ocr $x $y $w $h $sc) } finally { $script:SC_Ocr = $keep }
}
# The printer Properties window: the word «اللون» on the same line as «أسود وأبيض» (the colour radio's label; the
# group title «اللون» is higher up). Returns that word, or $null when the window isn't there.
function AM-ColorWord {
  $ws = @(foreach ($l in (AM-OcrAr 0 0 1920 1080 1.5)) { foreach ($w in $l.Words) { $w } })
  $bw = @($ws | Where-Object { $_.Text -match 'سود' })
  foreach ($b in $bw) { foreach ($w in $ws) { if ($w.Text -match 'لون' -and [Math]::Abs(($w.Y + $w.H / 2) - ($b.Y + $b.H / 2)) -lt 12) { return $w } } }
  return $null
}
# selected radio = a blue circle just right of its label (RTL)
function AM-BlueNear($w) {
  $x = [int]($w.X + $w.W); $y = [int]($w.Y - 8); $b = SC-Grab $x $y 45 ([int]($w.H + 16)); $n = 0
  for ($i = 0; $i -lt $b.Width; $i++) { for ($j = 0; $j -lt $b.Height; $j++) { $c = $b.GetPixel($i, $j); if ($c.B -gt 150 -and $c.B -gt $c.R + 60) { $n++ } } }
  $b.Dispose(); return $n
}
if (-not ('ATDlg' -as [type])) {
Add-Type -TypeDefinition @"
using System; using System.Runtime.InteropServices; using System.Text;
public static class ATDlg {
  delegate bool P(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(P cb, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr p, P cb, IntPtr l);
  [DllImport("user32.dll")] static extern int GetDlgCtrlID(IntPtr h);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  public static IntPtr Find(IntPtr top, int id) { IntPtr r = IntPtr.Zero; EnumChildWindows(top, (h, l) => { if (GetDlgCtrlID(h) == id) { r = h; return false; } return true; }, IntPtr.Zero); return r; }
  // Remote Desktop's printer settings dialog: a visible #32770 window of mstsc with the colour radios 1262/1264
  public static IntPtr FindPrefs() { IntPtr r = IntPtr.Zero; EnumWindows((h, l) => {
      if (!IsWindowVisible(h)) return true; var c = new StringBuilder(64); GetClassName(h, c, 64); if (c.ToString() != "#32770") return true;
      uint pid; GetWindowThreadProcessId(h, out pid); string pn = ""; try { pn = System.Diagnostics.Process.GetProcessById((int)pid).ProcessName; } catch {}
      if (pn == "mstsc" && Find(h, 1264) != IntPtr.Zero && Find(h, 1262) != IntPtr.Zero) { r = h; return false; } return true; }, IntPtr.Zero); return r; }
  public static int Checked(IntPtr h) { return (int)SendMessage(h, 0x00F0, IntPtr.Zero, IntPtr.Zero); }
  public static void Click(IntPtr h) { SendMessage(h, 0x00F5, IntPtr.Zero, IntPtr.Zero); }
  public static void PostClick(IntPtr h) { PostMessage(h, 0x00F5, IntPtr.Zero, IntPtr.Zero); }
}
"@
}
function AM-PrintColorRemote {
  $h = [IntPtr]::Zero
  for ($k = 0; $k -lt 20 -and $h -eq [IntPtr]::Zero; $k++) { Start-Sleep -Milliseconds 500; $h = [ATDlg]::FindPrefs() }
  if ($h -eq [IntPtr]::Zero) { AM-Fail 'PRINT_COLOR' 'ضغطت «Properties» وما طلعتش إعدادات الطابعة — اختار «اللون» بيدك، موافق، وبعدين OK' }
  $col = [ATDlg]::Find($h, 1264)
  if ([ATDlg]::Checked($col) -ne 1) { [ATDlg]::Click($col); Start-Sleep -Milliseconds 400 }
  if ([ATDlg]::Checked($col) -ne 1) { AM-Fail 'PRINT_COLOR' 'ما قدرتش نختار «اللون» في إعدادات الطابعة — اختاره بيدك، موافق، وبعدين OK' }
  AM-Log 'print: «اللون» picked in the printer settings'
  [ATDlg]::PostClick([ATDlg]::Find($h, 1))   # موافق
  for ($k = 0; $k -lt 20; $k++) { Start-Sleep -Milliseconds 300; if (-not [ATDlg]::IsWindowVisible($h)) { return } }
  AM-Fail 'PRINT_PROPERTIES_OPEN' 'نافذة إعدادات الطابعة مازالت مفتوحة — اضغط موافق وبعدين OK بيدك'
}
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
if (-not ('ATPrefWin' -as [type])) {
Add-Type -TypeDefinition @'
using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Text;
public static class ATPrefWin {
  delegate bool P(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(P cb, IntPtr l);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  // visible top-level windows that may be a printer's settings window (HP hpPE.exe, any WPF window, «Properties»)
  public static IntPtr[] Find() {
    var r = new List<IntPtr>();
    EnumWindows((h, l) => {
      if (!IsWindowVisible(h)) return true;
      var t = new StringBuilder(300); GetWindowText(h, t, 300); var c = new StringBuilder(200); GetClassName(h, c, 200);
      uint pid; GetWindowThreadProcessId(h, out pid); string pn = "";
      try { pn = System.Diagnostics.Process.GetProcessById((int)pid).ProcessName; } catch {}
      if (pn.StartsWith("hp", StringComparison.OrdinalIgnoreCase) || c.ToString().StartsWith("HwndWrapper") ||
          t.ToString().Contains("Properties") || t.ToString().Contains("Preferences")) r.Add(h);
      return true; }, IntPtr.Zero);
    return r.ToArray();
  }
}
'@
}
function AM-PrefWindow {
  $ae = [Windows.Automation.AutomationElement]
  $c = New-Object Windows.Automation.PropertyCondition($ae::AutomationIdProperty, 'listPrintingShortcuts')
  foreach ($h in [ATPrefWin]::Find()) {
    try { $e = $ae::FromHandle($h); $list = $e.FindFirst('Descendants', $c) } catch { continue }
    if ($list) { return [pscustomobject]@{ Win = $e; List = $list; Hwnd = $h } }
  }
  return $null
}
function AM-PrinterShortcut([string]$name) {
  $ae = [Windows.Automation.AutomationElement]
  $byId = { param($v) New-Object Windows.Automation.PropertyCondition($ae::AutomationIdProperty, $v) }
  $p = $null
  for ($k = 0; $k -lt 20 -and -not $p; $k++) { Start-Sleep -Milliseconds 500; $p = AM-PrefWindow }
  if (-not $p) { AM-Fail 'PRINT_PROPERTIES' 'ضغطت «Properties» وما طلعتش نافذة إعدادات الطابعة — كمّلها بيدك' }
  $tab = $p.Win.FindFirst('Descendants', (& $byId 'ShortCutsTab'))
  if ($tab) { try { $tab.GetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern).Select(); Start-Sleep -Milliseconds 400 } catch {} }
  $item = $null
  $isItem = New-Object Windows.Automation.PropertyCondition($ae::ControlTypeProperty, [Windows.Automation.ControlType]::ListItem)
  $isName = New-Object Windows.Automation.PropertyCondition($ae::NameProperty, $name)
  foreach ($li in $p.List.FindAll('Children', $isItem)) { if ($li.FindFirst('Descendants', $isName)) { $item = $li; break } }
  if (-not $item) { AM-Fail 'PRINT_SHORTCUT' "ما لقيتش «$name» في اختصارات الطابعة — اختاره بيدك واضغط OK" }
  $item.GetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern).Select()
  # the driver «validates» the new settings for a moment: wait until the entry is selected and OK is enabled
  $ok = $p.Win.FindFirst('Descendants', (& $byId 'OkButton'))
  if (-not $ok) { AM-Fail 'PRINT_PROPERTIES' 'ما لقيتش زر OK في إعدادات الطابعة — كمّلها بيدك' }
  for ($k = 0; $k -lt 30; $k++) {
    Start-Sleep -Milliseconds 300
    if ($item.GetCurrentPropertyValue([Windows.Automation.SelectionItemPattern]::IsSelectedProperty) -and $ok.Current.IsEnabled) { break }
  }
  $paper = $p.Win.FindFirst('Descendants', (& $byId 'txtSCPaperDim'))
  AM-Log "print: shortcut «$name» chosen (paper $(if ($paper) { $paper.Current.Name }))"
  $ok.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke()
  for ($k = 0; $k -lt 30; $k++) { Start-Sleep -Milliseconds 300; if (-not [ATPrefWin]::IsWindowVisible($p.Hwnd)) { return } }
  AM-Fail 'PRINT_PROPERTIES_OPEN' 'نافذة إعدادات الطابعة مازالت مفتوحة — كمّلها بيدك'
}

function AM-PrintSaved([string]$no) {
  $dir = Join-Path $env:LOCALAPPDATA 'AmarsoftTyper\print'; New-Item -ItemType Directory -Force $dir | Out-Null
  $shot = { param($tag) $b = SC-Grab 0 0 1920 1080; $b.Save((Join-Path $dir ("{0:yyyyMMdd-HHmmss}-{1}-{2}.png" -f (Get-Date), $no, $tag))); $b.Dispose() }
  if ((AM-PrintPair $no) -or (AM-WinPrintDialog)) { AM-Log "print ${no}: a print window is already open, not touched"; return 'already' }
  SC-Keys '{F8}' 1500
  $from = $null
  for ($k = 0; $k -lt 6 -and -not $from; $k++) { $from = AM-PrintPair $no; if (-not $from) { Start-Sleep -Milliseconds 700 } }
  if (-not $from) { & $shot 'no-window'; AM-Fail 'PRINT_WINDOW' "ضغطت F8 وما لقيتش نافذة طباعة الفاتورة $no — اطبعها بيدك" }
  $fx = $from.X + $from.W / 2; $fy = $from.Y + $from.H / 2
  Start-Sleep -Milliseconds 500
  SC-Click ($fx - 39) ($fy + 206); Start-Sleep -Milliseconds 800    # list «عرض/طباعة»
  SC-Click ($fx + 30) ($fy + 263); Start-Sleep -Milliseconds 800    # «طباعة» (3rd)
  SC-Click ($fx - 297) ($fy + 209)                                  # «إنشاء»
  AM-Log "print ${no}: F8, «طباعة», «إنشاء»"
  # the printer window can take 10 s and more (Remote Desktop Easy Print); one look ≈ 0.7 s
  $okAt = $null
  for ($k = 0; $k -lt 16 -and -not $okAt; $k++) { Start-Sleep -Milliseconds 800; $okAt = AM-WinPrintDialog }
  if (-not $okAt) { & $shot 'no-printer'; AM-Fail 'PRINT_DIALOG' "الفاتورة ${no}: ما طلعتش نافذة الطابعة (يمكن فتحت «عرض») — كمّلها بيدك" }
  if ($script:AM_PrintShortcut) {
    SC-Click ($okAt.X + 57) ($okAt.Y - 238)   # «Properties», right of the printer name
    AM-PrinterShortcut $script:AM_PrintShortcut
    # Over Remote Desktop the Print window can take several seconds to come back after «Properties» closes
    # (Qadisiyah 2026-12-14, invoice 1048): keep looking for about 10 s, not just once.
    $okAt = $null
    for ($k = 0; $k -lt 12 -and -not $okAt; $k++) { Start-Sleep -Milliseconds 800; $okAt = AM-WinPrintDialog }
    if (-not $okAt) { & $shot 'no-printer-2'; AM-Fail 'PRINT_DIALOG' "الفاتورة ${no}: بعد «Properties» ما لقيتش نافذة الطابعة — كمّلها بيدك" }
  }
  if ($script:AM_PrintColor) {
    SC-Click ($okAt.X + 57) ($okAt.Y - 238)   # «Properties», right of the printer name
    AM-PrintColorRemote
    $okAt = $null
    for ($k = 0; $k -lt 12 -and -not $okAt; $k++) { Start-Sleep -Milliseconds 800; $okAt = AM-WinPrintDialog }
    if (-not $okAt) { & $shot 'no-printer-3'; AM-Fail 'PRINT_DIALOG' "الفاتورة ${no}: بعد «اللون» ما لقيتش نافذة الطابعة — كمّلها بيدك" }
  }
  SC-Click $okAt.X $okAt.Y   # OK
  Start-Sleep -Milliseconds 2500
  & $shot 'after'
  Get-ChildItem $dir -Filter *.png | Sort-Object LastWriteTime -Descending | Select-Object -Skip 9 | Remove-Item -Force
  $left = AM-PrintPair $no
  if ($left -and -not (AM-WinPrintDialog)) {
    # النوفليين: Amarsoft's own print window stays open after printing: close it with its «إلغاء»
    SC-Click ($left.X + $left.W / 2 - 216) ($left.Y + $left.H / 2 + 209); Start-Sleep -Milliseconds 1200
    AM-Log "print ${no}: Amarsoft's print window was still open, closed it («إلغاء»)"
  }
  # the print windows take a moment to go (النوفليين 2026-12-15: checked after 1.2 s, still closing = false alarm): wait up to 6 s
  for ($k = 0; $k -lt 12 -and ((AM-WinPrintDialog) -or (AM-PrintPair $no)); $k++) { Start-Sleep -Milliseconds 500 }
  if ((AM-WinPrintDialog) -or (AM-PrintPair $no)) { AM-Fail 'PRINT_LEFT_OPEN' "الفاتورة ${no}: نافذة الطباعة مازالت مفتوحة — كمّلها بيدك" }
  AM-Log "print ${no}: OK pressed, print windows closed"
  return 'printed'
}

# --- the invoice --------------------------------------------------------------------------------
# «وقّف» while typing: the typer window sets $script:AM_PauseAsked. The sale stops only at the safe points below
# (AM-Checkpoint), and $script:AM_At keeps the last point reached, so «كمّل» goes on from there on the same invoice,
# after a pause and after a stop (AMFAIL) alike:
#   customer    = the new invoice is open, nothing typed in it yet       -> resume: drop it and start over
#   line N      = «تفاصيل الصنف» open on an empty line, pieces 1..N-1 in -> resume: type piece N on (never twice)
#   after_items = pieces in and checked                                  -> resume: from the discount again (the
#                 discount and every payment row are typed over, never added), the full check, then save
$script:AM_At = $null; $script:AM_Qayd = $null; $script:AM_PauseAsked = $false
function AM-Checkpoint([string]$step, [int]$line = 0) {
  $script:AM_At = [pscustomobject]@{ step = $step; line = $line; qayd = $script:AM_Qayd }
  [Windows.Forms.Application]::DoEvents()
  if ($script:AM_PauseAsked) { AM-Log "paused at $step $line (invoice $($script:AM_Qayd))"; throw "AMPAUSE|$step|$line" }
}

# $sale: feed object. $mode: 'dry' (type everything, then discard), 'type' (left open for the employee) or 'save'.
# $resume: where an earlier try of this sale stopped (@{step; line; qayd}), or $null to start from nothing.
function AM-TypeSale($sale, [string]$mode = 'dry', $resume = $null) {
  AM-FindAnchor | Out-Null
  AM-Log "start sale $($sale.id) mode=$mode items=$(@($sale.items).Count)$(if ($resume) { " resume=$($resume.step) $($resume.line) invoice $($resume.qayd)" })"
  $script:AM_At = $null; $script:AM_Qayd = $null
  if (-not $sale.sman) { AM-Fail 'NO_SMAN' 'البياع مش معروف — لازم يتختار في التلفون' }
  # Sales from the older phone app have no price per piece: one piece = the whole value; more pieces = can't split.
  $items = @($sale.items)
  if ($items.Count -eq 1 -and $null -eq $items[0].price_ld -and $sale.gross_ld) { $items[0] | Add-Member -NotePropertyName price_ld -NotePropertyValue $sale.gross_ld -Force }
  foreach ($it in @($sale.items)) {
    if (-not $it.tag) { AM-Fail 'UNTAGGED' 'فيه قطعة بلا باركود — الكمبيوتر ما يكتبهاش، لازم الموظف' }
    if ($null -eq $it.price_ld) { AM-Fail 'NO_PRICE' "القطعة $($it.tag) بلا سعر" }
    if ((AM-IsGen $it.tag) -and -not (AM-GenCode $it.tag)) { AM-Fail 'UNTAGGED' "القطعة $($it.tag) بلا باركود ورمزها في أمارسوفت الفرع هذا مش معروف — لازم الموظف" }
    if ((AM-IsGen $it.tag) -and (-not $it.grams -or [decimal]$it.grams -le 0)) { AM-Fail 'NO_GRAMS' "القطعة $($it.tag) بلا وزن" }
  }
  $items = @($sale.items)
  $want = ($items | ForEach-Object { [decimal]$_.price_ld } | Measure-Object -Sum).Sum
  $phone = ($sale.customer_phone -replace '\D', '')

  # Going on from where it stopped: only on that same invoice, still open. Saved meanwhile (by hand) = nothing to
  # type; gone (cancelled — maybe typed again by hand) = NOT typed again by itself; another invoice open = untouched.
  $from = 'start'
  if ($resume -and $resume.qayd) {
    if (AM-SmanListOpen) { AM-Log 'resume: salesman list open, closing it first'; SC-Keys '{ESC}' 1000; AM-FindAnchor | Out-Null }
    $shown = (AM-Qayd); $editing = AM-IsEditing
    AM-Log "resume: screen shows $shown editing=$editing"
    if ($shown -eq [string]$resume.qayd -and -not $editing) {
      if ($resume.step -eq 'saving') {   # it had pressed «حفظ» itself and couldn't see the result: saved = go on (print)
        AM-Log "invoice ${shown}: saved (the typer had pressed حفظ)"
        return [pscustomobject]@{ state = 'saved'; invoice_no = $shown; gold = (SC-Num (AM-Read -15 -86 78 -64)) }
      }
      AM-Log "invoice $shown was saved by hand"; return [pscustomobject]@{ state = 'by_hand'; invoice_no = $shown }
    }
    if ($shown -eq [string]$resume.qayd) {
      if ($resume.step -eq 'saving') { $from = 'after_items' }   # «حفظ» didn't take: check everything again, then save
      elseif ($resume.step -in 'line', 'after_items') { $from = [string]$resume.step }
      else { AM-Log "invoice ${shown}: nothing typed yet, dropping it to start over"; AM-Discard; AM-FindAnchor | Out-Null }
    } elseif ($editing) { AM-Fail 'BUSY' "الفاتورة المفتوحة في أمارسوفت ($shown) مش اللي وقفت فيها ($($resume.qayd)) — ما لمستهاش" }
    else { AM-Log "invoice $($resume.qayd) is not open any more (cancelled?): not typing it again by itself"; return [pscustomobject]@{ state = 'gone'; invoice_no = [string]$resume.qayd } }
  }

  if ($from -eq 'start') {
  # 1. new invoice (browse mode -> F5). Focus the invoice window first. Must be a NEW number (last + 1).
  $open = AM-OpenInvoice
  if ($open -eq 'busy') { AM-Fail 'BUSY' 'فيه فاتورة مفتوحة في أمارسوفت وفيها كتابة (حد يخدم عليها) — ما لمستهاش' }
  if ($open -eq 'empty') {
    AM-Click -181 248; Start-Sleep -Milliseconds 1000   # إلغاء
    if (AM-ClickYes) { AM-Log 'empty open invoice: «تجاهل التغييرات» -> Yes' }
    Start-Sleep -Milliseconds 600; AM-FindAnchor | Out-Null
    if (AM-IsEditing) { AM-Fail 'BUSY' 'فيه فاتورة فاضية مفتوحة وما قدرتش نلغيها — اضغط «إلغاء» في أمارسوفت وعاود' }
    AM-Log 'empty open invoice cancelled'
  }
  $before = SC-Num (AM-Qayd)
  AM-Click -150 -40; SC-Keys '{F5}' 1500
  $qayd = (AM-Qayd)
  AM-Log "new invoice: before=$before now=$qayd"
  # New = editing AND a number above the one shown before (the screen may show an older invoice, not the last one:
  # 1287 shown, new = 1302). Same number = still browsing / editing an old invoice.
  if (-not $qayd -or -not (AM-IsEditing) -or ($before -and [decimal]$qayd -le $before)) { AM-Fail 'NO_NEW_INVOICE' "ما انفتحتش فاتورة جديدة (الرقم '$qayd')" }
  $gold = SC-Num (AM-Read -15 -86 78 -64)
  $script:AM_Qayd = $qayd
  AM-Checkpoint 'customer'

  # 2. by keyboard only (clicking customer fields after the lines are in does not move the focus reliably):
  #    رقم القيد -Tab-> date -Tab-> mobile. Type the phone, Tab: a known phone fills the customer; an unknown one opens
  #    «ضيف» (new customer) where the name goes. Then Tab until the SALESMAN list opens (its names are on screen),
  #    type the code, Enter, Enter.
  $dateBefore = AM-Read 478 -66 540 -50
  SC-Keys '{TAB}' 400; SC-Keys '{TAB}' 500
  if ($phone) {
    SC-TypeDigits $phone; Start-Sleep -Milliseconds 400
    # (the text cursor right after the last digit can read as another digit: compare all but the last one here;
    #  the final check, with the cursor gone, compares the whole number)
    if (-not (((AM-Read 255 -100 390 -84) -replace '\D', '') -like "*$($phone.Substring($phone.Length - 7, 6))*")) { AM-Fail 'PHONE' 'رقم الزبون ما انكتبش في خانة الموبايل' }
    if ((AM-Read 478 -66 540 -50) -ne $dateBefore) { AM-Fail 'DATE_CHANGED' 'تاريخ الفاتورة تبدّل وأنا نكتب — وقفت' }
    SC-Keys '{TAB}' 2000
    # «ضيف» dialog: the phone shows again somewhere else on screen (inside the dialog)
    $mob = AM-P 321 -92; $guest = $null
    foreach ($l in (SC-Ocr 0 0 1920 1080 1.5)) { foreach ($w in $l.Words) {
      if ((($w.Text -replace '\D', '') -like "*$($phone.Substring($phone.Length - 7))*") -and ([Math]::Abs($w.Y - $mob[1]) -gt 30)) { $guest = $w } } }
    if ($guest) {
      AM-Log 'guest dialog (new customer)'
      $gx = $guest.X + $guest.W / 2; $gy = $guest.Y + $guest.H / 2; $K = $script:AM_K
      $nm = if ($sale.customer_name) { $sale.customer_name } else { 'زبون' }
      # Paste the name with Ctrl held down slowly, then check the box: over Remote Desktop the Ctrl of Ctrl+V can get lost
      # and a plain «v» is typed (النوفليين 2026-12-15: the customer was named «V»). Enough text width and no lone v/V =
      # ok; otherwise clear and paste again; still wrong = stop here, before Enter (the card is open, no customer yet).
      $nmOk = $false; $need = [Math]::Max(12, 3 * ($nm -replace '\s', '').Length)
      for ($t = 0; $t -lt 3 -and -not $nmOk; $t++) {
        # click the name box only while it is empty: a click on a filled name box makes Amarsoft jump to رقم الهوية
        if (-not $t) { SC-Click ($gx - 70 * $K) ($gy + 17 * $K); Start-Sleep -Milliseconds 400 }
        else { SC-Keys '{END}' 100; SC-Keys '+{HOME}' 100; SC-Keys '{DEL}' 300 }
        AM-PasteSlow $nm; Start-Sleep -Milliseconds 400
        $ink = AM-NameInk $gx $gy $K
        $lat = ((@(SC-Ocr ([int]($gx - 180 * $K)) ([int]($gy + 10 * $K)) ([int](280 * $K)) ([int](17 * $K)) 3.0) | ForEach-Object { $_.Text }) -join ' ').Trim()
        $nmOk = ($ink -ge $need) -and -not ($lat -match '^[vV]$')
        AM-Log "guest card: name try $($t + 1): text width $ink (need $need)$(if ($lat) { ", OCR '$lat'" }) -> $(if ($nmOk) { 'ok' } else { 'again' })"
      }
      if (-not $nmOk -and $mode -ne 'dry') { AM-Fail 'GUEST_NAME' "اسم الزبون الجديد ($nm) ما انكتبش صح في البطاقة — اكتبه بيدك واضغط Enter" }
      if ($mode -eq 'dry') { SC-Keys '{ESC}' 1200; AM-Log 'guest dialog closed (dry)' }
      else {
        # The owner: Enter on the customer card continues the invoice (the new customer is added). Enter until the
        # card is gone (the phone no longer shows outside the invoice's mobile box); still there after 5 = stop.
        $gone = $false
        for ($k = 0; $k -lt 5 -and -not $gone; $k++) {
          SC-Keys '{ENTER}' 1200
          $still = $false
          foreach ($l in (SC-Ocr 0 0 1920 1080 1.5)) { foreach ($w in $l.Words) {
            if ((($w.Text -replace '\D', '') -like "*$($phone.Substring($phone.Length - 7))*") -and ([Math]::Abs($w.Y - $mob[1]) -gt 30)) { $still = $true } } }
          $gone = -not $still
        }
        if (-not $gone) { AM-Fail 'GUEST' 'بطاقة الزبون الجديد («ضيف») ما تسكّرتش بـ Enter — كمّلها بيدك' }
        AM-Log "guest card: Enter x$k -> closed (new customer)"
        Start-Sleep -Milliseconds 600; AM-FindAnchor | Out-Null
      }
    } else { AM-Log 'known customer' }
  } else { SC-Keys '{TAB}' 500 }
  # Tab on until the salesman list is open: a column of this branch's 2-digit salesman codes (01, 02, ...) one under
  # the other. (The names are bold and OCR can't read them; the codes it reads fine.)
  $open = $false
  for ($k = 0; $k -lt 4 -and -not $open; $k++) {
    $open = AM-SmanListOpen
    if (-not $open) { SC-Keys '{TAB}' 1200 }
  }  if (-not $open) { AM-Fail 'NO_SMAN_LIST' 'قائمة البياعين ما انفتحتش' }
  SC-TypeDigits $sale.sman; SC-Keys '{ENTER}' 700; SC-Keys '{ENTER}' 1000
  $smanTxt = AM-Read 362 -67 400 -49
  if (($smanTxt -replace '\D', '') -ne $sale.sman) { AM-Fail 'SMAN' "ما قدرتش نختار البياع $($sale.sman) (قريت '$smanTxt')" }
  if ((AM-Read 478 -66 540 -50) -ne $dateBefore) { AM-Fail 'DATE_CHANGED' 'تاريخ الفاتورة تبدّل وأنا نكتب — وقفت' }
  AM-Steady 'salesman'
  # 3. from رقم الهوية (focus is there now): 4 x Tab opens «تفاصيل الصنف» for line 1
  SC-Keys '{TAB}' 500; SC-Keys '{TAB}' 500; SC-Keys '{TAB}' 500; SC-Keys '{TAB}' 1500
  AM-Checkpoint 'line' 1
  } else {
    # resuming on the same invoice
    $qayd = [string]$resume.qayd; $script:AM_Qayd = $qayd
    $gold = SC-Num (AM-Read -15 -86 78 -64)
    $dateBefore = AM-Read 478 -66 540 -50
  }

  if ($from -ne 'after_items') {
  $first = if ($from -eq 'line') { [int]$resume.line } else { 1 }
  for ($n = $first; $n -le $items.Count; $n++) {
    $it = $items[$n - 1]
    if (-not (AM-FindDialog 6)) {
      AM-Fail 'NO_ITEM_DIALOG' $(if ($from -eq 'line' -and $n -eq $first) { 'شاشة «تفاصيل الصنف» تسكّرت وأنا موقوف — ألغي الفاتورة في أمارسوفت، وبعدين دبل كليك على البيعة تنكتب من جديد' } else { 'شاشة «تفاصيل الصنف» ما انفتحتش' })
    }
    # Clear the barcode box with End, Shift+Home, Delete: Ctrl+A over Remote Desktop with the Arabic keyboard
    # sometimes typed a letter (Qadisiyah 2026-12-14: 02000023 arrived as A02000023, price 0).
    $gen = AM-GenCode $it.tag
    AM-DClick 293 0; SC-Keys '{END}' 100; SC-Keys '+{HOME}' 100; SC-Keys '{DEL}' 150
    if ($gen) {
      SC-PasteArabic $gen; SC-Keys '{TAB}' 1500
      # Amarsoft opens its code list with the code picked out: Enter takes it. Loaded = النقاء shows (0.75 for 18K).
      $pur = $null
      for ($k = 0; $k -lt 3; $k++) {
        for ($w = 0; $w -lt 8; $w++) { $purT = (AM-DRead 212 28 262 44) -replace '[Oo]', '0'; $pur = if ($purT -match '[1-9]') { $purT.Trim() } else { $null }; if ($pur) { break }; Start-Sleep -Milliseconds 500 }
        if ($pur) { break }
        if ($k -lt 2) { SC-Keys '{ENTER}' 1000 }
      }
      if (-not $pur) { AM-Fail 'GEN_LIST' "رمز $gen ما تحمّلش في «تفاصيل الصنف» (قائمة الرموز)" }
      AM-Log "line ${n}: $gen loaded (purity $pur) after $k Enter"
    } else {
      SC-TypeDigits $it.tag; SC-Keys '{TAB}' 1500
      # النوفليين 2026-12-15: here Amarsoft opens its code list (the code picked out) and the piece loads only on
      # Enter; keys sent before that are lost (the price never reached «Value»). Loaded = purity, weight or total
      # shows a real number. Not loaded after 4 s = the list is open: Enter (at most 2).
      $loaded = $false
      for ($k = 0; $k -lt 3; $k++) {
        for ($w = 0; $w -lt 8; $w++) {
          $chk = (AM-DRead 212 28 262 44) + ' ' + (AM-DRead 262 28 328 44) + ' ' + ((AM-DRead -317 28 -237 44) -split '\|' | Select-Object -First 1)
          if (AM-AnyAmount $chk) { $loaded = $true; break }; Start-Sleep -Milliseconds 500
        }
        if ($loaded) { break }
        if ($k -lt 2) { SC-Keys '{ENTER}' 1000 }
      }
      if (-not $loaded) { AM-Fail 'NOT_LOADED' "القطعة $($it.tag) ما تحمّلتش في «تفاصيل الصنف»" }
      # the right piece? the code box must show this barcode (a list could have picked another code)
      $codeBox = ((AM-DRead 262 -10 335 10) -replace '\D', '').TrimStart('0'); $tagD = ($it.tag -replace '\D', '').TrimStart('0')
      if ($codeBox.Length -ge 6 -and $codeBox -ne $tagD) { AM-Fail 'WRONG_CODE' "أمارسوفت حمّل الرمز $codeBox مش $($it.tag) — شيله وكمّل بيدك" }
      AM-Log "line ${n}: $($it.tag) loaded$(if ($k) { " after $k Enter (code list)" }), code box '$codeBox', read '$chk'"
    }
    # Wait until Amarsoft has loaded the piece (its own line total appears) before going to the price:
    # keys sent while it loads are lost (Qadisiyah 2026-12-14: the 5,000 never reached «Value»).
    for ($k = 0; $k -lt 12; $k++) { if ($null -ne (SC-Num ((AM-DRead -317 28 -237 44) -split '\|' | Select-Object -First 1))) { break }; Start-Sleep -Milliseconds 500 }
    Start-Sleep -Milliseconds 600
    $al = AM-AlertText
    if ($al -match 'Stock|Proceed|Alert') { AM-DClick 131 87; AM-Fail 'NO_STOCK' "القطعة $($it.tag): أمارسوفت يقول مش في المخزون" }
    # focus is on the name: 4 x Tab -> Value
    if ($gen) {
      # no-barcode piece: Amarsoft leaves الوزن at 0. name -> العدد (left 0, as the employees do: invoice 1088)
      # -> الوزن (grams) -> Rate -> Value
      SC-Keys '{TAB}' 300
      # Amarsoft is still loading the piece here (its 0 total shows at once): wait, then click the weight box itself.
      Start-Sleep -Milliseconds 2000
      AM-DClick 294 35; SC-Keys '{END}' 100; SC-Keys '+{HOME}' 100; SC-Keys '{DEL}' 150; SC-TypeDigits (([decimal]$it.grams).ToString('0.###', [Globalization.CultureInfo]::InvariantCulture))
      SC-Keys '{TAB}' 300; SC-Keys '{TAB}' 400
      $wtT = ((AM-DRead 262 28 328 44) -split '\|' | Select-Object -First 1) -replace '[Oo]', '0'; $wt = ($wtT -replace '\D', '').TrimStart('0'); $wtWant = (([decimal]$it.grams).ToString('0.000', [Globalization.CultureInfo]::InvariantCulture) -replace '\D', '').TrimStart('0')
      if (-not $wt -or $wt -ne $wtWant) { AM-Fail 'WEIGHT' "وزن القطعة $($it.tag) في أمارسوفت ($wtT) مش $($it.grams)" }
      AM-Log "line ${n}: no-barcode piece $($it.tag) as $gen, weight $wtT"
    } else { SC-Keys '{TAB}' 300; SC-Keys '{TAB}' 300; SC-Keys '{TAB}' 300; SC-Keys '{TAB}' 400 }
    SC-TypeDigits ('{0:0.###}' -f [decimal]$it.price_ld); SC-Keys '{ENTER}' 1200
    $tip = if (AM-ScreenHas 'Rate should') { 'Rate should be more than ...' } else { '' }
    if ($tip -match 'Rate should') { AM-Fail 'FLOOR' "سعر القطعة $($it.tag) تحت الحد الأدنى في أمارسوفت ($tip)" }
    $tot = $null; for ($k = 0; $k -lt 6; $k++) { Start-Sleep -Milliseconds 500; $tot = AM-NumAs ((AM-DRead -317 28 -237 44) -split '\|' | Select-Object -First 1) ([decimal]$it.price_ld); if ($null -ne $tot -and [Math]::Abs($tot - [decimal]$it.price_ld) -lt 1) { break } }
    if ($null -eq $tot -or [Math]::Abs($tot - [decimal]$it.price_ld) -ge 1) { AM-Fail 'LINE_TOTAL' "مبلغ القطعة $($it.tag) في أمارسوفت ($tot) مش $($it.price_ld)" }
    AM-Log "line $n ok tag=$($it.tag) price=$($it.price_ld)"
    $codeBefore = (AM-DRead 245 -9 345 9) -replace '\D', ''
    AM-DClick 226 112; Start-Sleep -Milliseconds 1300     # استمرار -> next empty line
    AM-Log "line ${n}: barcode box before «استمرار» '$codeBefore', after '$((AM-DRead 245 -9 345 9) -replace '\D', '')'"
    # piece n must really be kept: on the new line the barcode box is empty again. Still showing it = «استمرار»
    # didn't take: press it once more, then stop (never go on as if it were in).
    for ($k = 0; $k -lt 3; $k++) {
      $codeNow = (AM-DRead 245 -9 345 9) -replace '\D', ''
      $keep = if ($gen) { $gen -replace '\D', '' } else { $it.tag.Substring(2) }; if ($codeNow -notlike "*$keep*") { break }
      if ($k -lt 2) { AM-Log "line $n still shows $($it.tag) after «استمرار»: pressing it again"; AM-DClick 226 112; Start-Sleep -Milliseconds 1300 }
    }
    if ($k -ge 3) { AM-Fail 'LINE_NOT_KEPT' "القطعة $($it.tag) ما دخلتش في الفاتورة («استمرار» ما خدمش)" }
    AM-Checkpoint 'line' ($n + 1)                         # piece n is in: going on never types it again
  }
  if ($script:AM_StopAfterItems) { return [pscustomobject]@{ state = 'stopped' } }
  # إلغاء on the empty new line -> back to the invoice. Check the dialog really closed (retry; never type on blind).
  $closed = $false
  for ($k = 0; $k -lt 4 -and -not $closed; $k++) {
    Start-Sleep -Milliseconds 1500
    if (-not (AM-FindDialog)) { $closed = $true; break }
    # Esc = the dialog's إلغاء: drops only the current (empty) line; lines already kept with «استمرار» stay.
    # (Keyboard, because a floating window can sit over that button.)
    SC-Keys '{ESC}' 1500
    $closed = -not (AM-FindDialog)
    if (-not $closed) {
      # Leaving the empty code box can open the barcode list (many 8-digit codes on screen): Esc closes it without picking.
      $codes = @((SC-Ocr 0 0 1920 1080 1.5) | Where-Object { $_.Text -match '^\s*0\d{7}\s*$' }).Count
      AM-Log "cancel did not close the item dialog (barcode list rows seen: $codes)"
      if ($codes -ge 3) { SC-Keys '{ESC}' 1200 }
    }
  }
  if (-not $closed) { AM-Fail 'ITEM_DIALOG_OPEN' 'شاشة «تفاصيل الصنف» ما تسكّرتش بعد القطع' }
  $grid = AM-NumAs ((AM-Read -230 85 -90 115) -split '\|' | Select-Object -First 1) $want
  AM-Log "grid total=$grid expected=$want"
  if ($null -eq $grid -or [Math]::Abs($grid - $want) -ge 1) { AM-Fail 'GRID_TOTAL' "مجموع القطع في أمارسوفت ($grid) مش $want" }

  AM-Steady 'items'
  } else {
    # resuming after the pieces: they must still be there, same total
    $grid = AM-NumAs ((AM-Read -230 85 -90 115) -split '\|' | Select-Object -First 1) $want
    AM-Log "resume after items: grid total=$grid expected=$want"
    if ($null -eq $grid -or [Math]::Abs($grid - $want) -ge 1) { AM-Fail 'GRID_TOTAL' "مجموع القطع في أمارسوفت ($grid) مش $want — تبدّل وأنا موقوف" }
  }
  AM-Checkpoint 'after_items'

  # 5. discount (check it shows)
  $disc = if ($sale.discount_ld) { [decimal]$sale.discount_ld } else { 0 }
  for ($k = 0; $k -lt 3; $k++) {
    AM-Click -149 153; Start-Sleep -Milliseconds 400; AM-Click -149 153 3
    SC-TypeDigits ('{0:0.###}' -f $disc); SC-Keys '{TAB}' 1200
    $d = AM-NumAs (AM-Read -200 145 -110 162) $disc
    if ($null -ne $d -and [Math]::Abs($d - $disc) -lt 1) { break }
    AM-Log "discount not shown yet ($d)"
  }

  AM-Steady 'discount'
  if ($script:AM_StopBeforePayments) { return [pscustomobject]@{ state = 'stopped' } }
  # 6. payments (rows 0..4): account from the list, then amount. Each row is read back.
  $pays = @($sale.payments)
  if ($pays.Count -eq 0) { $pays = @([pscustomobject]@{ account = $sale.amarsoft_payment; amount_ld = $sale.net_ld }) }
  # Keyboard path learned on the screen: the Tab order is account 1 -> amount 1 -> account 2 -> amount 2 ...
  # On an account box: Delete + Enter opens the accounts list, type the code, Enter, Enter -> the account is set,
  # Amarsoft puts the remainder in that row's amount and the focus moves to the amount. Type the amount, Tab.
  if ($pays.Count -gt 5) { AM-Fail 'PAYMENTS' 'أكثر من 5 سطور دفع' }
  # No clicks here: after the discount's Tab the focus is on account 1, and after each row's amount Tab it is on
  # the next row's account (seen on screen). Every row picks its account from the list, even if it already shows.
  for ($i = 0; $i -lt $pays.Count; $i++) {
    AM-Checkpoint 'after_items'
    $dy = 118 + 17.5 * $i; $acc = ([string]$pays[$i].account).ToUpper(); $amt = [decimal]$pays[$i].amount_ld
    SC-Keys '{HOME}' 100; SC-Keys '+{END}' 100; SC-Keys '{DELETE}' 300; SC-Keys '{ENTER}' 1500
    if (-not (AM-AccountListOpen)) { AM-Fail 'PAYMENT' "قائمة الحسابات ما انفتحتش في سطر الدفع $($i+1)" }
    # Letters are PASTED: the remote keyboard is Arabic, so typed C/A/S/H arrive as Arabic letters (ؤ...).
    SC-PasteArabic $acc; Start-Sleep -Milliseconds 900; SC-Keys '{ENTER}' 900; SC-Keys '{ENTER}' 1500
    if (AM-AccountListOpen) { AM-Fail 'PAYMENT' "قائمة الحسابات ما تسكّرتش في سطر الدفع $($i+1)" }
    # after the pick the focus is on the amount only when that row was empty (row 1 keeps it on the account):
    # click the amount, select it, type, Tab.
    # After the pick the focus is on the account (row had an amount) or already on the amount (row was empty).
    # A focused field is drawn selected (white on black): look, Tab once if needed, and only type into the amount.
    for ($k = 0; $k -lt 2; $k++) {
      $accDark = AM-DarkShare 508 ($dy - 6) 542 ($dy + 6); $amtDark = AM-DarkShare 440 ($dy - 6) 500 ($dy + 6)
      AM-Log ("payment row {0}: focus look account={1:N2} amount={2:N2}" -f ($i + 1), $accDark, $amtDark)
      if ($amtDark -gt 0.25) { break }
      SC-Keys '{TAB}' 900
    }
    if ((AM-DarkShare 440 ($dy - 6) 500 ($dy + 6)) -le 0.25) { AM-Fail 'PAYMENT' "ما قدرتش نوصل لخانة مبلغ سطر الدفع $($i+1)" }
    SC-TypeDigits ('{0:0.###}' -f $amt); SC-Keys '{TAB}' 1300
    if (AM-AccountListOpen) { AM-Fail 'PAYMENT' "انفتحت قائمة الحسابات وأنا نكتب مبلغ سطر $($i+1)" }
    $cur = ((AM-Read 505 ($dy - 8) 545 ($dy + 8)) -replace '[^A-Za-z]', '').ToUpper()
    $a = AM-NumAs (AM-Read 425 ($dy - 8) 505 ($dy + 8)) $amt
    AM-Log "payment row $($i+1): want $acc $amt, screen '$cur' $a"
    if ($cur -ne $acc -or $null -eq $a -or [Math]::Abs($a - $amt) -ge 1) { AM-Fail 'PAYMENT' "سطر الدفع $($i+1) ما انضبطش (المطلوب $acc $amt، على الشاشة '$cur' $a)" }
    if (AM-ScreenHas 'Alert') { AM-Fail 'ALERT' 'طلع تنبيه من أمارسوفت وأنا نكتب الدفع' }
  }
  AM-Steady 'payments'
  AM-Checkpoint 'after_items'   # last moment «وقّف» can stop it before the check and the save
  # 7. read EVERYTHING back before any save; one difference = stop.
  Start-Sleep -Milliseconds 800
  $problems = @()
  if ((AM-Read 478 -66 540 -50) -ne $dateBefore) { $problems += 'تاريخ الفاتورة تبدّل' }
  if (((AM-Qayd)) -ne $qayd) { $problems += 'رقم الفاتورة تبدّل' }
  if (((AM-Read 362 -67 400 -49) -replace '\D', '') -ne $sale.sman) { $problems += 'البياع مش مضبوط' }
  if ($phone -and -not (((AM-Read 255 -100 390 -84) -replace '\D', '') -like "*$($phone.Substring($phone.Length - 7))*")) { $problems += 'رقم الزبون مش مضبوط' }
  $grid = AM-NumAs ((AM-Read -230 85 -90 115) -split '\|' | Select-Object -First 1) $want
  if ($null -eq $grid -or [Math]::Abs($grid - $want) -ge 1) { $problems += "مجموع القطع $grid مش $want" }
  $d = AM-NumAs (AM-Read -200 145 -110 162) $disc; if ($null -eq $d -or [Math]::Abs($d - $disc) -ge 1) { $problems += "الخصم $d مش $disc" }
  $net = AM-NumAs (AM-Read -200 182 -110 200) ([decimal]$sale.net_ld)
  if ($null -eq $net -or [Math]::Abs($net - [decimal]$sale.net_ld) -ge 1) { $problems += "الصافي $net مش $($sale.net_ld)" }
  for ($i = 0; $i -lt 5; $i++) {
    $dy = 118 + 17.5 * $i
    $cur = (AM-Read 505 ($dy - 8) 545 ($dy + 8)) -replace '[^A-Za-z]', ''; $a = AM-NumAs (AM-Read 425 ($dy - 8) 505 ($dy + 8)) $(if ($i -lt $pays.Count) { [decimal]$pays[$i].amount_ld } else { 0 })
    if ($i -lt $pays.Count) {
      if ($cur.ToUpper() -ne ([string]$pays[$i].account).ToUpper() -or $null -eq $a -or [Math]::Abs($a - [decimal]$pays[$i].amount_ld) -ge 1) { $problems += "سطر الدفع $($i+1): '$cur' $a" }
    } elseif ($a -and $a -ge 1) { $problems += "سطر دفع زايد $($i+1): '$cur' $a" }
  }
  $baqi = AM-NumAs (AM-Read 425 198 505 215) 0
  if ($null -eq $baqi -or [Math]::Abs($baqi) -ge 1) { $problems += "الباقي $baqi مش صفر" }
  if (AM-ScreenHas 'Alert|Rate should|No Stock') { $problems += 'فيه تنبيه مفتوح' }
  AM-Log ("final check: " + $(if ($problems.Count) { $problems -join ' ; ' } else { 'all ok' }))
  if ($problems.Count) { AM-Fail 'CHECK' ($problems -join ' ؛ ') }
  if ($mode -eq 'type') {
    AM-Log 'typed and checked: left open for the employee to save'
    return [pscustomobject]@{ state = 'typed'; invoice_no = $qayd; gold = $gold }
  }
  if ($mode -ne 'save') {
    AM-Click -181 248; Start-Sleep -Milliseconds 900   # إلغاء
    if (-not (AM-ClickYes)) { AM-Fail 'NO_YES' 'ما لقيتش زر Yes في «تجاهل التغييرات»' }
    AM-Log 'dry run: discarded'
    return [pscustomobject]@{ state = 'dry'; invoice_no = $null; gold = $gold }
  }
  # SAVE. Then wait for Amarsoft to go back to browse mode with this invoice number. Anything else on screen
  # (an alert, a print window, a question) = stop and leave it to the employee: never answer it blind.
  AM-Log "SAVING invoice $qayd"
  $script:AM_At = [pscustomobject]@{ step = 'saving'; line = 0; qayd = $qayd }   # a stop from here: «كمّل» first looks whether it saved
  AM-Click -121 248
  $done = $false
  for ($k = 0; $k -lt 15 -and -not $done; $k++) {
    Start-Sleep -Milliseconds 1000
    $txt = ((SC-Ocr 0 0 1920 1080 1.5) | ForEach-Object { $_.Text }) -join ' | '
    if ($txt -match 'Alert|Error|Number of copies|\bYes\b|\bOK\b') {   # (not «Print»: the printer's toast says it)
      AM-Log "after save, something is on screen: $txt"
      AM-Fail 'AFTER_SAVE' 'ضغطت حفظ وطلعت نافذة (تنبيه ولا طباعة) — الموظف يشوفها ويكمّل، وأنا ما جاوبتش عليها'
    }
    try { [void](AM-FindAnchor) } catch { continue }
    if (-not (AM-IsEditing)) { $done = $true }
  }
  if (-not $done) { AM-Fail 'SAVE_UNSURE' "ضغطت حفظ وما قدرتش نشوف إذا الفاتورة $qayd انحفظت (الشاشة مش قدامي) — رجّع أمارسوفت قدام واضغط «كمّل» يتأكد ويكمّل" }
  $shown = (AM-Qayd)
  AM-Log "SAVED: browse mode again, record shows $shown (typed as $qayd)"
  return [pscustomobject]@{ state = 'saved'; invoice_no = $qayd; gold = $gold }
}

# Close whatever we left half-done: item dialog / invoice -> discard. Used after a failure in dry mode.
function AM-Discard {
  try {
    [void](SC-FocusRdp)
    for ($k = 0; $k -lt 3 -and (AM-FindDialog); $k++) { Start-Sleep -Milliseconds 500; SC-Keys '{ESC}' 1500 }
    AM-FindAnchor | Out-Null
    AM-Click -181 248; Start-Sleep -Milliseconds 1000
    if (-not (AM-ClickYes)) {
      # a list (salesmen / customers / barcodes) was still open over the invoice: Esc closes it, then try again
      SC-Keys '{ESC}' 1200; AM-Click -181 248; Start-Sleep -Milliseconds 1000
      if (-not (AM-ClickYes)) { AM-Log 'discard: no «تجاهل التغييرات» alert — check the screen' }
    }
  } catch { AM-Log "discard failed: $($_.Exception.Message)" }
}

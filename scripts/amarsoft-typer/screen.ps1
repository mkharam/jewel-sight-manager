# screen.ps1 - screen helpers for the typer: focus the Remote Desktop window, OCR, mouse, keys, Arabic clipboard.
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Runtime.WindowsRuntime

if (-not ('ATWin' -as [type])) {
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices; using System.Text;
public static class ATWin {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr h);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L; public int T; public int R; public int B; }
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  public static bool CoversScreen(IntPtr h, int w, int hh) { RECT r; if (!GetWindowRect(h, out r)) return false; return r.L <= 0 && r.T <= 0 && r.R >= w && r.B >= hh; }
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint x, uint y, uint d, UIntPtr e);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [StructLayout(LayoutKind.Sequential)] public struct PT { public int X; public int Y; }
  [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(PT p);
  [DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr h, uint flags);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [StructLayout(LayoutKind.Sequential)] struct KI { public ushort vk; public ushort scan; public uint flags; public uint time; public IntPtr extra; }
  [StructLayout(LayoutKind.Explicit, Size = 40)] struct INP { [FieldOffset(0)] public uint type; [FieldOffset(8)] public KI ki; }
  [DllImport("user32.dll", SetLastError = true)] static extern uint SendInput(uint n, INP[] i, int size);
  // Unicode key events: the character arrives as itself whatever keyboard layout (Arabic/English) the remote uses.
  public static uint TypeUnicode(string s) {
    var list = new System.Collections.Generic.List<INP>();
    foreach (char c in s) {
      INP d = new INP(); d.type = 1; d.ki.scan = c; d.ki.flags = 0x0004; list.Add(d);
      INP u = new INP(); u.type = 1; u.ki.scan = c; u.ki.flags = 0x0004 | 0x0002; list.Add(u);
    }
    return SendInput((uint)list.Count, list.ToArray(), Marshal.SizeOf(typeof(INP)));
  }  public static IntPtr RootAt(int x, int y) { PT p; p.X = x; p.Y = y; return GetAncestor(WindowFromPoint(p), 2); }
  [DllImport("user32.dll")] static extern bool OpenClipboard(IntPtr h);
  [DllImport("user32.dll")] static extern bool EmptyClipboard();
  [DllImport("user32.dll")] static extern bool CloseClipboard();
  [DllImport("user32.dll")] static extern IntPtr SetClipboardData(uint f, IntPtr h);
  [DllImport("kernel32.dll")] static extern IntPtr GlobalAlloc(uint f, UIntPtr n);
  [DllImport("kernel32.dll")] static extern IntPtr GlobalLock(IntPtr h);
  [DllImport("kernel32.dll")] static extern bool GlobalUnlock(IntPtr h);
  static IntPtr Mem(byte[] b){ IntPtr h=GlobalAlloc(0x2002,(UIntPtr)(b.Length)); IntPtr p=GlobalLock(h); Marshal.Copy(b,0,p,b.Length); GlobalUnlock(h); return h; }
  // Amarsoft (Visual FoxPro) is ANSI: give it Arabic code page 1256 text, no Unicode format.
  public static bool SetArabicClipboard(string s){
    bool ok=false; for(int i=0;i<20 && !(ok=OpenClipboard(IntPtr.Zero));i++) System.Threading.Thread.Sleep(50);
    if(!ok) return false;
    EmptyClipboard();
    SetClipboardData(16, Mem(BitConverter.GetBytes((int)0x0401)));
    SetClipboardData(1, Mem(Encoding.GetEncoding(1256).GetBytes(s+"\0")));
    return CloseClipboard();
  }
}
'@
}
# Bring a window forward even while someone types in another app (Windows refuses SetForegroundWindow then), and
# ask Remote Desktop to maximize: a maximized mstsc whose remote screen is as big as this screen goes full screen.
if (-not ('ATWin2' -as [type])) {
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class ATWin2 {
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, IntPtr pid);
  [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] static extern bool AttachThreadInput(uint a, uint b, bool attach);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr h);
  public static bool Front(IntPtr h) {
    IntPtr fg = GetForegroundWindow(); if (fg == h) return true;
    uint other = GetWindowThreadProcessId(fg, IntPtr.Zero), me = GetCurrentThreadId();
    bool att = other != 0 && other != me && AttachThreadInput(me, other, true);
    BringWindowToTop(h); SetForegroundWindow(h);
    if (att) AttachThreadInput(me, other, false);
    return GetForegroundWindow() == h;
  }
  public static void Maximize(IntPtr h) { PostMessage(h, 0x0112, (IntPtr)0xF030, IntPtr.Zero); }
}
'@
}
[void][ATWin]::SetProcessDPIAware()
$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.InMemoryRandomAccessStream, Windows.Storage.Streams, ContentType = WindowsRuntime]

$script:SC_Await = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
function SC-Await($op, [Type]$t) { $task = $script:SC_Await.MakeGenericMethod($t).Invoke($null, @($op)); $task.Wait(-1) | Out-Null; $task.Result }
$null = [Windows.Globalization.Language, Windows.Globalization, ContentType = WindowsRuntime]
# English OCR always: the first Windows language can be Arabic (Nawfaliyin 2026-12-15), and Arabic OCR cannot read «VAT %».
$script:SC_Ocr = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage([Windows.Globalization.Language]::new('en-US'))
if (-not $script:SC_Ocr) { $script:SC_Ocr = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages() }

# $script:SC_Mask: the typer's own «وقّف» button on screen while it types — painted black in every picture so the
# reading never sees it (Amarsoft's background there is black too).
$script:SC_Mask = $null
function SC-Grab([int]$x, [int]$y, [int]$w, [int]$h) {
  [Windows.Forms.Application]::DoEvents()   # keeps the typer's windows answering (a «وقّف» click is seen) during long reads
  $bmp = New-Object Drawing.Bitmap $w, $h
  $g = [Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen($x, $y, 0, 0, $bmp.Size)
  $m = $script:SC_Mask
  if ($m) { $g.FillRectangle([Drawing.Brushes]::Black, ($m.X - $x), ($m.Y - $y), $m.Width, $m.Height) }
  $g.Dispose()
  return $bmp
}

# OCR a screen rectangle (scaled up for small text). Returns lines: @{Text; Words=@(@{Text;X;Y;W;H})} in SCREEN coords.
function SC-Ocr([int]$x, [int]$y, [int]$w, [int]$h, [double]$scale = 2.0) {
  $src = SC-Grab $x $y $w $h
  $bw = [int]($w * $scale); $bh = [int]($h * $scale)
  $bmp = New-Object Drawing.Bitmap $bw, $bh
  $g = [Drawing.Graphics]::FromImage($bmp); $g.InterpolationMode = 'HighQualityBicubic'; $g.DrawImage($src, 0, 0, $bw, $bh); $g.Dispose(); $src.Dispose()
  $ms = New-Object IO.MemoryStream; $bmp.Save($ms, [Drawing.Imaging.ImageFormat]::Bmp); $bmp.Dispose()
  $ras = New-Object Windows.Storage.Streams.InMemoryRandomAccessStream
  $out = $ras.GetOutputStreamAt(0); $wr = New-Object Windows.Storage.Streams.DataWriter $out
  $wr.WriteBytes($ms.ToArray()); SC-Await ($wr.StoreAsync()) ([uint32]) | Out-Null; SC-Await ($wr.FlushAsync()) ([bool]) | Out-Null
  $dec = SC-Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($ras)) ([Windows.Graphics.Imaging.BitmapDecoder])
  $sb = SC-Await ($dec.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
  $res = SC-Await ($script:SC_Ocr.RecognizeAsync($sb)) ([Windows.Media.Ocr.OcrResult])
  $lines = @()
  foreach ($l in $res.Lines) {
    $words = @(); foreach ($wd in $l.Words) { $r = $wd.BoundingRect
      $words += [pscustomobject]@{ Text = $wd.Text; X = $x + $r.X / $scale; Y = $y + $r.Y / $scale; W = $r.Width / $scale; H = $r.Height / $scale } }
    $lines += [pscustomobject]@{ Text = $l.Text; Words = $words }
  }
  return $lines
}
function SC-OcrText([int]$x, [int]$y, [int]$w, [int]$h, [double]$scale = 2.5) { ((SC-Ocr $x $y $w $h $scale) | ForEach-Object { $_.Text }) -join ' | ' }

# Numbers like 45,000.000 read by OCR -> [decimal] or $null
function SC-Num([string]$t) {
  # Amarsoft shows 45,000.000 — OCR often garbles the decimals ("45,ooonoo"), so read the whole-dinar part only:
  # the first group like 45,000 / 1,234,567 / 650 / 0.
  $t = ($t -replace '[Oo]', '0' -replace '[lI|]', '1' -replace '\s*,\s*', ',')
  $m = [regex]::Match($t, '-?\d{1,3}(?:,\d{3})+|-?\d+')
  if (-not $m.Success) { return $null }
  $v = $m.Value -replace ',', ''
  return [decimal]$v
}

if (-not ('ATRdp' -as [type])) {
Add-Type -TypeDefinition @'
using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Text;
public static class ATRdp {
  delegate bool P(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(P cb, IntPtr l);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  // the session windows themselves (class TscShellContainerClass) whose title has the server and :3389
  public static IntPtr[] Find(string server) {
    var r = new List<IntPtr>();
    EnumWindows((h, l) => { var c = new StringBuilder(100); GetClassName(h, c, 100); if (c.ToString() != "TscShellContainerClass") return true;
      var t = new StringBuilder(300); GetWindowText(h, t, 300); string s = t.ToString();
      if (s.IndexOf(server, StringComparison.OrdinalIgnoreCase) >= 0 && System.Text.RegularExpressions.Regex.IsMatch(s, @":\d{2,5}")) r.Add(h); return true; }, IntPtr.Zero);
    return r.ToArray();
  }
}
'@
}
function SC-RdpWindow {
  # Only an already-connected session window (title has the server). Never starts or connects Remote Desktop itself.
  # Found by its window class, not Process.MainWindowHandle: in full screen, the mouse at the top shows Remote Desktop's
  # bar and MainWindowHandle could point at that → the typer thought Remote Desktop was closed.
  $w = @([ATRdp]::Find('makhrram'))
  if ($w.Count -gt 1) { throw 'AMFAIL|RDP_TWO|فيه أكثر من نافذة Remote Desktop مفتوحة — خلي وحدة بس' }
  if (-not $w.Count) { return $null }
  [pscustomobject]@{ MainWindowHandle = $w[0] }
}
function SC-IsFullScreen($p) { $b = [Windows.Forms.Screen]::PrimaryScreen.Bounds; [ATWin]::CoversScreen($p.MainWindowHandle, $b.Width, $b.Height) }
function SC-FocusRdp {
  $p = SC-RdpWindow; if (-not $p) { throw 'RDP_MISSING' }
  if ([ATWin]::IsIconic($p.MainWindowHandle)) { [ATWin]::ShowWindow($p.MainWindowHandle, 9) | Out-Null; Start-Sleep -Milliseconds 600 }
  # FULL SCREEN Remote Desktop: then keyboard focus is always inside the remote screen (in a normal window, giving the
  # window focus back can leave the keys on its frame and they get lost). Ctrl+Alt+Break toggles mstsc full screen.
  # Only switches the window that is already open; never connects anything.
  $h = $p.MainWindowHandle
  [void][ATWin2]::Front($h); Start-Sleep -Milliseconds 300
  if (-not (SC-IsFullScreen $p)) {
    [ATWin2]::Maximize($h); Start-Sleep -Milliseconds 2000   # maximize = full screen in Remote Desktop
    if (-not (SC-IsFullScreen $p) -and [ATWin]::GetForegroundWindow() -eq $h) { [Windows.Forms.SendKeys]::SendWait('^%{BREAK}'); Start-Sleep -Milliseconds 2000 }
    if (-not (SC-IsFullScreen $p)) { throw 'AMFAIL|NOT_FULLSCREEN|ما قدرتش نخلي Remote Desktop شاشة كاملة — اضغط زر التكبير في نافذته' }
  }
  [void][ATWin2]::Front($h); Start-Sleep -Milliseconds 300
  return ([ATWin]::GetForegroundWindow() -eq $h)
}

# SAFETY: every click/key goes only to Remote Desktop, full screen. Someone touching the mouse or clicking another
# window must not stop the typer (owner's rule: only «وقّف» stops it): bring Remote Desktop back, full screen,
# for up to ~8 s, and stop only if that keeps failing.
function SC-Guard {
  [Windows.Forms.Application]::DoEvents()
  $why = $null
  for ($t = 0; $t -lt 8; $t++) {
    if ($t) { Start-Sleep -Milliseconds 1000 }
    $p = SC-RdpWindow; if (-not $p) { $why = 'AMFAIL|RDP_MISSING|نافذة Remote Desktop مسكرة'; continue }
    $h = $p.MainWindowHandle
    if ([ATWin]::IsIconic($h)) { [void][ATWin]::ShowWindow($h, 9); Start-Sleep -Milliseconds 600 }
    if ([ATWin]::GetForegroundWindow() -ne $h) { [void][ATWin2]::Front($h); Start-Sleep -Milliseconds 400 }
    if ([ATWin]::GetForegroundWindow() -ne $h) { $why = 'AMFAIL|FOCUS_LOST|نافذة ثانية خذت الكيبورد — وقفت باش ما نكتبش في مكان غلط'; continue }
    if (-not (SC-IsFullScreen $p)) { [ATWin2]::Maximize($h); Start-Sleep -Milliseconds 2000
      if (-not (SC-IsFullScreen $p)) { $why = 'AMFAIL|NOT_FULLSCREEN|Remote Desktop طلع من الشاشة الكاملة وأنا نكتب — وقفت'; continue } }
    return
  }
  throw $why
}
function SC-Click([double]$x, [double]$y, [int]$times = 1) {
  SC-Guard
  # Another window on top of that spot (e.g. a floating chat window, a toast) would get the click: bring Remote Desktop
  # back a few times, then stop instead of clicking it.
  for ($t = 0; $t -lt 4; $t++) {
    $root = [ATWin]::RootAt([int]$x, [int]$y); $rdp = (SC-RdpWindow).MainWindowHandle
    if ($root -eq $rdp) { break }
    Start-Sleep -Milliseconds 800; SC-Guard
  }
  if ($root -ne $rdp) { [uint32]$cpid = 0; [void][ATWin]::GetWindowThreadProcessId($root, [ref]$cpid)
    $pn = (Get-Process -Id $cpid -ErrorAction SilentlyContinue).ProcessName
    throw "AMFAIL|COVERED|نافذة ثانية ($pn) مغطية أمارسوفت — بعّدها ولا صغّرها" }
  # Absolute mouse input (0..65535) for move, down and up: Remote Desktop gets the real position with each event.
  $W = [Windows.Forms.SystemInformation]::PrimaryMonitorSize.Width; $H = [Windows.Forms.SystemInformation]::PrimaryMonitorSize.Height
  $nx = [uint32][Math]::Round($x * 65535 / ($W - 1)); $ny = [uint32][Math]::Round($y * 65535 / ($H - 1))
  [ATWin]::mouse_event(0x8001, $nx, $ny, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 120
  [ATWin]::mouse_event(0x8001, $nx, $ny, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 120
  # Down and up carry the position too (MOVE flag): someone moving the mouse between the move and the press can't send
  # the click somewhere else (13 Dec: a hand on «وقّف» at that instant took the «استمرار» click and a piece was lost).
  for ($i = 0; $i -lt $times; $i++) {
    [ATWin]::mouse_event(0x8003, $nx, $ny, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 90
    [ATWin]::mouse_event(0x8005, $nx, $ny, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 90
  }
  Start-Sleep -Milliseconds 300
}
function SC-Keys([string]$k, [int]$waitMs = 300) { SC-Guard; [Windows.Forms.SendKeys]::SendWait($k); Start-Sleep -Milliseconds $waitMs }
function SC-TypeDigits([string]$s) { SC-Guard; [void][ATWin]::TypeUnicode($s); Start-Sleep -Milliseconds 300 }
function SC-PasteArabic([string]$s) { if (-not [ATWin]::SetArabicClipboard($s)) { throw 'CLIPBOARD_BUSY' }; Start-Sleep -Milliseconds 200; SC-Keys '^v' 400 }

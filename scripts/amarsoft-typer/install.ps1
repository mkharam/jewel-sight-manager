# install.ps1 - «تركيب كاتب الفواتير» on a shop PC, in one go: pick the branch, copy the files to
# %LOCALAPPDATA%\AmarsoftTyper, desktop + Windows-startup shortcuts, start the typer. Then the PC shows a 4-digit code: the owner approves it in the app.
# Run it with «تركيب كاتب الفواتير.cmd» (double click). No sign-in and no password anywhere: each PC is approved once in the app («بيع من التلفون»).
# Each branch has its own settings file: branches\<code>.json (printer shortcut, colour printing, no-barcode codes...).
# It becomes that PC's config.json (plus mode = auto).
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$ErrorActionPreference = 'Stop'
$src = $PSScriptRoot
$dst = Join-Path $env:LOCALAPPDATA 'AmarsoftTyper'

function Show-Msg([string]$t, [string]$icon = 'Information') {
  [void][Windows.Forms.MessageBox]::Show($t, 'كاتب الفواتير', 'OK', $icon, 'Button1', [Windows.Forms.MessageBoxOptions]::RightAlign -bor [Windows.Forms.MessageBoxOptions]::RtlReading)
}

# ---- the branches: one file each in branches\ ----
$branchCfg = [ordered]@{}
foreach ($bf in (Get-ChildItem (Join-Path $src 'branches') -Filter '*.json' -ErrorAction SilentlyContinue | Sort-Object Name)) {
  try { $b = Get-Content $bf.FullName -Raw -Encoding UTF8 | ConvertFrom-Json; if ($b.branch) { $branchCfg[[string]$b.branch] = $b } } catch {}
}
if (-not $branchCfg.Count) { Show-Msg '❌ ما لقيتش ملفات الفروع (branches\*.json) جنب التركيب' 'Error'; return }
$branches = [ordered]@{}; foreach ($k in $branchCfg.Keys) { $branches[$k] = [string]$branchCfg[$k].branch_name }
# printer «Properties» → «Printing Shortcuts» entry per branch, from its file (حي الأندلس: hey = A5 colour)
$defShortcut = @{}; foreach ($k in $branchCfg.Keys) { if ($branchCfg[$k].print_shortcut) { $defShortcut[$k] = [string]$branchCfg[$k].print_shortcut } }

# ---- pick the branch (the current one is pre-selected on a re-install) ----
$cur = $null; $curShortcut = ''
try { $old = Get-Content (Join-Path $dst 'config.json') -Raw -Encoding UTF8 | ConvertFrom-Json; $cur = $old.branch; $curShortcut = [string]$old.print_shortcut } catch {}
$f = New-Object Windows.Forms.Form
$f.Text = 'تركيب كاتب الفواتير'; $f.RightToLeft = 'Yes'; $f.RightToLeftLayout = $true; $f.TopMost = $true
$f.Font = New-Object Drawing.Font('Segoe UI', 12); $f.FormBorderStyle = 'FixedDialog'; $f.MaximizeBox = $false; $f.MinimizeBox = $false
$f.StartPosition = 'CenterScreen'; $f.ClientSize = New-Object Drawing.Size(380, 340)
$l = New-Object Windows.Forms.Label; $l.Text = 'الكمبيوتر هذا في أي فرع؟'; $l.Location = '12,12'; $l.Size = '356,30'; $f.Controls.Add($l)
$lb = New-Object Windows.Forms.ListBox; $lb.Location = '12,48'; $lb.Size = '356,150'
foreach ($k in $branches.Keys) { [void]$lb.Items.Add("$k  $($branches[$k])") }
$i = @($branches.Keys).IndexOf([string]$cur); $lb.SelectedIndex = if ($i -ge 0) { $i } else { -1 }
$f.Controls.Add($lb)
$sl = New-Object Windows.Forms.Label; $sl.Text = 'اختصار الطابعة (Properties) — فاضي لو مش لازم:'; $sl.Location = '12,204'; $sl.Size = '356,26'
$sl.Font = New-Object Drawing.Font('Segoe UI', 10); $f.Controls.Add($sl)
$sc = New-Object Windows.Forms.TextBox; $sc.Location = '12,232'; $sc.Size = '356,30'; $sc.RightToLeft = 'No'; $sc.Text = $curShortcut; $f.Controls.Add($sc)
$lb.Add_SelectedIndexChanged({ if ($lb.SelectedIndex -ge 0) { $k = @($branches.Keys)[$lb.SelectedIndex]; if ((-not $sc.Text -or $defShortcut.Values -contains $sc.Text) -and $defShortcut.ContainsKey($k)) { $sc.Text = $defShortcut[$k] } elseif ($defShortcut.Values -contains $sc.Text) { $sc.Text = '' } } })
if (-not $sc.Text -and $defShortcut.ContainsKey([string]$cur)) { $sc.Text = $defShortcut[[string]$cur] }
$ok = New-Object Windows.Forms.Button; $ok.Text = 'ركّب'; $ok.Location = '12,280'; $ok.Size = '120,42'; $ok.DialogResult = 'OK'
$no = New-Object Windows.Forms.Button; $no.Text = 'إلغاء'; $no.Location = '142,280'; $no.Size = '100,42'; $no.DialogResult = 'Cancel'
$f.Controls.AddRange(@($ok, $no)); $f.AcceptButton = $ok; $f.CancelButton = $no
if ($f.ShowDialog() -ne 'OK' -or $lb.SelectedIndex -lt 0) { return }
$branch = @($branches.Keys)[$lb.SelectedIndex]

try {
  # ---- stop a running typer, copy the files ----
  Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.CommandLine -match 'amarsoft-typer\.ps1' } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
  New-Item -ItemType Directory -Force $dst, (Join-Path $dst 'fails') | Out-Null
  Get-ChildItem $src -File | Where-Object { $_.Extension -in '.ps1', '.md', '.txt' -and $_.Name -ne 'install.ps1' } |
    ForEach-Object { Copy-Item $_.FullName $dst -Force }
  Get-ChildItem $dst -File | Unblock-File

  # ---- config = the branch's own file + mode auto (types, saves and prints by itself; stops on any doubt) ----
  $cfg = [ordered]@{}
  foreach ($p in $branchCfg[$branch].PSObject.Properties) { $cfg[$p.Name] = $p.Value }
  $cfg.mode = 'auto'
  if ($sc.Text.Trim()) { $cfg.print_shortcut = $sc.Text.Trim() } elseif ($cfg.Contains('print_shortcut')) { $cfg.Remove('print_shortcut') }
  [IO.File]::WriteAllText((Join-Path $dst 'config.json'), ($cfg | ConvertTo-Json -Compress -Depth 5), (New-Object Text.UTF8Encoding($false)))

  # ---- shortcuts: desktop (to open it by hand) and startup (opens with Windows) ----
  # WScript.Shell can't save a .lnk with an Arabic name (النوفليين 2026-12-15): save it under an ASCII name, then rename.
  $ps = Join-Path $env:WINDIR 'System32\WindowsPowerShell\v1.0\powershell.exe'
  $lnkArgs = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$(Join-Path $dst 'amarsoft-typer.ps1')`""
  $sh = New-Object -ComObject WScript.Shell
  $desk = Join-Path ([Environment]::GetFolderPath('Desktop')) 'كاتب الفواتير.lnk'
  foreach ($p in $desk, (Join-Path ([Environment]::GetFolderPath('Startup')) 'AmarsoftTyper.lnk')) {
    $tmp = Join-Path (Split-Path $p) 'AmarsoftTyper-tmp.lnk'
    $lnk = $sh.CreateShortcut($tmp); $lnk.TargetPath = $ps; $lnk.Arguments = $lnkArgs; $lnk.WorkingDirectory = $dst; $lnk.Save()
    if ($tmp -ne $p) { Move-Item $tmp $p -Force }
  }

  # ---- start it through the Windows shell (so it doesn't close with this window) ----
  (New-Object -ComObject Shell.Application).ShellExecute($desk)

  $scr = [Windows.Forms.Screen]::PrimaryScreen.Bounds
  $warn = if ($scr.Width -ne 1920 -or $scr.Height -ne 1080) { "`n`n⚠️ الشاشة $($scr.Width)×$($scr.Height): كاتب الفواتير يخدم على شاشة 1920×1080 بس. بدّلها من إعدادات العرض." } else { '' }
  Show-Msg ("✅ تركّب كاتب الفواتير لفرع $branch $($branches[$branch]).`n`n" +
    "1. نافذة كاتب الفواتير (تحت يمين الشاشة) تطلّع كود من 4 أرقام: المدير العام يفتح التطبيق ← «بيع من التلفون» ويضغط «وافق».`n" +
    "2. افتح Remote Desktop لأمارسوفت بملء الشاشة، وخلّي «مبيعات المفرق» مفتوحة.$warn")
} catch {
  Show-Msg "❌ التركيب ما كملش: $($_.Exception.Message)" 'Error'
}

# login.ps1 - the owner signs in with the app account, in a normal Arabic window (the console can't show Arabic well).
# The password is typed here only, never saved: only an encrypted refresh token is kept (auth.ps1, DPAPI).
# Run it alone, or dot-source it (the typer's «دخول» button calls Show-ATLogin inside its own window).
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
if (-not (Get-Command Connect-ATPassword -ErrorAction SilentlyContinue)) { . (Join-Path $PSScriptRoot 'auth.ps1') }

# Same rule as the app's login page (src/pages/Auth.tsx): "admin" -> admin@lamaa.com (legacy),
# other usernames -> <name>@lamaa.local, a full email stays as it is.
function ConvertTo-ATEmail([string]$u) {
  $v = $u.Trim().ToLower()
  if ($v -eq 'admin') { return 'admin@lamaa.com' }
  if ($v.Contains('@')) { return $v }
  return "$v@lamaa.local"
}

function Show-ATLogin($owner) {
  $f = New-Object Windows.Forms.Form
  $f.Text = 'كاتب الفواتير — الدخول'
  $f.RightToLeft = 'Yes'; $f.RightToLeftLayout = $true
  $f.Font = New-Object Drawing.Font('Segoe UI', 12)
  $f.FormBorderStyle = 'FixedDialog'; $f.MaximizeBox = $false; $f.MinimizeBox = $false
  $f.StartPosition = 'CenterScreen'; $f.TopMost = $true
  $f.ClientSize = New-Object Drawing.Size(470, 290)

  function New-L([string]$t, [int]$x, [int]$y, [int]$w, [int]$h) {
    $l = New-Object Windows.Forms.Label; $l.Text = $t; $l.Location = "$x,$y"; $l.Size = "$w,$h"; $f.Controls.Add($l); $l
  }
  [void](New-L 'ادخل بنفس اسم المستخدم وكلمة السر متاع التطبيق.' 16 14 440 30)
  [void](New-L 'اسم المستخدم' 16 62 105 30)
  [void](New-L 'كلمة السر' 16 108 100 30)

  $email = New-Object Windows.Forms.TextBox
  $email.Location = '125,58'; $email.Size = '325,32'; $email.RightToLeft = 'No'
  $f.Controls.Add($email)
  $pw = New-Object Windows.Forms.TextBox
  $pw.Location = '125,104'; $pw.Size = '325,32'; $pw.RightToLeft = 'No'; $pw.UseSystemPasswordChar = $true
  $f.Controls.Add($pw)

  $ok = New-Object Windows.Forms.Button; $ok.Text = 'دخول'; $ok.Location = '125,152'; $ok.Size = '140,40'
  $cancel = New-Object Windows.Forms.Button; $cancel.Text = 'إلغاء'; $cancel.Location = '275,152'; $cancel.Size = '110,40'
  $cancel.DialogResult = 'Cancel'
  $f.Controls.AddRange(@($ok, $cancel)); $f.AcceptButton = $ok; $f.CancelButton = $cancel

  $status = New-L '' 16 204 440 76
  $status.Font = New-Object Drawing.Font('Segoe UI', 12, [Drawing.FontStyle]::Bold)

  $script:ATLoginDone = $false
  $ok.Add_Click({
    if ($script:ATLoginDone) { $f.DialogResult = 'OK'; $f.Close(); return }
    if (-not $email.Text.Trim() -or -not $pw.Text) { $status.ForeColor = 'DarkRed'; $status.Text = 'اكتب اسم المستخدم وكلمة السر'; return }
    $e = ConvertTo-ATEmail $email.Text
    $status.ForeColor = 'Black'; $status.Text = 'لحظة…'; $ok.Enabled = $false; $f.Cursor = [Windows.Forms.Cursors]::WaitCursor
    [Windows.Forms.Application]::DoEvents()
    $sec = New-Object Security.SecureString
    foreach ($c in $pw.Text.ToCharArray()) { $sec.AppendChar($c) }
    $pw.Text = ''
    try {
      $who = Connect-ATPassword $e $sec
      $script:ATLoginDone = $true
      $status.ForeColor = 'DarkGreen'; $status.Text = "✅ تم الدخول: $who"
      try {
        $feed = Get-ATFeed
        $status.Text += "`nفرع $($feed.branch) · $(@($feed.sales).Count) بيعة تستنى"
      } catch { $status.ForeColor = 'DarkRed'; $status.Text += "`nلكن ما قدرتش نجيب البيعات: $($_.Exception.Message)" }
      $ok.Text = 'تمام'; $email.Enabled = $false; $pw.Enabled = $false; $cancel.Visible = $false
    } catch {
      $m = $_.Exception.Message
      $status.ForeColor = 'DarkRed'
      $status.Text = if ($m -match 'Invalid login credentials') { '❌ اسم المستخدم ولا كلمة السر غلط، جرّب مرة ثانية' }
                     elseif ($m -match 'Email not confirmed') { '❌ الحساب هذا مش مأكّد في التطبيق' }
                     else { "❌ ما تمش الدخول: $m" }
      $pw.Focus()
    } finally { $sec.Dispose(); $ok.Enabled = $true; $f.Cursor = [Windows.Forms.Cursors]::Default }
  })

  $f.Add_Shown({ $f.Activate(); $email.Focus() })
  if ($owner) { [void]$f.ShowDialog($owner) } else { [void]$f.ShowDialog() }
  $f.Dispose()
  return $script:ATLoginDone
}

if ($MyInvocation.InvocationName -ne '.') { [void](Show-ATLogin $null) }

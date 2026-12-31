# كاتب الفواتير — Amarsoft invoice typer (shop PC)

Phone sales («بيع من التلفون») are typed into Amarsoft's «مبيعات المفرق» screen by the shop PC, through the open
Remote Desktop window, like a person: keys, clicks and the clipboard only. **It never writes Amarsoft's files.**

Install folder on the shop PC: `%LOCALAPPDATA%\AmarsoftTyper\`. Desktop shortcut «كاتب الفواتير» runs
`amarsoft-typer.ps1` (Windows PowerShell 5.1, nothing else to install); a copy in the Windows Startup folder opens it
with Windows.

**New branch PC:** copy this folder (or the zip «كاتب الفواتير - تركيب.zip») to the PC, double-click `install.cmd`
(in the zip: «تركيب كاتب الفواتير.cmd»), pick the branch. It copies the files, writes `config.json` (mode `autotype`),
makes both shortcuts and starts the typer. No sign-in: the typer shows a 4-digit code and the owner taps «وافق» on it in the\napp («بيع من التلفون», top card, admin only); the PC gets a key for its branch only. The PC needs a
1920×1080 screen and Remote Desktop to Amarsoft full screen on «مبيعات المفرق». Sellers' sales carry their Amarsoft
code only when `amarsoft_salesmen.profile_id` links their app account (else the PC asks «مين البياع؟»).

**Hidden (31 Dec 2026, owner):** no taskbar button and no window while all is fine, so nobody closes it by mistake.
While it types only the red «وقّف» shows. The window opens by itself when someone is needed (a stop, an invoice to
review, a print problem, the new-PC code, a stop point at start-up, no sales list for 3 min). Its X hides it (it keeps
running); paused, the X refuses until «كمّل». The gold «ف» next to the clock (or under ^) opens it.

## Updates (every branch, by itself)

After any change here: run `release.ps1` (writes `version.txt`, `amarsoft-typer-install.zip`, `release.json`), commit all, and
put it on `main`. Every PC looks there at start-up and every 30 min between sales, checks the zip's sha256 and that the scripts
parse, keeps the old files in `backup-update\`, replaces them and restarts (`update.ps1`). Without a new release nothing reaches
the shops. The window title and `typer.log` show the version. A PC's `config.json` is not changed by an update, and a PC
installed before 2026-12-22 has no updater: install it once more with the new zip (its approval stays).

## Files

| file | what |
|---|---|
| `amarsoft-typer.ps1` | the small always-on-top window: pending sales every 5 s; in the automatic modes only «وقّف/كمّل» («اكتب في أمارسوفت», «رجّعها» in review mode) |
| `amarsoft.ps1` | drives Amarsoft: `AM-TypeSale $sale 'dry' \| 'type' \| 'save'`, `AM-Discard` |
| `screen.ps1` | screen helpers: OCR (Windows.Media.Ocr, en-US), mouse/keys with safety guards, Arabic clipboard |
| `auth.ps1` | no account: the PC pairs with a 4-digit code the owner approves in the app (`typer_pair_request/poll`, `typer_device_decide`); its device key (sha256 only in the DB, branch-bound) is kept in `device.dat` (DPAPI, this Windows user) and sent as `x-typer-token` |
| `feed-test.ps1` | prints the pending sales (phones masked) |
| `dry-run.ps1` | types test sales and DISCARDS them (never saves) — run after any change |
| `amarsoft-steps.md` | what was learned on the Amarsoft screen |
| `config.example.json` | `{ "branch": "01", "mode": "review" }` → copy to `config.json` |

## Modes (`config.json` → `mode`)

- `review` (start here): types the whole invoice, reads every field back, leaves it open. The employee checks,
  saves and prints. The sale shows «⌨️ انكتبت في أمارسوفت — تستنى الحفظ».
- `autotype` (حي الأندلس since 2026-12-10): like `review`, but starts by itself as soon as a sale arrives (looks every 5 s;
  no «PC untouched» wait since 2026-12-15, owner's choice). If Amarsoft has an invoice open with something
  typed in it, or a new empty one while someone is touching the PC, it waits, and looks again after 10 s untouched.
  A sale recorded from a non-salesman account (admin) asks «مين البياع؟» on the PC.
- `auto`: same, then presses «حفظ» only if every field matches; waits for Amarsoft to return to browse mode.
  Any window after saving (alert, print, question) = stop, leave it to the employee. Starts like
  `autotype`. Results go back to the app
  (`phone_sale_typer_result`: «🖨️ انحفظت» or «⚠️ الكمبيوتر وقف: <why>»).

## Data (Supabase, signed in as the app user)

- `rpc/phone_sale_feed(p_branch)` → sales waiting, with per-piece `price_ld`/`floor_ld`, `payments[]`, `sman`.
- `rpc/phone_sale_mark_typed(p_id, p_undo)`, `rpc/phone_sale_typer_result(p_id, p_state, p_message, p_invoice_no)`,
  `rpc/phone_sale_set_rate(p_branch, p_gold)` (today's gold rate read from the invoice screen → the phone's minimum price).

## What the screen taught us (see `amarsoft-steps.md`)

- Remote Desktop must be **full screen** (Ctrl+Alt+Break); in a window, keys can stay on the frame and get lost.
- The remote keyboard is **Arabic**: digits can be typed, letters (CASH, SELL…) and names are **pasted**
  (clipboard CF_TEXT code page 1256 + CF_LOCALE 0x0401).
- Order that works: F5 → Tab date → Tab mobile → phone → Tab (known customer fills itself / «ضيف» for a new one)
  → Tab until the salesman list (recognised by its column of 2-digit codes) → code, Enter, Enter → 4×Tab opens
  «تفاصيل الصنف» → barcode, Tab, 4×Tab, price (Value), Enter → «استمرار» → Esc closes the last empty line →
  discount → payments (account from the list by paste, then amount; a focused field is drawn white-on-black).
- Amarsoft refuses a price under `grams × (gold × purity + making_sale_rate)` («Rate should be more than …»).
- Discard = «إلغاء» → «تجاهل التغييرات» → Yes. The record counter must go back to the last saved number.
- Safety: every key/click only when Remote Desktop is in front, full screen and not covered at that spot; the
  invoice window must not move; any doubt = stop (and a screenshot goes to `fails\`).

## Status (2026-12-15)

Fixes found at القادسية on 2026-12-14, now in this zip (they were only on that PC before):
- barcode box cleared with End, Shift+Home, Delete instead of Ctrl+A (over Remote Desktop with the Arabic keyboard
  Ctrl+A sometimes typed a letter: 02000023 arrived as A02000023);
- after the barcode, waits for Amarsoft to load the piece before typing the price (keys sent while loading were lost);
- after the printer «Properties», looks for the Windows «Print» window for about 10 s instead of once;
- installer pre-fills the printer shortcut for القادسية: «طباعة يومية عامة».
Not in this zip yet: pieces without a barcode (18K GEN). They were made to work on the القادسية PC on 2026-12-14, but
that code wasn't saved anywhere else; the typer still stops on such a piece and leaves it to the employee.
Not yet tested on Amarsoft after these changes: run `dry-run.ps1` on the branch PC first.

## Status (2026-12-10)

First real sale typed at حي الأندلس (invoice 1301: customer by phone, seller, piece, loyalty discount, cash — all
checked; the employee saved). Fixed on the way: empty open invoice is cancelled first, new customer card «ضيف» is
completed with Enter, OCR re-reads before «screen gone». Not done yet: automatic printing (what Amarsoft shows after
«حفظ» still to be watched), auto-save (`auto`) — keep the employee saving until many clean runs.
Printing (config `print`, on unless `false`), steps seen on 2026-12-10: F8 → Amarsoft «مبيعات التجزئة» (من/إلى = the
invoice, customer copy ticked) → list «عرض/طباعة» = PDF, عرض, طباعة → «طباعة» → «إنشاء» → Windows «Print» (HP M282
through Remote Desktop Easy Print) → OK → both close. Each window is found first (OCR: the من/إلى pair; «Number of
copies», OK = its «Number» word + (34, 95) — OCR is English-only, misses OK/Cancel and sometimes «Properties»; the
Windows window can take 10 s+, so it looks for ~25 s); if one is missing it stops for the employee.
Printer shortcut (config `print_shortcut`, the installer asks; حي الأندلس = `hey`, A5 colour; «hey andalus» is A5 black): before OK it
presses «Properties» (OK + (57, -238)) and picks that «Printing Shortcuts» entry. That HP window (hpPE.exe, WPF) opens
on the PC itself, not inside Remote Desktop, so it is driven by UI Automation ids (`listPrintingShortcuts`, `OkButton`).
Tested 2026-12-13 on invoice 1305.
First full auto run: 2026-12-11, invoice 1302 typed + saved by itself; print finished by hand-script (window was late).
`auto` (owner's choice since 2026-12-10): types, saves, prints. `autotype`: the employee saves, then it prints.
Remote Desktop full screen: the typer sends mstsc «maximize» (= full screen), then Ctrl+Alt+Break as a fallback.
Owner's rule (2026-12-13): touching the mouse must not stop it, only «وقّف». So the Remote Desktop window is found by
class (TscShellContainerClass; the full-screen top bar fooled Process.MainWindowHandle → «RDP_MISSING»), focus/full
screen are retried ~8 s, the «VAT %» anchor is looked for near its last place first (zoom 3), then the whole screen,
then 480×240 tiles at zoom 1.5 (the whole screen often misses the narrow header), and followed if moved.

**«وقّف» / «كمّل» (13 Dec):** while it types, a red «وقّف» sits bottom-right over Remote Desktop (a no-activate label:
never takes the keyboard; painted black in every screen picture). It stops only at safe points (`AM-Checkpoint`):
`customer` (invoice open, nothing typed: «كمّل» drops it and starts over), `line N` (item dialog on an empty line,
pieces 1..N-1 kept and checked: the barcode box must be empty after «استمرار»), `after_items` («كمّل» redoes discount,
payments, full check, save), `saving` («حفظ» pressed: «كمّل» looks whether it saved, then reports and prints). The
point is kept in `resume.json` (also after a stop on a problem, and across restarts: the typer starts paused and says
where). «كمّل» never retypes an invoice that was cancelled meanwhile (it may have been typed by hand): double-click
the sale in the list to type it again. Clicks carry their position (MOVE flag) so a moving hand can't redirect them.
Test: a dry sale paused after piece 1 and resumed → piece 2 only, total right, discarded (13 Dec, invoice 1307).
Account: any account of that branch can run it (feed/result check `phone_sale_can_type`: admin/supervisor or the
account's own branch). Use the branch's manager or shared account on shop PCs, not the admin.
Started from a Claude session, the typer closes when that session restarts: start it from the shortcut.
**Never install or update it from a Claude desktop session's own shell:** new folders in `%LOCALAPPDATA%` made there go
to the Claude app's private copy (`Packages\Claude_*\LocalCache\Local`), which Windows can't see. That is why it never
came back after the reboots of 21 and 22 Dec 2026 (the Startup shortcut pointed at a file that wasn't there). Run
`install.cmd` from Explorer, or copy the files from a normal terminal. Only one copy runs at a time (mutex).

## Status (2026-12-08)

Dry runs pass (credit split, two pieces cash, bank + discount). Not yet done with the owner: the first real save
(what «حفظ» shows, printing), the sign-in on the shop PC, pieces without barcode (the phone app has no karat/weight
for them yet → the typer stops and leaves them to the employee).

## Branch settings: one file per branch (`branches/<code>.json`)

Each branch keeps its own settings in its own file; the installer lists the branches from these files and the chosen
one becomes that PC's `config.json` (plus `"mode": "auto"`). To change one branch, edit only its file and rebuild the zip.

| file | branch | settings |
|---|---|---|
| `branches/01.json` | حي الأندلس | `print_shortcut: "hey"` (A5 colour) |
| `branches/02.json` | القادسية | `print_shortcut: "طباعة يومية عامة"` |
| `branches/03.json` | الجرابة | `print_shortcut: "jaraba color"` (A5 colour; the HP shortcut «جرابة» is A5 black) |
| `branches/05.json` | النوفليين | `print_color: true`, `gen_codes: {"18": "18KGENRAL"}` |

- `print_shortcut`: entry of the printer's «Printing Shortcuts» picked in «Properties» before each print (HP hpPE driver).
- `print_color`: Amarsoft starts every print in black and white; pick «اللون» in «Properties» each time. That window
  is a local Remote Desktop (mstsc) dialog: «اللون» is control 1264 («أسود وأبيض» 1262, «موافق» 1), set by window messages.
- `gen_codes`: Amarsoft stock code for pieces without a barcode (the phone sends «18K GEN»), per karat. Without a code
  for its branch such a piece is left to the employee, as before.

## Fixes from النوفليين (2026-12-15), all tested on Amarsoft (dry runs, then the real sale → invoice 1089)

- OCR is always English (en-US): with Arabic as the first Windows language the Arabic OCR read «VAT %» as «7ا %» (NO_SCREEN).
- Remote Desktop window found with any port in its title (النوفليين uses :9389, not :3389).
- Salesman list recognised even when OCR misses a row (gap up to ~3 rows).
- No more "untouched for 45 s" wait before a sale starts (owner: keep working even if the mouse moves).
- «كمّل» with the salesman list still open: the list is closed first. Before, it covered «حفظ», the invoice looked
  saved and the sale was wrongly marked "saved by hand".
- No-barcode pieces (`gen_codes`): paste the code, Enter in Amarsoft's code list until the piece loads (النقاء shows),
  click the weight box and type the grams (العدد stays 0, as the employees do), check the weight by its digits, then the amount.
- Amarsoft's own print window stays open after printing at النوفليين: closed with its «إلغاء».
- Installer: the desktop shortcut with an Arabic name is saved under an ASCII name, then renamed (WScript.Shell can't save it).

### Later the same night: first barcoded sale at النوفليين (tested: dry runs, then the real sale → invoice 1090)

- Barcoded piece: here Amarsoft opens its code list after barcode + Tab (the code picked out) and loads the piece only
  on Enter. The typer now waits until the piece is really loaded (purity, weight or total shows a real amount: a number
  with a decimal point, counted to 3 decimals, so a box edge read as «0.0001» doesn't count), presses Enter (at most 2)
  while it isn't, and checks the code box shows this barcode (WRONG_CODE / NOT_LOADED otherwise).
- «رقم القيد» of a new invoice read «1090 1» (the box edge as a 1): only the longest digit run is taken (AM-Qayd).
- New customer card: the Ctrl of Ctrl+V got lost and a «v» was typed (the customer was saved as «V»). The name is now
  pasted with Ctrl held down slowly (keybd_event), then checked by the width of the text in the name box (at least
  max(12, 3 × letters) dark columns: «محمود» = 25, a lone «v» ≈ 8) and English OCR must not see a lone v/V. Wrong =
  cleared with the keyboard and pasted again (a click on a filled name box makes Amarsoft jump to رقم الهوية), max 3;
  still wrong = stop before Enter, so no customer is created. OCR can't read one short Arabic name there, and Ctrl+C
  from that box doesn't reach this PC's clipboard.
- After printing, the print windows can take a moment to close: the check waits up to 6 s before PRINT_LEFT_OPEN.
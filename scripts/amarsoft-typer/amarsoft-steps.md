# Amarsoft — retail sale invoice screen (notes while learning)

Seen 2026-12-07 on حي الأندلس (Remote Desktop to makhrram.dyndns.info, user shown as SUPERVISOR, year 2025).
Nothing typed, nothing saved.

## Window
- Title: «مبيعات المفرق» (inside the main «Andalus» Amarsoft window).
- When it opens it shows the LAST SAVED invoice in browse mode (record 1294 of 1294), not an empty one.
  -> Never type while in browse mode: that is a saved invoice.

## Header fields (right to left)
- نوع الفاتورة: RSL
- رقم القيد: invoice number (filled by Amarsoft)
- تاريخ الفاتورة: date with dropdown
- رقم الموبايل : (customer mobile)
- العميل: customer (two boxes: code + name?)
- الناقل: salesman code (e.g. 03) + name (MOHAIMEN)
- رقم الهوية, الرقم المرجعي
- السعر box: الذهب 650.00000, الفضة 2.00000 (today's rate?)

## Lines grid
Columns: م | رمز المخزون | البيـان | العدد | الوزن القائم | السعر | VAT % | ضريبة القيمة المضافة | المبلغ
- Example line: رمز المخزون `18KB <01004335>`, البيان خاتم, العدد 1, الوزن 33.250, السعر 1,443.609, المبلغ 48,000.000
  -> 1,443.609 × 33.25 = 48,000: the line AMOUNT looks like the agreed price and السعر is per gram
     (to confirm: which one is typed, amount or per-gram price?).
- المجموع row: total amount and total weight.

## Totals (bottom left)
- الوزن القائم (shows amount 48,000.000), ناقص الخردة [...], ناقص الخصم (discount), ضريبة القيمة المضافة, صافي (net, LD).

## Payments (bottom right)
- المدفوعات 1 / المدفوعات 2 / Pay 3 / Pay 4 / Pay 5: amount + account code (e.g. 48,000.000 BANK), then الباقي.

## Buttons
- Bottom right: إضافة (new) · تعديل (edit) · حذف (delete)  — NEVER press تعديل or حذف.
- Bottom left: حفظ (save) · إلغاء (cancel) — greyed in browse mode. Typer must NEVER press حفظ.
- Navigation bar: first/prev/record no./next/last, plus print and other icons — don't touch.

## Learned with the owner (new invoice, not saved)
- **F5 = new invoice** (owner). Clicking إضافة from Claude did not work while RDP was full screen;
  once RDP was windowed, click on the RDP title bar to focus, then keys DO reach Amarsoft.
- New invoice: رقم القيد = next number (1295), date = today, gold/silver rate boxes show 0.00000.
- Tab order: رقم القيد → تاريخ الفاتورة → رقم الموبايل → العميل (name, wide box) → العميل (small code box)
  → الناقل (code box) → opens a SALESMAN LIST popup with a search box on top.
- Salesmen at حي الأندلس (popup): 02 ABDUALLAH · 01 AHMED · 03 MOHAIMEN · 04 بيعة مشتركة.
  Tab inside the popup moves search box → list.
- **Pick salesman (WORKS):** click the search box at the top of the popup (or be in it), type the code (`03`)
  → list filters to that one row → Enter (focus goes to the row) → Enter again → popup closes,
  الناقل shows `03 MOHAIMEN`, focus moves to رقم الهوية.
- Clicking the RDP title bar while the popup is open takes focus away from the popup: typing then goes nowhere.
- After الناقل: رقم الهوية → الذهب (rate fills itself: 650) → الفضة (2.0) → الرقم المرجعي → Tab opens
  the **«تفاصيل الصنف» (item details) dialog** for line 1.

## Item details dialog «تفاصيل الصنف»
- الرمز: small box `G` (prefilled) + code box (8-digit barcode) + wide name box.
- Radios: المخزون · الصنع · Making + Metal (selected by default) · «VAT Apply On».
- Grid: العدد · الوزن القائم · النقاء · Rate/Value · قيمة الذهب · أجور الصنع · VAT % (5.00) · ضريبة · مجموع المبلغ.
- Buttons: إلغاء · حفظ · استمرار  (حفظ here = save the LINE? not tested; typer must not press it until owner says).
- Typing a barcode in the code box + Tab looks it up. A sold barcode (01004335, 01000048) gives
  «AMARSoft Alert: No Stock Available For This Item. Cannot Proceed !!» → OK. The typer must detect this and stop.
- Enter in an EMPTY code box opens a barcode list (search box on top, same as salesmen),
  but the list also shows sold pieces, so it can't be used to find stock.

## Full walk-through 2026-12-07 (test invoice 1295, DISCARDED — record count stayed 1294)
### Line (in-stock barcode 01004370)
- Code box + Tab → fills name `18K مكود`, العدد 1, الوزن 80.920, النقاء 0.75, Rate 512.50000,
  Value 41,471.500, قيمة الذهب 39,448.500, أجور الصنع 25/g = 2,023, VAT 0.00, مجموع 41,471.500.
- Tab order inside line: name → العدد → الوزن → Rate → Value.
- **Price = type the line total in Value, then Enter** → Rate and أجور الصنع recalculate (45,000 → rate 556.10479).
- **Minimum price:** a Value below the item's floor shows tooltip «Rate should be more than 512.500» and is
  not accepted. The typer must detect this (value unchanged) and stop.
- **استمرار** = keep this line and open the next empty line (dialog shows «2 من 2").
- **إلغاء** in the dialog on an empty line = close the dialog; earlier lines stay in the invoice grid.
- Dialog «حفظ» not tested (not needed).
### Totals and payment
- After the line: payment 1 fills itself = net, account CASH.
- **ناقص الخصم**: type discount + Tab → صافي = total − discount, payment 1 follows the net. Focus jumps to payment 1 account.
- **Payment account**: clear the box (Delete) then Enter → list BANK حوالة مصرفية · C بطاقة مصرفية · CASH نقداً ·
  SELL بيع بالآجل; type code in search box, Enter, Enter.
  Typing into a box that already has text appends (got «BASE»), so ALWAYS clear first.
- Payment amount: triple-click amount, type, Tab → next payment row gets the remainder automatically
  (13,000 CASH → row 2 got 30,000, account BANK by default; changed to SELL). الباقي shows 0.
### Customer
- Enter in the small العميل code box does nothing (moves to الناقل). No customer list there.
- **رقم الموبايل + Tab**: unknown number → popup «ضيف»: «رقم الهاتف غير مسجل . اضافة حساب جديد»
  with العميل / رقم الهوية / الجنسيات and buttons إلغاء / حفظ. **حفظ there CREATES a customer account** —
  typer must not press it; leave it to the employee (or ask owner). إلغاء closes it and clears the mobile.
  A known number presumably fills the customer (not tested: need a real customer number).
- Name can be typed straight into العميل (wide box).
### Arabic text through Remote Desktop
- Normal (Unicode) clipboard paste gives «?????» in Amarsoft (Visual FoxPro is ANSI).
- **Works:** clipboard with CF_TEXT in code page 1256 + CF_LOCALE 0x0401 (Arabic), no Unicode format,
  then Ctrl+V. (`Clip1256.Set(text,$false)` in PowerShell via Add-Type.)
### Leave without saving (CONFIRMED)
- Invoice **إلغاء** (bottom left) → «AMARSoft Alert: تجاهل التغييرات» Yes/No → **Yes** discards,
  screen goes back to the last saved invoice (1294 of 1294). Nothing saved.
### Focus
- Keys only reach Amarsoft when the RDP window is NOT full screen and is focused; clicking a field
  inside the window works. Claude's own window can steal focus between steps: re-focus before each key burst.

## Open questions for the owner
1. New invoice = button إضافة? Keyboard shortcut?
2. Leave without saving = إلغاء? (confirm before first try)
3. Barcode: typed into رمز المخزون as 8 digits? (screen shows `18KB <01004335>`)
4. Price: type المبلغ per line, or السعر per gram? Several pieces vs one agreed total?
5. Customer: by mobile, or code in العميل?

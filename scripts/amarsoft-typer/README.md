# كاتب الفواتير — Amarsoft invoice typer (brief for Claude on the shop PC)

You are Claude running on the **shop computer of a jewellery branch** (first one: الجرابة, branch code `03`).
Talk to the person in **Libyan Arabic**, short and plain. They are the owner; staff may be around.

## The goal

Sellers on the shop floor record each sale on their phone in the app («بيع من التلفون»): barcodes, a photo of
each piece, the customer's phone, the agreed value, the loyalty discount and the payment. Today someone then has
to type the same invoice into **Amarsoft** (the shop's accounting program) by hand — slow, and the branch manager
(علي) does it from his phone over Remote Desktop.

Build a small program on this PC that:

1. shows the phone sales that are waiting for their Amarsoft invoice (from the app's feed, below);
2. when the employee clicks one, **types it into Amarsoft's new-sale-invoice screen** — salesman, customer,
   barcodes, value, discount, payment — the way a person would, with the keyboard;
3. stops there. **The employee checks the screen, saves and prints.** The app then links the saved invoice to the
   phone record by itself (within minutes) and flags any difference.

## Hard rules

- **Never write to Amarsoft's files or database** (the `.dbf`/`.cdx` files under `M:\AMARSOFT\...`, or any copy).
  Amarsoft keeps its own indexes, invoice numbers, stock and accounts; writing behind its back can corrupt the
  branch. Drive its **screen only**, with keystrokes and the clipboard, exactly like a person.
- **Never save, print, edit or delete an invoice yourself** — not while learning, not in the finished program.
  While learning, walk the screens and then **cancel without saving**. Before the first try, ask the owner which key
  or button leaves the invoice without saving, and use only that. Deleted invoices raise alerts to the admins.
- **Don't type passwords.** The owner logs in to Windows, Remote Desktop and Amarsoft himself.
- **Don't touch the server** (MAKHRRAM-SERVER) or its scheduled tasks (the Amarsoft sync scripts run there) unless
  the owner asks you to, explicitly, after you explained why.
- **Passwords and tokens are secret.** The employee types his password into the program's login box himself. Never
  ask for it in chat, print it, log it, or put it (or a token) in a screenshot, a commit or the program's source.
- Tell the owner before you take over the mouse/keyboard, and stop as soon as he asks. Prefer a quiet time.
- If anything on screen is not what you expect, **stop and ask**. Never guess on an invoice.

## What we know about Amarsoft here

- Amarsoft is a Visual FoxPro desktop program running **on the server MAKHRRAM-SERVER**. Branch PCs use it through
  **Remote Desktop** (the Amarsoft log shows الجرابة as session `admin-05`). So on this PC you will see Amarsoft
  inside the Remote Desktop window. Keystrokes sent to that window (when it has focus) go to Amarsoft.
- Retail sales are «بيع تجزئة» (tables `trn_rtsal` / `trn_rtsaldet`). Each line is a tagged piece found by its
  **8-digit barcode** (e.g. `03004403`); Amarsoft fills its weight and karat.
- The invoice header has a **customer** (name, phone, or a customer from the list by code), a **salesman**
  («الناقل», a 2-digit code), a **discount** amount, and up to three **payments**, each an account + amount:
  `CASH` نقداً · `BANK` حوالة مصرفية · `C` بطاقة مصرفية · `SELL` بيع بالآجل (الجرابة's older screens also show
  credit as `CRE`). Net = gross − discount.
- Salesmen of الجرابة: `01` علي عمورة · `02` امحمد الهمالي · `03` عبد الرحمن القمودي · `04` بيعة مشتركة جرابة (shared).
  The feed sends the list and, when it can tell, the seller's own code.
- The server clock runs about 7 minutes behind; ignore it.

## The feed (where the phone sales come from)

The program logs in with a **normal app account** — the same username and password the staff use in the app on
their phones (e.g. the branch manager's or an office employee's). No special keys. An account sees **its own
branch only** (admins and supervisors: any branch, by passing it).

- Project URL: `https://iiyaytfdxfvjcvzlnlpp.supabase.co`
- Public app key (the anon/publishable key — it ships inside the web app, not a secret):
  `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImlpeWF5dGZkeGZ2amN2emxubHBwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODM1NDM0NDEsImV4cCI6MjA5OTExOTQ0MX0.VeavWASezLZ5oMtCQXpiC8aNwUBJBOCa0Tc6dcF4sZU`

**Log in** — `POST {URL}/auth/v1/token?grant_type=password`, headers `apikey: <public key>`,
`Content-Type: application/json`, body `{"email": "...", "password": "..."}` → `access_token` (1 hour) and
`refresh_token`. The app turns a username into an email like this: `admin` → `admin@lamaa.com`; anything with `@`
stays; otherwise `<username>@lamaa.local` (lowercase).
Refresh — `POST {URL}/auth/v1/token?grant_type=refresh_token`, body `{"refresh_token": "..."}` (the refresh token
changes every time; keep the new one).

The employee types his username and password **into the program's own login box himself**, once. Never store the
password; keep only the refresh token, encrypted for the Windows user
(`ConvertTo-SecureString -AsPlainText -Force | ConvertFrom-SecureString` → `%LOCALAPPDATA%\AmarsoftTyper\session.dat`).
If refreshing fails, show the login box again. Never print tokens or passwords, and never put them in chat,
screenshots, logs or files other than `session.dat`.

**Pending sales** — `POST {URL}/rest/v1/rpc/phone_sale_feed`, headers `apikey: <public key>`,
`Authorization: Bearer <access_token>`, `Content-Type: application/json`, body `{}` (the account's branch) or
`{"p_branch": "03"}` → the branch's phone sales from the last 2 days still waiting for their invoice:

```json
{
  "branch": "03", "user": "علي", "now": "2026-12-08 11:05:12",
  "salesmen": [{ "code": "02", "name": "امحمد الهمالي", "shared": false }],
  "sales": [{
    "id": "uuid", "at": "2026-12-08 11:02", "seller": "امحمد",
    "sman": "02", "sman_name": "امحمد الهمالي",
    "customer_name": "علي الزروق", "customer_phone": "0912345678",
    "guest_code": "105", "guest_name": "علي الزروق",
    "items": [{ "tag": "03004403", "type_name": "خاتم", "karat": "18", "grams": 3.2 },
              { "tag": null, "type_name": null, "karat": null, "grams": null }],
    "gross_ld": 10000.000, "loyalty_pct": 5, "discount_ld": 500.000, "net_ld": 9500.000,
    "payment": "credit", "amarsoft_payment": "SELL", "paid_ld": 3000.000, "credit_ld": 6500.000,
    "note": null, "typed_at": null
  }]
}
```

- Amounts are **dinars** (3 decimals). `gross_ld` = value before discount, `discount_ld` = loyalty discount for the
  discount field, `net_ld` = what the customer pays. Any of them can be `null` (the seller left the value empty).
- `sman` is `null` when the app can't tell which salesman the seller is — then the employee picks it.
- `guest_code` is the customer's code in Amarsoft's customer list when his phone is already there; otherwise type
  the name and phone.
- `tag: null` = a piece without a barcode (sold by weight, e.g. «18K GEN»); learn with the owner how they enter those.
- Credit (`payment: credit`): `paid_ld` paid now (cash unless the owner says otherwise), `credit_ld` on credit.

**Mark it typed** — `POST {URL}/rest/v1/rpc/phone_sale_mark_typed`, same headers, body `{"p_id": "<sale id>"}` →
`true`. The app then shows «⌨️ انكتبت في أمارسوفت — تستنى الحفظ». `{"p_id": "...", "p_undo": true}` puts it back
(the employee didn't save it). A sale leaves the list by itself once its saved invoice reaches the app.

`feed-test.ps1` in this folder asks for a username and password, logs in, and prints the pending sales (it stores
nothing) — run it first.

## Plan

### 1. Learn the screen (owner present, nothing saved)

1. Run `feed-test.ps1` (the employee types his app username and password into it) to check the login and the network.
2. With the owner, open a **new retail sale invoice** in Amarsoft. Take a screenshot at every step and work out,
   with the keyboard only where possible: the key that opens a new invoice; the order of the fields and how to move
   (Tab / Enter); choosing the salesman; choosing the customer (by code? by phone?) or typing name and phone; where
   barcodes go and what happens after Enter; **how the price is set** (per line amount or rate per gram? how do they
   price an invoice with several pieces against one agreed total?); the discount field; the payment screen
   (accounts and amounts); and **how to leave without saving**.
3. Use a barcode from a real phone sale or one the owner gives you; never save. Write what you learned to
   `%LOCALAPPDATA%\AmarsoftTyper\amarsoft-steps.md` and read it back to the owner in Arabic.

If Amarsoft needs a price **per piece** and the phone app only has the total, tell the owner: the app can ask the
seller for each piece's price — that change is made in the app, not here.

### 2. Build `amarsoft-typer.ps1` (Windows PowerShell 5.1, nothing to install)

- A login box on first start (app username + password, typed by the employee); then keep the session as described
  above.
- A small, always-on-top window (RTL, big text) listing the pending sales: time, seller, customer, barcodes, net.
  Refresh every ~20 s. Each sale has «اكتب في أمارسوفت»; a typed one shows «رجّعها» (undo).
- On click: make sure the Remote Desktop window with Amarsoft is there and Amarsoft is on a **new, empty** sale
  invoice (ask the employee to open it, or open it with the key you learned); focus it; type the learned sequence.
  Use the **clipboard + Ctrl+V for Arabic text and numbers** (more reliable than SendKeys through Remote Desktop),
  `SendKeys` for navigation keys, short waits between steps. Check what you can (e.g. window title) between steps;
  on anything unexpected, stop and show a clear Arabic message.
- **Never send the save or print key.** End with a message: «راجع الفاتورة، احفظها واطبعها».
- Then call `phone_sale_mark_typed`. Log to `%LOCALAPPDATA%\AmarsoftTyper\typer.log` (no passwords or tokens, no
  full phone numbers).
- A desktop shortcut «كاتب الفواتير» that starts it (`powershell -ExecutionPolicy Bypass -File ...`).
- If keystrokes don't reach Amarsoft through Remote Desktop, stop and explain the options to the owner (e.g. running
  the typer inside the Remote Desktop session on the server). Don't move it to the server without his OK.

### 3. Try it on one real sale

A seller records a real sale on the phone; the employee opens a new invoice; the typer types it; the **employee**
checks, saves and prints. In the app («بيع من التلفون» → «تسجيلات اليوم») the sale should turn ✅ within a few
minutes. A ⚠️ lists the differences — fix the steps and try again.

### 4. Hand over

Explain to the owner in Arabic how to start it, what it does, and what to do if it stops. Keep the script and
`amarsoft-steps.md` in `%LOCALAPPDATA%\AmarsoftTyper\`. If the owner wants it saved in the project
(`mkharam/jewel-sight-manager`, folder `scripts/amarsoft-typer/`), make sure no password or token is in any file first.

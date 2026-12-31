# jewel-sight-manager — notes for Claude

Gold/jewellery shops management app (4 branches, Tripoli). React + Vite + TypeScript + shadcn, Supabase backend.

## Talk to the owner
- Reply in **Libyan Arabic**, short and plain. Short progress lines during long work.
- He watches credits: no subagents unless he asks, targeted SQL (aggregate in SQL, never dump big tables),
  read only the part of a file you need, no long explanations he didn't ask for.
- When he says «قولي قبل ما تنشر», push to the working branch only and wait for his OK before `main`.
- Any change to numbers that can move a ranking, score or prize: show him before/after and wait for his yes before `main` **or** a migration on the live database (owner, 26 Dec 2026).

## Project facts
- Supabase project: `iiyaytfdxfvjcvzlnlpp`. DB change = `apply_migration` **and** save the same SQL in
  `supabase/migrations/<timestamp>_<name>.sql`.
- Test admin-only RPCs in SQL by first running:
  `select set_config('request.jwt.claims', json_build_object('sub',(select user_id from user_roles where role='admin' limit 1),'role','authenticated')::text, true);`
- Deploy: GitHub Pages builds from `main` only (`.github/workflows/deploy-pages.yml`, Supabase env from GitHub secrets).
  Other agents (Lovable bot) also push to `main`: always merge, never overwrite.
- Checks: `npx tsc --noEmit -p tsconfig.app.json`, `npx vitest run`, `npx eslint <changed files>`.
- Branch codes: 01 حي الأندلس · 02 القادسية · 03 الجرابة · 05 النوفليين (04 بن عاشور, separate).
- Amarsoft (the shops' FoxPro accounting program) syncs invoices/stock into `amarsoft_*` tables (1–6 min lag).
  **Read `docs/amarsoft.md` before any Amarsoft question or change**: every table, the movement log
  (`amarsoft_movements`), the document log, rules (stock = movements, other-branch barcodes are normal) and ready SQL.
  Everything is answerable with SQL; the shop server is only needed to change the sync script itself.
  Invoices before Nov 2026 have no salesman (`sman` null → treated as '').
  Payment accounts: CASH, BANK, C (card), SELL (credit; older CRE).
- Shared salesman accounts (`amarsoft_salesmen.shared`: «بيعة مشتركة», «اشرف و محمد», «محل», SHOP) are left out
  of **employee** numbers only; branch weight/invoices include them. Internal customers (مسبوك/كسر) are excluded everywhere.
- One-month rewards outside the budget (people with no prize): `award_extras` rows with `period` = 'YYYY-MM' and a `reason`; no `period` = every month.
- Awards rules live in the header of `src/lib/awards.ts` (whole numbers only, points relative to the best;
  tests in `src/test/awards.test.ts`). Meeting page: `src/components/team/MeetingBoard.tsx`.

## Pages (the owner doesn't want tabs reshuffled again)
- Hubs use `PageTabs`: 5 tabs max. Something new that belongs to an existing tab goes in its `sections`
  (a small button in the row under the tabs, loads when picked — phone friendly), never a new tab/page unless he asks. Old `?tab=` keys stay as section
  keys; tabs moved to another page go in `moved`. Map: header comment of each `src/pages/*Hub.tsx`.
- Every count or group (a batch, «5 فواتير», a day, a customer list) must open to its items with the details staff ask
  about: invoice no., date + time, customer name, weight, value, seller. The owner answers his staff from the app —
  never a bare number without its list. Do this unprompted in every new feature.
- Month pickers: `usePeriodParam` (one `?period=` for the whole page), not local state. UI rules: `/ui` skill.

## Hard rules
- Never write to Amarsoft files/DB (DBF/CDX under `M:\AMARSOFT`); only its screen.
- Never ask for, print, log or commit passwords/tokens. Don't read the raw MSTRMND access token via SQL.
- MSTRMND: don't touch agency theme 53610 or agency-wide settings, don't "publish", don't bypass Cloudflare/captcha.
- Don't touch the server MAKHRRAM-SERVER without the owner's OK.
- No unauthenticated endpoint may expose customer data (names, phones).
- No model names in commits or code.

## Tasks
- Shared task board for every session and account: `TASKS.md` — read it first, mark what you take, update when done.

## Workflows (skills)
- `/ship` — check, commit, push branch + `main`, verify the deploy.
- `/db-change` — migrations, RPC security, testing as admin.
- `/ui` — where a new view goes (no new tabs), overview then details, shared month, RTL, phone first.

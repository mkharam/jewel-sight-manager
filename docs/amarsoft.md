# Amarsoft — everything a Claude session needs, without the shop server

Amarsoft is the shops' FoxPro accounting program. Its files live on the shop server (MAKHRRAM-SERVER) under
`M:\AMARSOFT\<branch>\<year>\*.dbf`. **You don't need that server**: a sync copies everything useful into
Supabase (`iiyaytfdxfvjcvzlnlpp`) every 5 minutes. Answer Amarsoft questions with SQL on these tables.

Never write to Amarsoft's files. The sync only reads them.

## Branches
`01` حي الأندلس · `02` القادسية · `03` الجرابة · `04` بن عاشور (separate, little data) · `05` النوفليين.
A piece's barcode (tag, 8 digits) starts with the branch that **tagged** it: `01000146` was tagged in 01.

## How the sync works
- Script: `scripts/amarsoft-sync.ps1` (installed copy: `C:\ProgramData\AmarsoftSync\` on the server, key in `sync.key`
  there, never in git). Scheduled task "Amarsoft Sales Sync" every 5 min; "Amarsoft Live Sales" runs it with `-Watch`
  for new invoices within seconds.
- It POSTs to the edge function `supabase/functions/amarsoft-sync` (auth: `x-sync-key`, hashed in `amarsoft_sync_keys`).
  Kinds: sales batch (default) → `amarsoft_ingest` + `amarsoft_ingest_history`; `master` (stock, customers, doc log) →
  `amarsoft_ingest_master`, `amarsoft_ingest_doc_events`, then `amarsoft_recheck_pending`; `movements` → `amarsoft_ingest_movements`.
- Lag: 1–6 minutes. Run log: `amarsoft_sync_log`.
- Changing the script: edit `scripts/amarsoft-sync.ps1`, and the owner (or a session on the server) copies it to
  `C:\ProgramData\AmarsoftSync\amarsoft-sync.ps1`. Test with `-DryRun` (writes payload JSON next to the script).

## Tables (all `amarsoft_*`, read with SQL)
| Table | What | Source file |
|---|---|---|
| `amarsoft_invoices` | Sales (`kind` sale) and returns, one row per invoice; `items` jsonb = lines (tag, grams, price…); `is_deleted` | trn_rtsal(det), trn_rtsrt(det) |
| `amarsoft_invoice_history` | Deleted invoices and old versions of edited ones | same, deleted rows |
| `amarsoft_stock` | One row per tagged piece per branch: type, karat, weights, cost, supplier, stored balance (`grams`, `in_stock`) **and** movement balance (`mv_pcs`, `mv_grams`, `mv_last_type/no/on`) | stk4wd + trn_stockdB |
| `amarsoft_stock_history` | Changes the sync saw on stock rows | — |
| `amarsoft_movements` | **Every line of the movement log**, deleted lines included (`deleted`), one row per file record (`recno`) | trn_stockdB |
| `amarsoft_doc_events` | Document log since Feb 2025: every add/edit/print/delete of every document with exact time (`at`, UTC), user, computer (`machine`) | mst_doclog |
| `amarsoft_customer_links` | Amarsoft customers (guest), phones, last sale | guest |
| `amarsoft_salesmen` | Salesmen per branch (`sman` code → name, shared accounts) | mst_sman |
| `amarsoft_machines` | Computer name → person | entered in the app |

## Document types (`trn_type`)
`TSF` tagging in (a new piece gets its barcode) · `SRC` received from another branch · `STB` sent to another branch ·
`RSL` retail sale · `SRT` sale return. In `amarsoft_movements`: in = positive `pcs`/`grams`, out = negative.
Doc log `status`: `A` added · `E` saved/edited · `P` printed · `D` deleted.

## Rules learned the hard way
- **Is a piece in stock?** Use movements, not the stored balance: `amarsoft_row_present(stock_row)` (= `mv_pcs > 0`).
  Amarsoft's sale screen works the same way (it accepts a piece whose stored balance is 0). The stored `grams`/`in_stock`
  (stk4wd.GRCLSQTY) is often wrong: sold pieces still showing, transferred pieces left at the old branch, pieces at 0
  that nothing took out. Don't tell the owner to ask Amarsoft to fix it — it doesn't affect selling.
- **Barcode of another branch = normal.** Pieces move between branches without an Amarsoft transfer and keep the first
  branch's barcode (they count in that branch's weight). Not a problem to report.
- **"No Stock Available" in Amarsoft** means the movements leave the piece at 0: its tagging document was deleted, it is on
  a live sale invoice, or it was transferred out and not received. Page: `/stock?tab=nostock` (`stock_nostock_present()`).
- **Deleted invoices**: a sale deleted minutes after it was made is usually a test or a reprint. A sale deleted a day+ later
  is a red flag (should have been a return `SRT`). Find them in `amarsoft_doc_events` (status `D`, type `RSL`).
- **Deleted + re-created documents**: when tagging documents are deleted and a new one appears seconds later from the same
  computer, the pieces were usually re-tagged under one code (e.g. a set merged). Compare weights before concluding.
- FoxPro writes `*****` when a number overflows its field: `amarsoft_num(text)` turns that into null.
- Invoices before Nov 2026 have no salesman. Payment accounts: CASH, BANK, C (card), SELL (credit; older CRE).

## Ready-made SQL
```sql
-- A piece's whole story: every movement (deleted ones marked) + its documents' log
select m.branch_code, m.trn_type, m.trn_no, m.trn_date, m.grams, m.deleted,
       (select string_agg(e.status || ' ' || to_char(e.at at time zone 'Africa/Tripoli','YYYY-MM-DD HH24:MI:SS') || ' ' || e.machine, ' · ' order by e.at)
          from amarsoft_doc_events e where e.branch_code = m.branch_code and e.trn_type = m.trn_type and e.trn_no = m.trn_no) log
from amarsoft_movements m where m.tag = '01000150' order by m.trn_date, m.recno;

-- Everything on one document (e.g. tagging doc TSF 3316 in branch 01)
select tag, grams, deleted from amarsoft_movements where branch_code = '01' and trn_type = 'TSF' and trn_no = '3316';

-- What else happened on that computer around that time
select trn_type, trn_no, status, at at time zone 'Africa/Tripoli' from amarsoft_doc_events
where machine ilike '%admin-02%' and at between '2025-12-08 13:20Z' and '2025-12-08 13:40Z' order by at;

-- Pieces in a branch by movements (what Amarsoft will sell)
select tag, type_name, mv_grams from amarsoft_stock s where branch_code = '01' and amarsoft_row_present(s) order by mv_grams desc;

-- Find a piece by weight
select branch_code, tag, type_name, grams_in, mv_pcs from amarsoft_stock where grams_in between 29.90 and 29.92;
```
App-side RPCs worth knowing: `stock_tag_check`, `stock_tag_history`, `stock_weight_search`, `stock_movement_report`,
`stock_nostock_present`, `stock_issues`, `stock_recent_changes`. Admin-only ones need the JWT trick in `CLAUDE.md`.

## What still needs the server
Only things not in the files above: Amarsoft's screen (the owner does that), item master fields we don't sync, and
changing the sync itself (copying the script to `C:\ProgramData\AmarsoftSync`, restarting the task).

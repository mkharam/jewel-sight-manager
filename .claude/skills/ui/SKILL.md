---
name: ui
description: Rules for any page or component change in jewel-sight-manager — where a new view goes (no new tabs), overview first then details on click, one shared month, RTL Arabic, phone first, numbers, tests. Use before adding or reorganizing a page, tab, section, table or card.
---

The owner (general manager of 4 gold shops) reads the app on his phone, in Libyan Arabic. He hates hunting
through many tabs and asked that the structure stay put. Keep pages calm: few places, clear words.

## Where a new view goes
1. Find its hub (`src/pages/*Hub.tsx`; the map is the header comment). Add it as a `sections` entry (a small button in the row under the
   tabs — the owner uses the phone) under the tab it belongs to: `label`, a one-line `hint`, `count` if it is work waiting. Closed by default, loads on click.
2. New tab or page only if the owner asks. Hubs keep 5 tabs max.
3. If it repeats numbers a view already shows, don't add it: make that number clickable to the detail instead.
4. Moving something: its old `?tab=` key stays as a section key (links keep working) or goes in `moved`;
   update the `searchOnly` entries in `src/lib/nav.ts` (page search) and any `<Link>` to it.

## Overview first, details on demand
- **Every number opens to its items**: a count/batch/day lists each item with invoice no., date + time, customer
  name, weight, value, seller (closed `<details>` or tap). Staff ask by date, name or weight — show it before they ask.
- Top of a view: 4–6 numbers at most, each with its comparison (vs last month / period) and a word, not a bare figure.
- Anything important is clickable → its detail (row expands, `Sheet`/`Drawer` on phone). Rankings best → worst.
- Long explanations: one visible line + a closed `<details>` («كيف تنقرا الأرقام؟»).

## Month and URL state
- Any `MonthPicker`: `usePeriodParam(fallback, { allowYear })` (shared `?period=`), never a local `useState`;
  a hub sets its default with `PeriodDefaultProvider` (e.g. «الموظفين» = `currentMonth()`: the new month from day one).
- Links inside a hub: `TabLink` (keeps the month). State someone may share or come back to belongs in the URL.

## RTL, look, phone
- New code uses logical classes: `ms-/me-/ps-/pe-/start-/end-/text-start`, not `ml/mr/pl/pr/left/right`.
- Numbers `tabular-nums`; whole numbers unless dinars need decimals; times in Tripoli time.
- Reuse `src/components/ui` (shadcn); no new UI library without asking.
- Phone first: tap targets ≥ 40px, wide tables scroll sideways, fewer columns on phone (full card on tap).
- Meeting / report pages print: keep `print:` classes; closed `<details>` and unopened sections don't print.

## Check
- A behaviour test in `src/test` with React Testing Library (see `pageTabs.test.tsx`), then `/ship`.

---
name: db-change
description: Change the Supabase database of jewel-sight-manager (tables, RPC functions, policies) — how to write, apply, save and test a migration safely. Use before any schema or SQL function change.
---

- Project `iiyaytfdxfvjcvzlnlpp`. Look before changing: `pg_get_functiondef('public.fn(args)'::regprocedure)` or
  `list_tables` — fetch only what you need.
- Apply with `apply_migration` **and** save the identical SQL to `supabase/migrations/<YYYYMMDDHHMMSS>_<name>.sql`.
- Small edits to a big existing function: a `DO` block that takes `pg_get_functiondef`, `replace`s exact snippets
  (raise if a snippet is missing — see `20261208120000_branch_totals_all_sales.sql`) and `execute`s it.
- Every RPC that returns business data: `security definer`, `set search_path = public`, a role check
  (`public.has_role(auth.uid(), 'admin')` or the branch's own user), `revoke ... from public, anon`,
  `grant ... to authenticated`. Never expose customer names/phones to `anon`.
- Test as admin in the same SQL call:
  `select set_config('request.jwt.claims', json_build_object('sub',(select user_id from user_roles where role='admin' limit 1),'role','authenticated')::text, true);`
  then call the function and check totals per branch (aggregate — don't print raw rows).
- Run `get_advisors` (security) after adding tables or policies.

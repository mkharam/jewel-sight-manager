-- «الديون»: فواتير «بيع بالآجل» (SELL) من أمارسوفت، والسداد يتسجّل في التطبيق (أمارسوفت ما يبعتش السداد).
create table if not exists public.credit_payments (
  id bigint generated always as identity primary key,
  invoice_id bigint not null references public.amarsoft_invoices(id) on delete cascade,
  amount_dirhams bigint not null check (amount_dirhams > 0),
  paid_on date not null default (now() at time zone 'Africa/Tripoli')::date,
  note text,
  recorded_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists credit_payments_invoice_idx on public.credit_payments (invoice_id);
alter table public.credit_payments enable row level security;
grant select, insert, delete on public.credit_payments to authenticated;
drop policy if exists "admin credit payments" on public.credit_payments;
create policy "admin credit payments" on public.credit_payments for all to authenticated
  using (public.has_role(auth.uid(), 'admin')) with check (public.has_role(auth.uid(), 'admin'));
-- credit_debts(): كل فاتورة آجل، والمبلغ الآجل منها، والمدفوع (مطبّقة من أداة Supabase بنفس النص).

-- المشرفين يقدروا يشوفوا الديون ويسجّلوا الدفعات زادة.
drop policy if exists "admin credit payments" on public.credit_payments;
create policy "admin credit payments" on public.credit_payments for all to authenticated
  using (public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'supervisor'))
  with check (public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'supervisor'));

-- الديون بالدولار: من 6 ديسمبر 2026 أي فاتورة «بيع بالآجل» جديدة يتحسب دينها بالدولار بسعر الدولار
-- الموازي يوم البيع، ويتثبّت. الزبون اللي يرجع بعد سنة يدفع بالدينار بسعر الدولار يوم الدفع (ولا يدفع
-- بالدولار) — فقيمة الدين ما تطيحش لما الدينار يطيح. الديون القديمة (قبل 6 ديسمبر) تبقى بالدينار.
--
-- • credit_usd: سطر لكل فاتورة آجل جديدة — سعر الدولار يوم البيع، والدين بالدولار، ومتى تبلّغ الزبون.
--   يتعبّى تلقائياً لما الفاتورة توصل من أمارسوفت (trigger)، وكل ساعة كاحتياط.
-- • credit_payments: الدفعة على دين بالدولار تتحوّل لدولار بسعر يوم الدفع (أو تتسجّل بالدولار مباشرة).
-- • credit_debts(): نفس الأعمدة القديمة + أعمدة الدولار. للديون بالدولار credit_dirhams − paid_dirhams =
--   الباقي بالدينار بسعر اليوم، فالشاشات اللي تحسب «الباقي» (المشاكل، الكراسة) تبقى صحيحة.
-- • مشرف الفرع (manager) يشوف ديون فرعه بس، ويسجّل دفعاتها، ويبلّغ زبائنها.

create or replace function public.credit_usd_start() returns date
language sql immutable as $$ select date '2026-12-06' $$;

-- سعر الدولار الموازي ليوم معيّن: آخر سعر مسجّل في اليوم أو قبله، ومعاه يومه (باش يبان لو قديم).
create or replace function public.usd_rate_on(p_day date)
returns table(rate numeric, rate_day date)
language sql stable security definer set search_path = public as $$
  select usd_lyd_market, day from market_rates
  where day <= p_day and usd_lyd_market > 0
  order by day desc limit 1
$$;
grant execute on function public.usd_rate_on(date) to authenticated;

create table if not exists public.credit_usd (
  invoice_id bigint primary key references public.amarsoft_invoices(id) on delete cascade,
  branch_code text not null,
  usd_rate numeric not null check (usd_rate > 0),
  rate_day date not null,
  sale_dirhams bigint not null,
  credit_usd numeric(14, 2) not null,
  fixed_at timestamptz not null default now(),
  notified_at timestamptz,
  notified_by uuid references public.profiles(id) on delete set null
);
create index if not exists credit_usd_branch_idx on public.credit_usd (branch_code);
alter table public.credit_usd enable row level security;
grant select on public.credit_usd to authenticated;
drop policy if exists "read credit usd" on public.credit_usd;
create policy "read credit usd" on public.credit_usd for select to authenticated
  using (public.is_admin_or_supervisor(auth.uid())
         or (public.has_role(auth.uid(), 'manager') and branch_code = public.my_branch_code()));

-- يثبّت الدولار لفواتير الآجل الجديدة (p_ids = فواتير معيّنة، ولا null = الكل). السعر يتثبّت أول مرة بس؛
-- لو مبلغ الآجل تبدّل في أمارسوفت، الدولار يتعاود بنفس السعر.
create or replace function public.credit_usd_fix(p_ids bigint[] default null)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  insert into credit_usd (invoice_id, branch_code, usd_rate, rate_day, sale_dirhams, credit_usd)
  select a.id, a.branch_code, r.rate, r.rate_day, c.credit, round(c.credit / 1000.0 / r.rate, 2)
  from amarsoft_invoices a
  cross join lateral (
    select sum((p->>'amount_dirhams')::bigint) as credit
    from jsonb_array_elements(a.details->'payments') p where p->>'account' = 'SELL'
  ) c
  cross join lateral public.usd_rate_on((a.sold_at at time zone 'Africa/Tripoli')::date) r
  where (p_ids is null or a.id = any(p_ids))
    and a.sold_at >= (public.credit_usd_start()::timestamp at time zone 'Africa/Tripoli')
    and a.kind = 'sale' and not a.is_deleted
    and a.details->'payments' @> '[{"account":"SELL"}]'
    and a.branch_code not in (select code from amarsoft_branch_map where separate)
    and c.credit > 0
  on conflict (invoice_id) do update
    set sale_dirhams = excluded.sale_dirhams,
        credit_usd = round(excluded.sale_dirhams / 1000.0 / credit_usd.usd_rate, 2)
    where credit_usd.sale_dirhams <> excluded.sale_dirhams;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.credit_usd_fix(bigint[]) from public, anon, authenticated;

-- لما فواتير توصل من أمارسوفت. أي خطأ هنا ما يوقفش المزامنة — الاحتياط كل ساعة يكمّل.
create or replace function public.amarsoft_invoices_credit_usd()
returns trigger language plpgsql security definer set search_path = public as $$
declare ids bigint[];
begin
  select array_agg(n.id) into ids from new_rows n
  where n.kind = 'sale' and n.details->'payments' @> '[{"account":"SELL"}]'
    and n.sold_at >= (public.credit_usd_start()::timestamp at time zone 'Africa/Tripoli');
  if ids is not null then
    begin
      perform public.credit_usd_fix(ids);
    exception when others then
      raise warning 'credit_usd_fix: %', sqlerrm;
    end;
  end if;
  return null;
end $$;
drop trigger if exists trg_amarsoft_invoices_credit_usd_ins on public.amarsoft_invoices;
create trigger trg_amarsoft_invoices_credit_usd_ins after insert on public.amarsoft_invoices
  referencing new table as new_rows for each statement execute function public.amarsoft_invoices_credit_usd();
drop trigger if exists trg_amarsoft_invoices_credit_usd_upd on public.amarsoft_invoices;
create trigger trg_amarsoft_invoices_credit_usd_upd after update on public.amarsoft_invoices
  referencing new table as new_rows for each statement execute function public.amarsoft_invoices_credit_usd();

select cron.unschedule('credit-usd-fix') where exists (select 1 from cron.job where jobname = 'credit-usd-fix');
select cron.schedule('credit-usd-fix', '17 * * * *', $$select public.credit_usd_fix()$$);

-- الدفعات: بالدينار (زي ما كانت) ولا بالدولار. على دين بالدولار تتسجّل قيمتها بالدولار بسعر يوم الدفع.
alter table public.credit_payments add column if not exists currency text not null default 'LYD';
alter table public.credit_payments drop constraint if exists credit_payments_currency_check;
alter table public.credit_payments add constraint credit_payments_currency_check check (currency in ('LYD', 'USD'));
alter table public.credit_payments add column if not exists amount_usd numeric(14, 2);
alter table public.credit_payments add column if not exists usd_rate numeric;

create or replace function public.credit_payments_usd()
returns trigger language plpgsql security definer set search_path = public as $$
declare usd_debt boolean; r record;
begin
  usd_debt := exists (select 1 from credit_usd where invoice_id = new.invoice_id);
  if not usd_debt then
    if new.currency = 'USD' then raise exception 'هذا دين قديم بالدينار — سجّل الدفعة بالدينار'; end if;
    return new;
  end if;
  select * into r from public.usd_rate_on(new.paid_on);
  if r.rate is null then raise exception 'ما فيش سعر دولار مسجّل — ما نقدروش نحسبو الدفعة'; end if;
  new.usd_rate := r.rate;
  if new.currency = 'USD' then
    if coalesce(new.amount_usd, 0) <= 0 then raise exception 'اكتب المبلغ بالدولار'; end if;
    new.amount_dirhams := round(new.amount_usd * r.rate * 1000);
  else
    new.amount_usd := round(new.amount_dirhams / 1000.0 / r.rate, 2);
  end if;
  return new;
end $$;
drop trigger if exists trg_credit_payments_usd on public.credit_payments;
create trigger trg_credit_payments_usd before insert on public.credit_payments
  for each row execute function public.credit_payments_usd();

-- مشرف الفرع: يشوف ويسجّل دفعات فواتير فرعه بس. (الإدارة والمشرف العام زي ما كانوا.)
drop policy if exists "branch manager reads credit payments" on public.credit_payments;
create policy "branch manager reads credit payments" on public.credit_payments for select to authenticated
  using (public.has_role(auth.uid(), 'manager')
         and exists (select 1 from amarsoft_invoices a where a.id = invoice_id and a.branch_code = public.my_branch_code()));
drop policy if exists "branch manager adds credit payments" on public.credit_payments;
create policy "branch manager adds credit payments" on public.credit_payments for insert to authenticated
  with check (public.has_role(auth.uid(), 'manager')
              and exists (select 1 from amarsoft_invoices a where a.id = invoice_id and a.branch_code = public.my_branch_code()));

-- «تبلّغ»: الموظف فتح واتساب للزبون بالرسالة الجاهزة.
create or replace function public.credit_mark_notified(p_invoice_ids bigint[])
returns integer language plpgsql security definer set search_path = public as $$
declare n integer; lead boolean := public.is_admin_or_supervisor(auth.uid()); me text := public.my_branch_code();
begin
  update credit_usd d set notified_at = now(), notified_by = auth.uid()
  where d.invoice_id = any(p_invoice_ids)
    and (lead or (public.has_role(auth.uid(), 'manager') and d.branch_code = me));
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.credit_mark_notified(bigint[]) from public, anon;
grant execute on function public.credit_mark_notified(bigint[]) to authenticated;

-- الأعمدة تزادت، فلازم الدالة تنحذف وتنعاد.
drop function if exists public.credit_debts();
create function public.credit_debts()
returns table(
  invoice_id bigint, branch_code text, invoice_no text, sold_at timestamptz, customer text, phone9 text, seller text,
  credit_dirhams bigint, paid_dirhams bigint, last_paid_on date,
  is_usd boolean, credit_usd numeric, paid_usd numeric, usd_rate numeric, rate_day date, sale_dirhams bigint,
  rate_today numeric, rate_today_day date, notified_at timestamptz, notified_by text
)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare
  lead boolean := public.is_admin_or_supervisor(auth.uid());
  me text := public.my_branch_code();
  rt numeric; rt_day date;
begin
  if not (lead or (public.has_role(auth.uid(), 'manager') and me is not null)) then raise exception 'admins only'; end if;
  select r.rate, r.rate_day into rt, rt_day from public.usd_rate_on((now() at time zone 'Africa/Tripoli')::date) r;
  return query
  with base as (
    select a.id, a.branch_code, a.invoice_no, a.sold_at, nullif(trim(a.details->>'customer'), '') as customer,
           case when length(regexp_replace(coalesce(a.details->>'phone', ''), '\D', '', 'g')) >= 9
                then right(regexp_replace(a.details->>'phone', '\D', '', 'g'), 9) end as phone9,
           coalesce(sm.name, a.sman) as seller,
           (select sum((p->>'amount_dirhams')::bigint) from jsonb_array_elements(a.details->'payments') p where p->>'account' = 'SELL')::bigint as credit,
           coalesce((select sum(c.amount_dirhams) from credit_payments c where c.invoice_id = a.id), 0)::bigint as paid,
           (select max(c.paid_on) from credit_payments c where c.invoice_id = a.id) as last_paid_on,
           d.invoice_id is not null as is_usd, d.credit_usd, d.usd_rate, d.rate_day, d.sale_dirhams, d.notified_at,
           coalesce((select sum(coalesce(c.amount_usd, c.amount_dirhams / 1000.0 / d.usd_rate)) from credit_payments c where c.invoice_id = a.id), 0) as paid_usd,
           np.full_name as notified_by
    from amarsoft_invoices a
    left join amarsoft_salesmen sm on sm.branch_code = a.branch_code and sm.sman = a.sman
    left join credit_usd d on d.invoice_id = a.id
    left join profiles np on np.id = d.notified_by
    where a.kind = 'sale' and not a.is_deleted and a.details->'payments' @> '[{"account":"SELL"}]'
      and a.branch_code not in (select code from amarsoft_branch_map where separate)
      and (lead or a.branch_code = me)
  )
  select b.id, b.branch_code, b.invoice_no, b.sold_at, b.customer, b.phone9, b.seller,
         case when b.is_usd and rt is not null then round(b.credit_usd * rt * 1000)::bigint else b.credit end,
         case when b.is_usd and rt is not null then round(b.paid_usd * rt * 1000)::bigint else b.paid end,
         b.last_paid_on,
         b.is_usd, b.credit_usd, case when b.is_usd then round(b.paid_usd, 2) end, b.usd_rate, b.rate_day, b.sale_dirhams,
         rt, rt_day, b.notified_at, b.notified_by
  from base b
  order by b.sold_at desc;
end $$;
revoke all on function public.credit_debts() from public, anon;
grant execute on function public.credit_debts() to authenticated;

-- فواتير الآجل من 6 ديسمبر اللي وصلت قبل ما هذا يتطبّق.
select public.credit_usd_fix();

-- Watches as a full system: sales (with customer), instalment payments, returns, branch moves, price changes,
-- cost + supplier (admins only) and a live link to Amarsoft. Prices are in US dollars (price_usd); the old
-- price / promo_price columns (dinars) are no longer used. Watch sales never touch gold sales, awards or rankings.
alter table public.watches
  add column list_no text,
  add column code text,
  add column size_mm integer,
  add column condition text check (condition in ('new', 'used')),
  add column card_date date,
  add column received_on date,
  add column price_usd numeric(12, 2) check (price_usd >= 0),
  add column amarsoft_tag text,
  add column check_note text,
  add column photo_is_model boolean not null default false; -- the photo is of the model (from the web), not of this piece
create unique index watches_code_key on public.watches (upper(code)) where code is not null;

create table public.watch_costs (
  watch_id uuid primary key references public.watches(id) on delete cascade,
  cost_usd numeric(12, 2) check (cost_usd >= 0),
  supplier text,
  note text,
  updated_at timestamptz not null default now()
);
alter table public.watch_costs enable row level security;
create policy "admins only watch costs" on public.watch_costs for all to authenticated
  using (public.has_role(auth.uid(), 'admin')) with check (public.has_role(auth.uid(), 'admin'));

create table public.watch_sales (
  id uuid primary key default gen_random_uuid(),
  watch_id uuid not null references public.watches(id) on delete restrict,
  branch_id uuid references public.branches(id) on delete set null,
  sale_no integer,
  sold_on date,
  price_usd numeric(12, 2) not null check (price_usd >= 0),
  customer_name text,
  customer_phone text,
  seller text,
  amarsoft_invoice text,
  note text,
  payments_known boolean not null default true, -- false: sold before the app, nobody entered what was paid yet
  returned_on date,
  refund_usd numeric(12, 2) check (refund_usd >= 0),
  return_reason text,
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index watch_sales_one_active on public.watch_sales (watch_id) where returned_on is null;
create index watch_sales_watch_idx on public.watch_sales (watch_id);
create index watch_sales_branch_idx on public.watch_sales (branch_id);
create index watch_sales_created_by_idx on public.watch_sales (created_by);

create table public.watch_payments (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.watch_sales(id) on delete cascade,
  amount_usd numeric(12, 2) not null check (amount_usd > 0),
  amount_lyd numeric(12, 2) check (amount_lyd > 0),
  method text not null default 'cash' check (method in ('cash', 'card', 'bank', 'other')),
  paid_on date not null default (now() at time zone 'Africa/Tripoli')::date,
  note text,
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index watch_payments_sale_idx on public.watch_payments (sale_id);
create index watch_payments_created_by_idx on public.watch_payments (created_by);

-- Log of what happened to each watch. No customer, amount paid or cost here.
create table public.watch_events (
  id bigint generated always as identity primary key,
  watch_id uuid not null references public.watches(id) on delete cascade,
  kind text not null,
  detail text,
  by_user uuid default auth.uid() references public.profiles(id) on delete set null,
  at timestamptz not null default now()
);
create index watch_events_watch_idx on public.watch_events (watch_id);
create index watch_events_by_idx on public.watch_events (by_user);

-- Money and customers: admins see all, a branch manager sees their own branch. Writes go through the functions below.
alter table public.watch_sales enable row level security;
alter table public.watch_payments enable row level security;
alter table public.watch_events enable row level security;
create policy "read watch sales" on public.watch_sales for select to authenticated
  using (public.has_role(auth.uid(), 'admin')
         or (public.has_role(auth.uid(), 'manager') and branch_id = public.current_user_branch_id()));
create policy "read watch payments" on public.watch_payments for select to authenticated
  using (exists (select 1 from public.watch_sales s where s.id = sale_id)); -- watch_sales' own policy applies
create policy "read watch events" on public.watch_events for select to authenticated
  using (public.is_manager_or_admin(auth.uid()));

create or replace function public.watches_log() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into watch_events (watch_id, kind, detail) values (new.id, 'added', (select name from branches where id = new.branch_id));
    return new;
  end if;
  if new.branch_id is distinct from old.branch_id then
    insert into watch_events (watch_id, kind, detail) values (new.id, 'moved',
      coalesce((select name from branches where id = old.branch_id), 'بلا فرع') || ' ← ' || coalesce((select name from branches where id = new.branch_id), 'بلا فرع'));
  end if;
  if new.price_usd is distinct from old.price_usd then
    insert into watch_events (watch_id, kind, detail) values (new.id, 'price',
      coalesce('$' || trim_scale(old.price_usd), '—') || ' ← ' || coalesce('$' || trim_scale(new.price_usd), '—'));
  end if;
  if new.status is distinct from old.status then
    insert into watch_events (watch_id, kind) values (new.id,
      case when new.status = 'sold' then 'sold' when old.status = 'sold' then 'returned' when new.status = 'reserved' then 'reserved' else 'unreserved' end);
  end if;
  return new;
end $$;
revoke all on function public.watches_log() from public, anon, authenticated;
create trigger watches_log after insert or update on public.watches for each row execute function public.watches_log();

create or replace function public._watch_money_ok(p_branch uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(has_role(auth.uid(), 'admin')
    or (has_role(auth.uid(), 'manager') and p_branch = current_user_branch_id()), false);
$$;
revoke all on function public._watch_money_ok(uuid) from public, anon, authenticated;

create or replace function public.watch_add_payment(p_sale uuid, p_usd numeric, p_lyd numeric default null,
  p_method text default 'cash', p_paid_on date default null, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare s watch_sales; v_left numeric;
begin
  select * into s from watch_sales where id = p_sale for update;
  if s.id is null or not _watch_money_ok(s.branch_id) then raise exception 'ما عندكش صلاحية على البيعة هذي'; end if;
  if s.returned_on is not null then raise exception 'الساعة هذي رجعت، ما تنضافش دفعة'; end if;
  if coalesce(p_usd, 0) <= 0 then raise exception 'اكتب قيمة الدفعة بالدولار'; end if;
  v_left := s.price_usd - coalesce((select sum(amount_usd) from watch_payments where sale_id = p_sale), 0);
  if p_usd > v_left then raise exception 'الدفعة أكبر من الباقي ($%)', trim_scale(v_left); end if;
  insert into watch_payments (sale_id, amount_usd, amount_lyd, method, paid_on, note)
  values (p_sale, p_usd, nullif(p_lyd, 0), coalesce(p_method, 'cash'),
          coalesce(p_paid_on, (now() at time zone 'Africa/Tripoli')::date), nullif(trim(p_note), ''));
  update watch_sales set payments_known = true where id = p_sale and not payments_known;
end $$;

create or replace function public.watch_delete_payment(p_payment uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role(auth.uid(), 'admin') then raise exception 'المدير بس يمسح دفعة'; end if;
  delete from watch_payments where id = p_payment;
end $$;

create or replace function public.watch_sell(p_watch uuid, p_price_usd numeric, p_sold_on date default null,
  p_customer_name text default null, p_customer_phone text default null, p_seller text default null,
  p_invoice text default null, p_note text default null, p_paid_usd numeric default null,
  p_paid_lyd numeric default null, p_method text default 'cash') returns uuid
language plpgsql security definer set search_path = public as $$
declare w watches; v_branch uuid; v_id uuid; v_on date := coalesce(p_sold_on, (now() at time zone 'Africa/Tripoli')::date);
begin
  select * into w from watches where id = p_watch for update;
  if w.id is null then raise exception 'الساعة مش موجودة'; end if;
  v_branch := coalesce(w.branch_id, current_user_branch_id());
  if not (has_role(auth.uid(), 'admin') or _watch_money_ok(v_branch)) then raise exception 'الساعة هذي مش في فرعك'; end if;
  if exists (select 1 from watch_sales where watch_id = p_watch and returned_on is null) then raise exception 'الساعة هذي انباعت من قبل'; end if;
  if coalesce(p_price_usd, 0) <= 0 then raise exception 'اكتب سعر البيع'; end if;
  insert into watch_sales (watch_id, branch_id, sold_on, price_usd, customer_name, customer_phone, seller, amarsoft_invoice, note)
  values (p_watch, v_branch, v_on, p_price_usd, nullif(trim(p_customer_name), ''), nullif(trim(p_customer_phone), ''),
          nullif(trim(p_seller), ''), nullif(trim(p_invoice), ''), nullif(trim(p_note), ''))
  returning id into v_id;
  update watches set status = 'sold', branch_id = v_branch where id = p_watch;
  if coalesce(p_paid_usd, 0) > 0 then perform watch_add_payment(v_id, p_paid_usd, p_paid_lyd, p_method, v_on, null); end if;
  return v_id;
end $$;

create or replace function public.watch_edit_sale(p_sale uuid, p_price_usd numeric, p_sold_on date, p_customer_name text,
  p_customer_phone text, p_seller text, p_invoice text, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare s watch_sales;
begin
  select * into s from watch_sales where id = p_sale for update;
  if s.id is null or not _watch_money_ok(s.branch_id) then raise exception 'ما عندكش صلاحية على البيعة هذي'; end if;
  if coalesce(p_price_usd, 0) <= 0 then raise exception 'اكتب سعر البيع'; end if;
  if p_price_usd < coalesce((select sum(amount_usd) from watch_payments where sale_id = p_sale), 0) then
    raise exception 'السعر أقل من اللي اندفع'; end if;
  update watch_sales set price_usd = p_price_usd, sold_on = p_sold_on, customer_name = nullif(trim(p_customer_name), ''),
    customer_phone = nullif(trim(p_customer_phone), ''), seller = nullif(trim(p_seller), ''),
    amarsoft_invoice = nullif(trim(p_invoice), ''), note = nullif(trim(p_note), '')
  where id = p_sale;
end $$;

-- The customer brought the watch back: the sale stays in the history, the watch is for sale again.
create or replace function public.watch_return(p_sale uuid, p_refund_usd numeric default null, p_reason text default null,
  p_returned_on date default null) returns void
language plpgsql security definer set search_path = public as $$
declare s watch_sales; v_on date := coalesce(p_returned_on, (now() at time zone 'Africa/Tripoli')::date);
begin
  select * into s from watch_sales where id = p_sale for update;
  if s.id is null or not _watch_money_ok(s.branch_id) then raise exception 'ما عندكش صلاحية على البيعة هذي'; end if;
  if s.returned_on is not null then raise exception 'الساعة هذي مسجّلة راجعة من قبل'; end if;
  if v_on < s.sold_on then raise exception 'تاريخ الرد قبل تاريخ البيع'; end if;
  if s.payments_known and coalesce(p_refund_usd, 0) > coalesce((select sum(amount_usd) from watch_payments where sale_id = p_sale), 0) then
    raise exception 'المرجّع أكبر من اللي دفعه الزبون'; end if;
  update watch_sales set returned_on = v_on, refund_usd = p_refund_usd, return_reason = nullif(trim(p_reason), '') where id = p_sale;
  update watches set status = 'available' where id = s.watch_id;
end $$;

-- Amarsoft has no watches today. The day they get codes there, this finds them on its own: by the barcode typed on
-- the watch (amarsoft_tag), or by the watch's serial written in an invoice line's description.
create or replace function public.watches_amarsoft() returns table (watch_id uuid, source text, branch_code text, doc_no text,
  on_date date, at_time text, customer text, seller text, amount_lyd numeric, in_stock boolean)
language sql stable security definer set search_path = public as $$
  with me as (select has_role(auth.uid(), 'admin') as adm, has_role(auth.uid(), 'manager') as mgr, my_branch_code() as code),
  w as (select id, nullif(trim(amarsoft_tag), '') tag,
               case when length(regexp_replace(code, '[^A-Za-z0-9]', '', 'g')) >= 6 then upper(regexp_replace(code, '[^A-Za-z0-9]', '', 'g')) end code
        from watches),
  l as (select a.*, i->>'tag' tag, i->>'sman' line_sman, (i->>'amount_dirhams')::numeric amt,
               upper(regexp_replace(coalesce(i->>'desc', ''), '[^A-Za-z0-9]', '', 'g')) d
        from amarsoft_invoices a, jsonb_array_elements(case when jsonb_typeof(a.items) = 'array' then a.items else '[]'::jsonb end) i
        where not a.is_deleted)
  select w.id, 'stock', s.branch_code, s.tag, s.received_on, null, null, null, null, amarsoft_row_present(s)
  from w join amarsoft_stock s on s.tag = w.tag, me where me.adm or (me.mgr and s.branch_code = me.code)
  union all
  select w.id, l.kind, l.branch_code, l.invoice_no, l.invoice_date, l.invoice_time, l.details->>'customer',
         (select m.name from amarsoft_salesmen m where m.branch_code = l.branch_code and m.sman = coalesce(nullif(l.line_sman, ''), l.sman) limit 1),
         l.amt / 1000, null
  from w join l on l.tag = w.tag or (w.code is not null and length(l.d) >= 6 and position(w.code in l.d) > 0), me
  where me.adm or (me.mgr and l.branch_code = me.code);
$$;

do $$ declare f text; begin
  foreach f in array array['watch_add_payment(uuid,numeric,numeric,text,date,text)', 'watch_delete_payment(uuid)',
    'watch_sell(uuid,numeric,date,text,text,text,text,text,numeric,numeric,text)',
    'watch_edit_sale(uuid,numeric,date,text,text,text,text,text)', 'watch_return(uuid,numeric,text,date)', 'watches_amarsoft()'] loop
    execute 'revoke all on function public.' || f || ' from public, anon';
    execute 'grant execute on function public.' || f || ' to authenticated';
  end loop;
end $$;

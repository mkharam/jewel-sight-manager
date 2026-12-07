-- «بيع من التلفون» → فاتورة أمارسوفت كاملة من التلفون، والكمبيوتر يكتبها ويحفظها ويطبعها وحده.
--  * سعر لكل قطعة (items[].price_dirhams) والحد الأدنى متاع أمارسوفت:
--      الحد = الوزن × (سعر الذهب × العيار + أجور الصنع للبيع)  — نفس رسالة أمارسوفت «Rate should be more than …».
--  * سعر الذهب اليومي متاع أمارسوفت: الكمبيوتر يقراه من الشاشة ويحطه هنا (amarsoft_day_rates).
--  * الدفع المقسوم (payments) لحد 3 سطور.
--  * نتيجة الكمبيوتر على كل بيعة: انحفظت (ورقم الفاتورة) ولا وقف ويستنى الموظف (والسبب).
-- كله إضافات: ما فيش حاجة تنمسح ولا تتبدل في البيانات الموجودة.

alter table public.phone_sales add column if not exists payments jsonb;            -- [{account:'CASH'|'BANK'|'C'|'SELL', dirhams:bigint}]
alter table public.phone_sales add column if not exists sman text;                 -- كود البياع في أمارسوفت لو اختاره البياع
alter table public.phone_sales add column if not exists typer_state text;          -- 'saved' | 'needs_employee'
alter table public.phone_sales add column if not exists typer_message text;
alter table public.phone_sales add column if not exists typer_invoice_no text;
alter table public.phone_sales add column if not exists typer_at timestamptz;

-- سعر الذهب والفضة اليومي زي ما يبان في شاشة الفاتورة في أمارسوفت.
create table if not exists public.amarsoft_day_rates (
  branch_code text primary key,
  gold_rate numeric,
  silver_rate numeric,
  seen_at timestamptz not null default now(),
  seen_by uuid
);
alter table public.amarsoft_day_rates enable row level security;
revoke all on public.amarsoft_day_rates from anon, authenticated;

create or replace function public.phone_sale_set_rate(p_branch text, p_gold numeric, p_silver numeric default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.phone_sale_can_type(p_branch) then raise exception 'الفرع هذا مش متاحلك'; end if;
  if p_gold is null or p_gold <= 0 or p_gold > 100000 then raise exception 'سعر الذهب غلط'; end if;
  insert into amarsoft_day_rates (branch_code, gold_rate, silver_rate, seen_at, seen_by)
  values (p_branch, p_gold, p_silver, now(), auth.uid())
  on conflict (branch_code) do update set gold_rate = excluded.gold_rate, silver_rate = coalesce(excluded.silver_rate, amarsoft_day_rates.silver_rate),
    seen_at = now(), seen_by = auth.uid();
end $$;

-- سعر اليوم بس (توقيت طرابلس): اللي قراه الكمبيوتر، ولا من آخر فاتورة أمارسوفت اليوم في الفرع.
-- لو ما فيش حاجة اليوم: ما يرجعش حاجة (التلفون يقول «الحد الأدنى يتأكد في المحل»).
create or replace function public.phone_sale_rate(p_branch text)
returns table(gold_rate numeric, silver_rate numeric, seen_at timestamptz)
language sql stable security definer set search_path = public as $$
  select x.gold_rate, x.silver_rate, x.seen_at from (
    select r.gold_rate, r.silver_rate, r.seen_at from amarsoft_day_rates r
    where r.branch_code = p_branch
      and (r.seen_at at time zone 'Africa/Tripoli')::date = (now() at time zone 'Africa/Tripoli')::date
    union all
    select (a.details->>'gold_rate')::numeric, (a.details->>'silver_rate')::numeric, a.first_seen_at from amarsoft_invoices a
    where a.branch_code = p_branch and a.kind = 'sale' and not a.is_deleted
      and a.invoice_date = (now() at time zone 'Africa/Tripoli')::date
      and coalesce((a.details->>'gold_rate')::numeric, 0) > 0
  ) x
  where auth.uid() is not null and (p_branch = public.my_branch_code() or public.is_admin_or_supervisor(auth.uid()))
  order by x.seen_at desc
  limit 1
$$;

-- المخزون: نفس القديم + العيار وأجور الصنع (للحد الأدنى). النوع يتبدل، فلازم drop.
drop function if exists public.phone_sale_stock(text);
create function public.phone_sale_stock(p_branch text)
returns table(tag text, type_name text, karat text, grams numeric, purity numeric, making_sale_rate numeric)
language sql stable security definer set search_path = public as $$
  select s.tag, s.type_name, s.karat, coalesce(nullif(s.grams, 0), s.grams_in), s.purity, s.making_sale_rate
  from amarsoft_stock s
  where s.branch_code = p_branch and s.in_stock
    and auth.uid() is not null
    and (p_branch = public.my_branch_code() or public.is_admin_or_supervisor(auth.uid()))
  order by s.tag
$$;
grant execute on function public.phone_sale_stock(text) to authenticated;

-- نتيجة الكمبيوتر. 'saved' = انحفظت في أمارسوفت (والمطابقة تأكدها لما توصل المزامنة).
create or replace function public.phone_sale_typer_result(p_id uuid, p_state text, p_message text default null, p_invoice_no text default null)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_branch text; n int;
begin
  if p_state not in ('saved', 'needs_employee') then raise exception 'حالة غلط'; end if;
  select branch_code into v_branch from phone_sales where id = p_id and status <> 'cancelled';
  if v_branch is null then return false; end if;
  if not public.phone_sale_can_type(v_branch) then raise exception 'الفرع هذا مش متاحلك'; end if;
  update phone_sales set typer_state = p_state, typer_message = left(p_message, 500), typer_invoice_no = left(p_invoice_no, 30),
    typer_at = now(),
    typed_at = case when p_state = 'saved' then coalesce(typed_at, now()) else typed_at end,
    typed_by = case when p_state = 'saved' then coalesce(typed_by, auth.uid()) else typed_by end
  where id = p_id;
  get diagnostics n = row_count;
  return n > 0;
end $$;
grant execute on function public.phone_sale_typer_result(uuid, text, text, text) to authenticated;
grant execute on function public.phone_sale_set_rate(text, numeric, numeric) to authenticated;
grant execute on function public.phone_sale_rate(text) to authenticated;

-- الطابور متاع الكمبيوتر: نفس القديم + سعر كل قطعة، الدفع سطور جاهزة، البياع المختار، ونتيجة الكمبيوتر.
create or replace function public.phone_sale_feed(p_branch text default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_branch text := coalesce(nullif(p_branch, ''), public.my_branch_code());
begin
  if not public.phone_sale_can_type(v_branch) then raise exception 'الفرع هذا مش متاحلك'; end if;
  return jsonb_build_object(
    'branch', v_branch,
    'user', (select full_name from profiles where id = auth.uid()),
    'now', to_char(now() at time zone 'Africa/Tripoli', 'YYYY-MM-DD HH24:MI:SS'),
    'salesmen', coalesce((select jsonb_agg(jsonb_build_object('code', s.sman, 'name', s.name, 'shared', s.shared) order by s.sman)
                          from amarsoft_salesmen s where s.branch_code = v_branch and s.is_active), '[]'::jsonb),
    'sales', coalesce((
      select jsonb_agg(x.j order by x.created_at)
      from (
        select p.created_at, jsonb_build_object(
          'id', p.id,
          'at', to_char(p.created_at at time zone 'Africa/Tripoli', 'YYYY-MM-DD HH24:MI'),
          'seller', pr.full_name,
          'sman', coalesce(p.sman, sm.m->>'sman'),
          'sman_name', coalesce((select s.name from amarsoft_salesmen s where s.branch_code = p.branch_code and s.sman = p.sman), sm.m->>'name'),
          'customer_name', p.customer_name,
          'customer_phone', p.customer_phone,
          'guest_code', g.guest_code, 'guest_name', g.name,
          'items', (select jsonb_agg(jsonb_build_object(
                        'tag', e->>'tag', 'type_name', e->>'type_name', 'karat', e->>'karat', 'grams', (e->>'grams')::numeric,
                        'price_ld', round((e->>'price_dirhams')::numeric / 1000.0, 3),
                        'floor_ld', round((e->>'floor_dirhams')::numeric / 1000.0, 3)) order by o)
                    from jsonb_array_elements(p.items) with ordinality as t(e, o)),
          'gross_ld', round(p.gross_dirhams / 1000.0, 3),
          'loyalty_pct', p.loyalty_pct,
          'discount_ld', round((p.gross_dirhams - p.agreed_dirhams) / 1000.0, 3),
          'net_ld', round(p.agreed_dirhams / 1000.0, 3),
          'payment', p.payment,
          'amarsoft_payment', case p.payment when 'cash' then 'CASH' when 'transfer' then 'BANK' when 'card' then 'C' when 'split' then null else 'SELL' end,
          'paid_ld', round(p.paid_dirhams / 1000.0, 3),
          'credit_ld', case when p.payment = 'credit' and p.agreed_dirhams is not null
                            then round((p.agreed_dirhams - coalesce(p.paid_dirhams, 0)) / 1000.0, 3) end,
          'payments', case
            when p.payments is not null then (select jsonb_agg(jsonb_build_object('account', q->>'account', 'amount_ld', round((q->>'dirhams')::numeric / 1000.0, 3)) order by o)
                                              from jsonb_array_elements(p.payments) with ordinality as u(q, o))
            when p.agreed_dirhams is null then '[]'::jsonb
            when p.payment = 'credit' and coalesce(p.paid_dirhams, 0) > 0 then jsonb_build_array(
              jsonb_build_object('account', 'CASH', 'amount_ld', round(p.paid_dirhams / 1000.0, 3)),
              jsonb_build_object('account', 'SELL', 'amount_ld', round((p.agreed_dirhams - p.paid_dirhams) / 1000.0, 3)))
            else jsonb_build_array(jsonb_build_object('account',
              case p.payment when 'cash' then 'CASH' when 'transfer' then 'BANK' when 'card' then 'C' else 'SELL' end,
              'amount_ld', round(p.agreed_dirhams / 1000.0, 3)))
          end,
          'note', p.note,
          'typed_at', to_char(p.typed_at at time zone 'Africa/Tripoli', 'YYYY-MM-DD HH24:MI'),
          'typer_state', p.typer_state,
          'typer_message', p.typer_message
        ) j
        from phone_sales p
        left join profiles pr on pr.id = p.created_by
        left join lateral (
          select coalesce(
            (select jsonb_build_object('sman', s.sman, 'name', s.name) from amarsoft_salesmen s
             where s.branch_code = p.branch_code and s.is_active and s.profile_id = p.created_by limit 1),
            (select case when count(*) = 1 then jsonb_build_object('sman', min(s.sman), 'name', min(s.name)) end
             from amarsoft_salesmen s
             where s.branch_code = p.branch_code and s.is_active and not s.shared and s.profile_id is null and pr.full_name is not null
               and public.ar_norm(replace(s.name, ' ', '')) like public.ar_norm(replace(pr.full_name, ' ', '')) || '%')
          ) m
        ) sm on true
        left join lateral (
          select l.guest_code, l.name from amarsoft_customer_links l
          where l.branch_code = p.branch_code and length(regexp_replace(coalesce(p.customer_phone, ''), '\D', '', 'g')) >= 9
            and right(regexp_replace(coalesce(l.phone, ''), '\D', '', 'g'), 9) = right(regexp_replace(p.customer_phone, '\D', '', 'g'), 9)
          order by l.updated_at desc nulls last
          limit 1
        ) g on true
        where p.branch_code = v_branch and p.status = 'waiting' and p.created_at > now() - interval '2 days'
          and p.typer_state is distinct from 'saved'
      ) x
    ), '[]'::jsonb)
  );
end $$;

-- «تسجيلات اليوم» ترجع زادة نتيجة الكمبيوتر والبياع. النوع يتبدل، فلازم drop.
drop function if exists public.phone_sales_list(date, text);
create function public.phone_sales_list(p_from date default null, p_branch text default null)
returns table(id uuid, branch_code text, created_at timestamptz, created_by uuid, seller text, customer_name text, customer_phone text,
  payment text, agreed_dirhams bigint, note text, items jsonb, status text, issues jsonb, matched_at timestamptz,
  invoice_id bigint, invoice_no text, invoice_net bigint, invoice_sman text, invoice_customer text, invoice_seen_at timestamptz,
  gross_dirhams bigint, loyalty_pct numeric, paid_dirhams bigint, typed_at timestamptz,
  payments jsonb, sman text, typer_state text, typer_message text, typer_invoice_no text, typer_at timestamptz)
language sql stable security definer set search_path = public as $$
  select p.id, p.branch_code, p.created_at, p.created_by, pr.full_name,
         p.customer_name, p.customer_phone, p.payment, p.agreed_dirhams, p.note, p.items,
         p.status, p.issues, p.matched_at,
         a.id, a.invoice_no, a.net_dirhams::bigint, coalesce(s.name, a.sman), nullif(trim(a.details->>'customer'), ''), a.first_seen_at,
         p.gross_dirhams, p.loyalty_pct, p.paid_dirhams, p.typed_at,
         p.payments, p.sman, p.typer_state, p.typer_message, p.typer_invoice_no, p.typer_at
  from phone_sales p
  left join amarsoft_invoices a on a.id = p.invoice_id
  left join profiles pr on pr.id = p.created_by
  left join amarsoft_salesmen s on s.branch_code = a.branch_code and s.sman = a.sman
  where p.created_at >= (coalesce(p_from, (now() at time zone 'Africa/Tripoli')::date)::timestamp at time zone 'Africa/Tripoli')
    and (p_branch is null or p.branch_code = p_branch)
    and (
      p.created_by = auth.uid() or public.is_admin_or_supervisor(auth.uid())
      or (public.has_role(auth.uid(), 'manager') and p.branch_code = public.my_branch_code())
    )
  order by p.created_at desc
  limit 300
$$;
grant execute on function public.phone_sales_list(date, text) to authenticated;

-- الفاتورة للطباعة من التلفون: بيعة وحدة بنفس صلاحيات «تسجيلات اليوم»، ومعاها فاتورة أمارسوفت لو انربطت.
create or replace function public.phone_sale_invoice(p_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'sale', to_jsonb(p) - 'cancelled_by',
    'seller', pr.full_name,
    'sman_name', coalesce((select s.name from amarsoft_salesmen s where s.branch_code = p.branch_code and s.sman = coalesce(a.sman, p.sman)), coalesce(a.sman, p.sman)),
    'invoice', case when a.id is null then null else jsonb_build_object(
      'invoice_no', a.invoice_no, 'invoice_date', a.invoice_date, 'invoice_time', a.invoice_time, 'net_dirhams', a.net_dirhams,
      'items', a.items, 'details', a.details) end
  )
  from phone_sales p
  left join profiles pr on pr.id = p.created_by
  left join amarsoft_invoices a on a.id = p.invoice_id and not a.is_deleted
  where p.id = p_id and auth.uid() is not null
    and (
      p.created_by = auth.uid() or public.is_admin_or_supervisor(auth.uid())
      or (public.has_role(auth.uid(), 'manager') and p.branch_code = public.my_branch_code())
      or (p.branch_code = public.my_branch_code())
    )
$$;
grant execute on function public.phone_sale_invoice(uuid) to authenticated;

-- الدفع «مقسوم» (سطور payments). القيم المسموحة، والبياع ما يقدرش يسجّل نتيجة كمبيوتر من عنده.
alter table public.phone_sales drop constraint if exists phone_sales_payment_check;
alter table public.phone_sales add constraint phone_sales_payment_check check (payment = any (array['cash', 'transfer', 'card', 'credit', 'split']));
alter table public.phone_sales drop constraint if exists phone_sales_typer_state_check;
alter table public.phone_sales add constraint phone_sales_typer_state_check check (typer_state is null or typer_state in ('saved', 'needs_employee'));
alter table public.phone_sales drop constraint if exists phone_sales_payments_check;
alter table public.phone_sales add constraint phone_sales_payments_check check (
  payments is null or (jsonb_typeof(payments) = 'array' and jsonb_array_length(payments) between 1 and 5));
alter table public.phone_sales drop constraint if exists phone_sales_sman_check;
alter table public.phone_sales add constraint phone_sales_sman_check check (sman is null or sman ~ '^\d{2}$');

drop policy if exists "phone sales insert" on public.phone_sales;
create policy "phone sales insert" on public.phone_sales for insert to authenticated with check (
  created_by = auth.uid() and (branch_code = public.my_branch_code() or public.is_admin_or_supervisor(auth.uid()))
  and status = 'waiting' and invoice_id is null and matched_at is null and issues = '[]'::jsonb
  and cancelled_at is null and cancelled_by is null
  and typer_state is null and typer_message is null and typer_invoice_no is null and typer_at is null
);

-- المطابقة: البيعة «آجل» لو الدفع آجل، ولا الدفع مقسوم وفيه سطر SELL.
do $do$
declare d text := pg_get_functiondef('public.phone_sales_match(uuid[])'::regprocedure);
declare old text := $o$if (ps.payment = 'credit') <> v_has_credit then$o$;
begin
  if position(old in d) = 0 then raise exception 'phone_sales_match: النص المتوقع مش موجود'; end if;
  d := replace(d, old, $n$if (ps.payment = 'credit' or coalesce(ps.payments @> '[{"account":"SELL"}]'::jsonb, false)) <> v_has_credit then$n$);
  execute d;
end $do$;

-- بياعين الفرع للتلفون، و«mine» = البياع اللي يطابق الحساب (نفس منطق الطابور: مربوط بالحساب، ولا الاسم يبدا بيه).
create or replace function public.phone_sale_salesmen(p_branch text)
returns table(code text, name text, shared boolean, mine boolean)
language sql stable security definer set search_path = public as $$
  with me as (select full_name from profiles where id = auth.uid()),
  guess as (
    select coalesce(
      (select s.sman from amarsoft_salesmen s where s.branch_code = p_branch and s.is_active and s.profile_id = auth.uid() limit 1),
      (select case when count(*) = 1 then min(s.sman) end from amarsoft_salesmen s, me
       where s.branch_code = p_branch and s.is_active and not s.shared and s.profile_id is null and me.full_name is not null
         and public.ar_norm(replace(s.name, ' ', '')) like public.ar_norm(replace(me.full_name, ' ', '')) || '%')
    ) as sman
  )
  select s.sman, s.name, s.shared, s.sman = (select sman from guess)
  from amarsoft_salesmen s
  where s.branch_code = p_branch and s.is_active and auth.uid() is not null
    and (p_branch = public.my_branch_code() or public.is_admin_or_supervisor(auth.uid()))
  order by s.sman
$$;
grant execute on function public.phone_sale_salesmen(text) to authenticated;

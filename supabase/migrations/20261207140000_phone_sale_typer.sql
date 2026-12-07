-- «كاتب الفواتير» في كمبيوتر المحل: برنامج صغير على الكمبيوتر اللي يطبع في الفرع يجيب بيعات التلفون اللي تستنى،
-- ولما الموظف يضغط على وحدة يكتبها في شاشة فاتورة أمارسوفت (والموظف يراجع ويحفظ ويطبع). البرنامج يكتب في أمارسوفت
-- عن طريق الشاشة بس — ما يلمسش ملفاته.
-- الكمبيوتر يدخل بمفتاح خاص بيه (مش حساب موظف): الإدارة تطلّعه من صفحة «بيع من التلفون» ويبان مرة وحدة، ويتحفظ
-- هنا بصمته (sha256) بس. المفتاح يجيب بيعات فرعه بس، ويقدر يتلغى.

alter table public.phone_sales
  add column if not exists typed_at timestamptz,
  add column if not exists typed_device uuid;

create table if not exists public.phone_sale_devices (
  id uuid primary key default gen_random_uuid(),
  branch_code text not null references public.amarsoft_branch_map(code),
  name text not null,
  key_hash text not null unique,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);
alter table public.phone_sale_devices enable row level security;
-- ما فيش سياسات: الجدول يتقرا ويتكتب من الدوال تحت بس.
revoke all on public.phone_sale_devices from anon, authenticated;

-- الإدارة تطلّع مفتاح لكمبيوتر فرع. يرجع المفتاح نفسه مرة وحدة.
create or replace function public.phone_sale_device_create(p_branch text, p_name text)
returns text language plpgsql security definer set search_path = public as $$
declare v_key text;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'مفتاح كمبيوتر المحل للإدارة بس'; end if;
  if not exists (select 1 from amarsoft_branch_map where code = p_branch) then raise exception 'الفرع غلط'; end if;
  v_key := 'psd_' || encode(extensions.gen_random_bytes(24), 'hex');
  insert into phone_sale_devices (branch_code, name, key_hash)
  values (p_branch, coalesce(nullif(trim(p_name), ''), 'كمبيوتر المحل'), encode(extensions.digest(v_key, 'sha256'), 'hex'));
  return v_key;
end $$;

create or replace function public.phone_sale_devices_list()
returns table(id uuid, branch_code text, name text, created_at timestamptz, last_used_at timestamptz, revoked_at timestamptz)
language sql stable security definer set search_path = public as $$
  select d.id, d.branch_code, d.name, d.created_at, d.last_used_at, d.revoked_at
  from phone_sale_devices d
  where public.has_role(auth.uid(), 'admin')
  order by d.revoked_at nulls first, d.created_at desc
$$;

create or replace function public.phone_sale_device_revoke(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'للإدارة بس'; end if;
  update phone_sale_devices set revoked_at = now() where id = p_id and revoked_at is null;
end $$;

-- الكمبيوتر بمفتاحه (من phone-sale-feed، بصلاحية السيرفر): بيعات فرعه اللي لسه ما انربطتش بفاتورة (آخر يومين)،
-- بكل اللي ينكتب في فاتورة أمارسوفت: البياع (رقمه في أمارسوفت)، الزبون (ورقمه في أمارسوفت لو مسجّل)، الباركود،
-- القيمة، الخصم، الصافي، والدفع بحسابات أمارسوفت. المبالغ بالدينار.
create or replace function public.phone_sale_feed(p_key_hash text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare d public.phone_sale_devices%rowtype;
begin
  select * into d from phone_sale_devices where key_hash = p_key_hash and revoked_at is null;
  if d.id is null then raise exception 'bad key'; end if;
  update phone_sale_devices set last_used_at = now() where id = d.id;
  return jsonb_build_object(
    'branch', d.branch_code,
    'device', d.name,
    'now', to_char(now() at time zone 'Africa/Tripoli', 'YYYY-MM-DD HH24:MI:SS'),
    'salesmen', coalesce((select jsonb_agg(jsonb_build_object('code', s.sman, 'name', s.name, 'shared', s.shared) order by s.sman)
                          from amarsoft_salesmen s where s.branch_code = d.branch_code and s.is_active), '[]'::jsonb),
    'sales', coalesce((
      select jsonb_agg(x.j order by x.created_at)
      from (
        select p.created_at, jsonb_build_object(
          'id', p.id,
          'at', to_char(p.created_at at time zone 'Africa/Tripoli', 'YYYY-MM-DD HH24:MI'),
          'seller', pr.full_name,
          'sman', sm.m->>'sman', 'sman_name', sm.m->>'name',
          'customer_name', p.customer_name,
          'customer_phone', p.customer_phone,
          'guest_code', g.guest_code, 'guest_name', g.name,
          'items', (select jsonb_agg(jsonb_build_object('tag', e->>'tag', 'type_name', e->>'type_name', 'karat', e->>'karat',
                                                         'grams', (e->>'grams')::numeric) order by o)
                    from jsonb_array_elements(p.items) with ordinality as t(e, o)),
          'gross_ld', round(p.gross_dirhams / 1000.0, 3),
          'loyalty_pct', p.loyalty_pct,
          'discount_ld', round((p.gross_dirhams - p.agreed_dirhams) / 1000.0, 3),
          'net_ld', round(p.agreed_dirhams / 1000.0, 3),
          'payment', p.payment,
          'amarsoft_payment', case p.payment when 'cash' then 'CASH' when 'transfer' then 'BANK' when 'card' then 'C' else 'SELL' end,
          'paid_ld', round(p.paid_dirhams / 1000.0, 3),
          'credit_ld', case when p.payment = 'credit' and p.agreed_dirhams is not null
                            then round((p.agreed_dirhams - coalesce(p.paid_dirhams, 0)) / 1000.0, 3) end,
          'note', p.note,
          'typed_at', to_char(p.typed_at at time zone 'Africa/Tripoli', 'YYYY-MM-DD HH24:MI')
        ) j
        from phone_sales p
        left join profiles pr on pr.id = p.created_by
        -- البياع في أمارسوفت: المربوط بحسابه، وإلا اللي اسمه يبدا باسمه (لو واحد بس — غير هكي يختاره الموظف).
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
        -- الزبون في أمارسوفت (رقمه في قائمة الزباين متاع الفرع) برقم تليفونه.
        left join lateral (
          select l.guest_code, l.name from amarsoft_customer_links l
          where l.branch_code = p.branch_code and length(regexp_replace(coalesce(p.customer_phone, ''), '\D', '', 'g')) >= 9
            and right(regexp_replace(coalesce(l.phone, ''), '\D', '', 'g'), 9) = right(regexp_replace(p.customer_phone, '\D', '', 'g'), 9)
          order by l.updated_at desc nulls last
          limit 1
        ) g on true
        where p.branch_code = d.branch_code and p.status = 'waiting' and p.created_at > now() - interval '2 days'
      ) x
    ), '[]'::jsonb)
  );
end $$;

-- الكمبيوتر كتب البيعة في أمارسوفت (ولا يرجّعها لو الموظف ما حفظهاش: p_undo).
create or replace function public.phone_sale_mark_typed(p_key_hash text, p_id uuid, p_undo boolean default false)
returns boolean language plpgsql security definer set search_path = public as $$
declare d public.phone_sale_devices%rowtype; n int;
begin
  select * into d from phone_sale_devices where key_hash = p_key_hash and revoked_at is null;
  if d.id is null then raise exception 'bad key'; end if;
  update phone_sales set typed_at = case when p_undo then null else now() end, typed_device = case when p_undo then null else d.id end
  where id = p_id and branch_code = d.branch_code and status <> 'cancelled';
  get diagnostics n = row_count;
  return n > 0;
end $$;

-- القائمة في الصفحة: زادة متى انكتبت في أمارسوفت من كمبيوتر المحل.
drop function if exists public.phone_sales_list(date, text);
create function public.phone_sales_list(p_from date default null, p_branch text default null)
returns table(
  id uuid, branch_code text, created_at timestamptz, created_by uuid, seller text,
  customer_name text, customer_phone text, payment text, agreed_dirhams bigint, note text, items jsonb,
  status text, issues jsonb, matched_at timestamptz,
  invoice_id bigint, invoice_no text, invoice_net bigint, invoice_sman text, invoice_customer text, invoice_seen_at timestamptz,
  gross_dirhams bigint, loyalty_pct numeric, paid_dirhams bigint, typed_at timestamptz
)
language sql stable security definer set search_path = public as $$
  select p.id, p.branch_code, p.created_at, p.created_by, pr.full_name,
         p.customer_name, p.customer_phone, p.payment, p.agreed_dirhams, p.note, p.items,
         p.status, p.issues, p.matched_at,
         a.id, a.invoice_no, a.net_dirhams::bigint, coalesce(s.name, a.sman), nullif(trim(a.details->>'customer'), ''), a.first_seen_at,
         p.gross_dirhams, p.loyalty_pct, p.paid_dirhams, p.typed_at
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

revoke execute on function public.phone_sale_device_create(text, text) from public, anon;
grant execute on function public.phone_sale_device_create(text, text) to authenticated;
revoke execute on function public.phone_sale_devices_list() from public, anon;
grant execute on function public.phone_sale_devices_list() to authenticated;
revoke execute on function public.phone_sale_device_revoke(uuid) from public, anon;
grant execute on function public.phone_sale_device_revoke(uuid) to authenticated;
revoke execute on function public.phone_sale_feed(text) from public, anon, authenticated;
revoke execute on function public.phone_sale_mark_typed(text, uuid, boolean) from public, anon, authenticated;
revoke execute on function public.phone_sales_list(date, text) from public, anon;
grant execute on function public.phone_sales_list(date, text) to authenticated;

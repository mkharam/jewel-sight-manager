-- «كاتب الفواتير» بلا مفاتيح: كمبيوتر المحل يدخل بحساب البرنامج العادي (نفس اسم المستخدم وكلمة السر متاع
-- الموظف)، ويجيب بيعات فرعه بس — زي ما يشوفها في البرنامج. الإدارة والمشرفين أي فرع.
-- يلغي مفاتيح الكمبيوتر (phone_sale_devices) والدوال متاعها.

drop function if exists public.phone_sale_device_create(text, text);
drop function if exists public.phone_sale_devices_list();
drop function if exists public.phone_sale_device_revoke(uuid);
drop function if exists public.phone_sale_feed(text);
drop function if exists public.phone_sale_mark_typed(text, uuid, boolean);
drop table if exists public.phone_sale_devices;

alter table public.phone_sales drop column if exists typed_device;
alter table public.phone_sales add column if not exists typed_by uuid;

-- الحساب يقدر يكتب فواتير الفرع هذا: من الفرع نفسه، ولا إدارة/مشرف.
create or replace function public.phone_sale_can_type(p_branch text)
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and p_branch is not null
    and (public.is_admin_or_supervisor(auth.uid()) or public.my_branch_code() = p_branch)
$$;

-- بيعات الفرع اللي لسه ما انربطتش بفاتورة (آخر يومين)، بكل اللي ينكتب في فاتورة أمارسوفت. المبالغ بالدينار.
-- p_branch فاضي = فرع الحساب.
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
        where p.branch_code = v_branch and p.status = 'waiting' and p.created_at > now() - interval '2 days'
      ) x
    ), '[]'::jsonb)
  );
end $$;

-- الكمبيوتر كتب البيعة في أمارسوفت (ولا يرجّعها لو الموظف ما حفظهاش: p_undo).
create or replace function public.phone_sale_mark_typed(p_id uuid, p_undo boolean default false)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_branch text; n int;
begin
  select branch_code into v_branch from phone_sales where id = p_id and status <> 'cancelled';
  if v_branch is null then return false; end if;
  if not public.phone_sale_can_type(v_branch) then raise exception 'الفرع هذا مش متاحلك'; end if;
  update phone_sales set typed_at = case when p_undo then null else now() end, typed_by = case when p_undo then null else auth.uid() end
  where id = p_id;
  get diagnostics n = row_count;
  return n > 0;
end $$;

revoke execute on function public.phone_sale_can_type(text) from public, anon;
grant execute on function public.phone_sale_can_type(text) to authenticated;
revoke execute on function public.phone_sale_feed(text) from public, anon;
grant execute on function public.phone_sale_feed(text) to authenticated;
revoke execute on function public.phone_sale_mark_typed(uuid, boolean) from public, anon;
grant execute on function public.phone_sale_mark_typed(uuid, boolean) to authenticated;

-- «بيع من التلفون» قبل التجربة في المحل:
-- 1) الفاتورة اللي تدخل أمارسوفت متأخرة تنربط: الجرابة تدخّل فواتيرها بعد أيام (فواتير 1 و2 ديسمبر دخلت
--    يوم 6) بتاريخ يوم البيع. كان الربط يستنى الفاتورة يوم واحد بس من التسجيل، وتسجيلات آخر 3 أيام بس.
--    توا: فاتورة فيها باركود من البيعة، شافتها المزامنة لين 7 أيام بعد التسجيل؛ وبلا باركود (بالسعر)
--    لو تاريخها نفس يوم البيع. التسجيلات من آخر 10 أيام.
-- 2) الآجل: أمارسوفت في الجرابة يكتبه «CRE» (مش «SELL»)، فكان يطلع فرق آجل غلط.
-- 3) خصم الولاء: التلفون يحسب الخصم من رقم الزبون (نفس صفحة «خصم الزبون»)، ويتسجّل قيمة الفاتورة قبل
--    الخصم ونسبته. لو الخصم ما تكتبش في أمارسوفت يطلع فرق «الخصم» بدل «السعر».

alter table public.phone_sales
  add column if not exists gross_dirhams bigint check (gross_dirhams is null or gross_dirhams >= 0),
  add column if not exists loyalty_pct numeric check (loyalty_pct is null or (loyalty_pct >= 0 and loyalty_pct <= 50));
-- الربط يدوّر على فواتير الفرع بوقت وصولها.
create index if not exists amarsoft_invoices_branch_seen on public.amarsoft_invoices (branch_code, first_seen_at);

create or replace function public.phone_sales_match(p_ids uuid[] default null)
returns integer language plpgsql security definer set search_path = public as $$
declare
  ps public.phone_sales%rowtype;
  inv public.amarsoft_invoices%rowtype;
  v_tags text[];
  v_inv_tags text[];
  v_missing text[];
  v_extra text[];
  v_untagged int;
  v_app_untagged int;
  v_issues jsonb;
  v_status text;
  v_app_phone text;
  v_inv_phone text;
  v_has_credit boolean;
  v_disc_due bigint;
  v_inv_disc bigint;
  v_day date;
  v_changed int := 0;
begin
  for ps in
    select * from phone_sales p
    where p.status <> 'cancelled' and p.created_at > now() - interval '10 days'
      and (p_ids is null or p.id = any(p_ids))
    order by p.created_at
    for update skip locked
  loop
    v_tags := array(select distinct sale_tag_key(e->>'tag') from jsonb_array_elements(ps.items) e
                    where sale_tag_key(e->>'tag') is not null);
    select count(*) into v_app_untagged from jsonb_array_elements(ps.items) e where sale_tag_key(e->>'tag') is null;
    v_day := (ps.created_at at time zone 'Africa/Tripoli')::date;
    inv := null;
    if ps.invoice_id is not null then
      select a.* into inv from amarsoft_invoices a where a.id = ps.invoice_id and not a.is_deleted;
    end if;
    if inv.id is null then
      select a.* into inv from amarsoft_invoices a
      where a.kind = 'sale' and not a.is_deleted and a.branch_code = ps.branch_code
        and a.first_seen_at between ps.created_at - interval '2 hours' and ps.created_at + interval '7 days'
        and not exists (select 1 from phone_sales o where o.invoice_id = a.id and o.id <> ps.id)
        and (
          exists (select 1 from jsonb_array_elements(a.items) it where sale_tag_key(it->>'tag') = any(v_tags))
          or (cardinality(v_tags) = 0 and ps.agreed_dirhams is not null and abs(a.net_dirhams - ps.agreed_dirhams) < 1000
              and (a.first_seen_at between ps.created_at - interval '30 minutes' and ps.created_at + interval '3 hours'
                   or a.invoice_date = v_day)
              and exists (select 1 from jsonb_array_elements(a.items) it where sale_tag_key(it->>'tag') is null))
        )
      order by (select count(*) from jsonb_array_elements(a.items) it where sale_tag_key(it->>'tag') = any(v_tags)) desc,
               (a.invoice_date = v_day) desc,
               abs(extract(epoch from a.first_seen_at - ps.created_at))
      limit 1;
    end if;

    if inv.id is null then
      v_status := 'waiting';
      v_issues := '[]'::jsonb;
    else
      v_inv_tags := array(select sale_tag_key(it->>'tag') from jsonb_array_elements(inv.items) it
                          where sale_tag_key(it->>'tag') is not null);
      select count(*) into v_untagged from jsonb_array_elements(inv.items) it where sale_tag_key(it->>'tag') is null;
      v_missing := array(select t from unnest(v_tags) t where not t = any(v_inv_tags));
      v_extra := array(select distinct t from unnest(v_inv_tags) t where not t = any(v_tags));
      v_issues := '[]'::jsonb;
      if cardinality(v_missing) > 0 then
        v_issues := v_issues || jsonb_build_object('kind', 'not_in_invoice', 'tags', to_jsonb(v_missing));
      end if;
      if cardinality(v_extra) > 0 then
        v_issues := v_issues || jsonb_build_object('kind', 'undocumented', 'tags', to_jsonb(v_extra));
      end if;
      if v_untagged <> v_app_untagged then
        v_issues := v_issues || jsonb_build_object('kind', 'untagged', 'app', v_app_untagged, 'invoice', v_untagged);
      end if;
      v_app_phone := right(regexp_replace(coalesce(ps.customer_phone, ''), '\D', '', 'g'), 9);
      v_inv_phone := right(regexp_replace(coalesce(inv.details->>'phone', ''), '\D', '', 'g'), 9);
      if length(v_app_phone) = 9 and length(v_inv_phone) < 9 then
        v_issues := v_issues || jsonb_build_object('kind', 'phone_missing', 'app', '0' || v_app_phone);
      elsif length(v_app_phone) = 9 and v_app_phone <> v_inv_phone then
        v_issues := v_issues || jsonb_build_object('kind', 'phone', 'app', '0' || v_app_phone, 'invoice', '0' || v_inv_phone);
      end if;
      -- السعر: agreed_dirhams = اللي يدفعه الزبون (بعد خصم الولاء)، يتقارن بصافي الفاتورة. لو الصافي = القيمة قبل
      -- الخصم، يعني خصم الولاء ما تكتبش في أمارسوفت → فرق «الخصم» (مش «السعر»). الخصم بأي طريقة (خانة الخصم
      -- ولا سعر الغرام) مقبول طالما الصافي صح.
      if ps.agreed_dirhams is not null and abs(ps.agreed_dirhams - coalesce(inv.net_dirhams, 0)) >= 1000 then
        v_disc_due := coalesce(ps.gross_dirhams - ps.agreed_dirhams, 0);
        v_inv_disc := coalesce(nullif(inv.details->>'discount_dirhams', '')::numeric::bigint, 0);
        if coalesce(ps.loyalty_pct, 0) > 0 and v_disc_due >= 1000 and abs(ps.gross_dirhams - coalesce(inv.net_dirhams, 0)) < 1000 then
          v_issues := v_issues || jsonb_build_object('kind', 'discount', 'pct', ps.loyalty_pct, 'app', v_disc_due, 'invoice', v_inv_disc);
        else
          v_issues := v_issues || jsonb_build_object('kind', 'price', 'app', ps.agreed_dirhams, 'invoice', inv.net_dirhams);
        end if;
      end if;
      -- الآجل: «SELL» في أمارسوفت الجديد، و«CRE» في النسخ القديمة (الجرابة لسه عليها).
      v_has_credit := exists (select 1 from jsonb_array_elements(coalesce(inv.details->'payments', '[]'::jsonb)) p
                              where upper(p->>'account') in ('SELL', 'CRE', 'CREDIT'));
      if (ps.payment = 'credit') <> v_has_credit then
        v_issues := v_issues || jsonb_build_object('kind', 'credit', 'app', ps.payment = 'credit', 'invoice', v_has_credit);
      end if;
      v_status := case when jsonb_array_length(v_issues) = 0 then 'matched' else 'mismatch' end;
    end if;

    if ps.invoice_id is distinct from inv.id or ps.status <> v_status or ps.issues <> v_issues then
      update phone_sales set
        invoice_id = inv.id, status = v_status, issues = v_issues,
        matched_at = case when inv.id is null then null
                          when ps.invoice_id is distinct from inv.id then now() else ps.matched_at end
      where id = ps.id;
      v_changed := v_changed + 1;
    end if;
  end loop;
  return v_changed;
end $$;

create or replace function public.amarsoft_invoices_phone_sales()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (
    select 1 from new_rows n join phone_sales p on p.branch_code = n.branch_code
    where p.status <> 'cancelled' and p.created_at > now() - interval '10 days'
  ) then
    begin
      perform public.phone_sales_match();
    exception when others then
      raise warning 'phone_sales_match: %', sqlerrm;
    end;
  end if;
  return null;
end $$;

-- القائمة مع قيمة الفاتورة قبل الخصم ونسبة خصم الولاء (الأعمدة الجديدة).
drop function if exists public.phone_sales_list(date, text);
create function public.phone_sales_list(p_from date default null, p_branch text default null)
returns table(
  id uuid, branch_code text, created_at timestamptz, created_by uuid, seller text,
  customer_name text, customer_phone text, payment text, agreed_dirhams bigint, note text, items jsonb,
  status text, issues jsonb, matched_at timestamptz,
  invoice_id bigint, invoice_no text, invoice_net bigint, invoice_sman text, invoice_customer text, invoice_seen_at timestamptz,
  gross_dirhams bigint, loyalty_pct numeric
)
language sql stable security definer set search_path = public as $$
  select p.id, p.branch_code, p.created_at, p.created_by, pr.full_name,
         p.customer_name, p.customer_phone, p.payment, p.agreed_dirhams, p.note, p.items,
         p.status, p.issues, p.matched_at,
         a.id, a.invoice_no, a.net_dirhams::bigint, coalesce(s.name, a.sman), nullif(trim(a.details->>'customer'), ''), a.first_seen_at,
         p.gross_dirhams, p.loyalty_pct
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

revoke execute on function public.phone_sales_match(uuid[]) from public, anon, authenticated;
revoke execute on function public.amarsoft_invoices_phone_sales() from public, anon, authenticated;
revoke execute on function public.phone_sales_list(date, text) from public, anon;
grant execute on function public.phone_sales_list(date, text) to authenticated;

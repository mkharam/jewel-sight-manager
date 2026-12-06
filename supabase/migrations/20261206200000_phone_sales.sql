-- «بيع من التلفون»: البياع في فرع زحمة (زي الجرابة) يوثّق البيعة من تلفونه — يصوّر كل قطعة والليبل
-- متاعها باين (الباركود يتقرا من الصورة نفسها)، ورقم الزبون، وطريقة الدفع — وبعدين يدخّل الفاتورة في
-- أمارسوفت من التلفون بسطح المكتب البعيد وتنطبع في المحل زي العادة.
-- السيستم يربط التسجيل بفاتورة أمارسوفت وحده (نفس الفرع + نفس الباركود + قريب في الوقت) أول ما تجي
-- مع المزامنة، ويطلّع أي فرق: قطعة مصوّرة مش في الفاتورة، قطعة في الفاتورة بلا صورة، رقم الزبون، السعر، الآجل.
-- الصور تقعد (ما فيش مسح) — هي الإثبات.

create table if not exists public.phone_sales (
  id uuid primary key default gen_random_uuid(),
  branch_code text not null references public.amarsoft_branch_map(code),
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  customer_name text,
  customer_phone text,
  payment text not null default 'cash' check (payment in ('cash', 'transfer', 'card', 'credit')),
  agreed_dirhams bigint check (agreed_dirhams is null or agreed_dirhams >= 0),
  note text,
  -- [{tag, photo, read: photo|scan|typed|none, type_name, karat, grams, in_stock, stock_branch}] — tag فاضي = قطعة بلا باركود
  items jsonb not null check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) between 1 and 20),
  status text not null default 'waiting' check (status in ('waiting', 'matched', 'mismatch', 'cancelled')),
  invoice_id bigint unique references public.amarsoft_invoices(id) on delete set null,
  matched_at timestamptz,
  -- [{kind: not_in_invoice|undocumented|untagged|phone|phone_missing|price|credit, ...}]
  issues jsonb not null default '[]'::jsonb,
  cancelled_at timestamptz,
  cancelled_by uuid
);
create index if not exists phone_sales_branch_created on public.phone_sales (branch_code, created_at desc);
create index if not exists phone_sales_created_by on public.phone_sales (created_by, created_at desc);

alter table public.phone_sales enable row level security;
grant select, insert on public.phone_sales to authenticated;
drop policy if exists "phone sales read" on public.phone_sales;
create policy "phone sales read" on public.phone_sales for select to authenticated using (
  created_by = auth.uid() or public.is_admin_or_supervisor(auth.uid())
  or (public.has_role(auth.uid(), 'manager') and branch_code = public.my_branch_code())
);
-- البياع يسجّل لفرعه بس (الإدارة لأي فرع). الربط والحالة من قاعدة البيانات، مش من التلفون.
drop policy if exists "phone sales insert" on public.phone_sales;
create policy "phone sales insert" on public.phone_sales for insert to authenticated with check (
  created_by = auth.uid()
  and (branch_code = public.my_branch_code() or public.is_admin_or_supervisor(auth.uid()))
  and status = 'waiting' and invoice_id is null and matched_at is null and issues = '[]'::jsonb
  and cancelled_at is null and cancelled_by is null
);

-- صور البيع: خانة خاصة. المسار {الفرع}/{البياع}/{رقم}.jpg. ما فيش مسح.
insert into storage.buckets (id, name, public) values ('sale-photos', 'sale-photos', false) on conflict (id) do nothing;
drop policy if exists "sale photos upload" on storage.objects;
create policy "sale photos upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'sale-photos' and (storage.foldername(name))[2] = auth.uid()::text);
drop policy if exists "sale photos read" on storage.objects;
create policy "sale photos read" on storage.objects for select to authenticated using (
  bucket_id = 'sale-photos' and (
    owner = auth.uid() or public.is_admin_or_supervisor(auth.uid())
    or (public.has_role(auth.uid(), 'manager') and (storage.foldername(name))[1] = public.my_branch_code())
  )
);

-- رقم الباركود: الأرقام بس، و6 أرقام فما فوق. «18K GEN» (بيع ذهب بلا باركود) مش باركود.
create or replace function public.sale_tag_key(p text)
returns text language sql immutable set search_path = public as $$
  select case when length(k) >= 6 then k end from (select public.amarsoft_tag_key(p) k) s
$$;

-- الربط: كل تسجيل من آخر 3 أيام يدوّر على فاتورة بيع في نفس الفرع فيها باركود من باركوداته، شافتها
-- المزامنة من ساعتين قبل التسجيل لين يوم بعده، ومش مربوطة بتسجيل ثاني. الأكثر قطع مشتركة، والأقرب وقت.
-- تسجيل كله قطع بلا باركود: فاتورة فيها قطع بلا باركود بنفس السعر (±1 د.ل)، قريبة في الوقت.
-- لو الفاتورة انمسحت ينفك الربط ويرجع يستنى. الفروقات تتحسب من جديد كل مرة (الفاتورة ممكن تتعدّل).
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
  v_changed int := 0;
begin
  for ps in
    select * from phone_sales p
    where p.status <> 'cancelled' and p.created_at > now() - interval '3 days'
      and (p_ids is null or p.id = any(p_ids))
    order by p.created_at
    for update skip locked
  loop
    v_tags := array(select distinct sale_tag_key(e->>'tag') from jsonb_array_elements(ps.items) e
                    where sale_tag_key(e->>'tag') is not null);
    select count(*) into v_app_untagged from jsonb_array_elements(ps.items) e where sale_tag_key(e->>'tag') is null;
    inv := null;
    if ps.invoice_id is not null then
      select a.* into inv from amarsoft_invoices a where a.id = ps.invoice_id and not a.is_deleted;
    end if;
    if inv.id is null then
      select a.* into inv from amarsoft_invoices a
      where a.kind = 'sale' and not a.is_deleted and a.branch_code = ps.branch_code
        and a.first_seen_at between ps.created_at - interval '2 hours' and ps.created_at + interval '1 day'
        and not exists (select 1 from phone_sales o where o.invoice_id = a.id and o.id <> ps.id)
        and (
          exists (select 1 from jsonb_array_elements(a.items) it where sale_tag_key(it->>'tag') = any(v_tags))
          or (cardinality(v_tags) = 0 and ps.agreed_dirhams is not null and abs(a.net_dirhams - ps.agreed_dirhams) < 1000
              and a.first_seen_at between ps.created_at - interval '30 minutes' and ps.created_at + interval '3 hours'
              and exists (select 1 from jsonb_array_elements(a.items) it where sale_tag_key(it->>'tag') is null))
        )
      order by (select count(*) from jsonb_array_elements(a.items) it where sale_tag_key(it->>'tag') = any(v_tags)) desc,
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
      if ps.agreed_dirhams is not null and abs(ps.agreed_dirhams - coalesce(inv.net_dirhams, 0)) >= 1000 then
        v_issues := v_issues || jsonb_build_object('kind', 'price', 'app', ps.agreed_dirhams, 'invoice', inv.net_dirhams);
      end if;
      v_has_credit := coalesce(inv.details->'payments' @> '[{"account":"SELL"}]', false);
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

-- فاتورة جديدة ولا تعدّلت في فرع عنده تسجيلات من التلفون → نعاودوا الربط. ما يوقّفش المزامنة أبداً.
create or replace function public.amarsoft_invoices_phone_sales()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (
    select 1 from new_rows n join phone_sales p on p.branch_code = n.branch_code
    where p.status <> 'cancelled' and p.created_at > now() - interval '3 days'
  ) then
    begin
      perform public.phone_sales_match();
    exception when others then
      raise warning 'phone_sales_match: %', sqlerrm;
    end;
  end if;
  return null;
end $$;

drop trigger if exists trg_amarsoft_invoices_phone_sales_ins on public.amarsoft_invoices;
create trigger trg_amarsoft_invoices_phone_sales_ins after insert on public.amarsoft_invoices
  referencing new table as new_rows for each statement execute function public.amarsoft_invoices_phone_sales();
drop trigger if exists trg_amarsoft_invoices_phone_sales_upd on public.amarsoft_invoices;
create trigger trg_amarsoft_invoices_phone_sales_upd after update on public.amarsoft_invoices
  referencing new table as new_rows for each statement execute function public.amarsoft_invoices_phone_sales();

-- البياع دخّل الفاتورة قبل ما يوثّق؟ نربطوا أول ما يتسجّل.
create or replace function public.phone_sales_after_insert()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  begin
    perform public.phone_sales_match(array[new.id]);
  exception when others then
    raise warning 'phone_sales_match: %', sqlerrm;
  end;
  return null;
end $$;
drop trigger if exists trg_phone_sales_after_insert on public.phone_sales;
create trigger trg_phone_sales_after_insert after insert on public.phone_sales
  for each row execute function public.phone_sales_after_insert();

select cron.unschedule('phone-sales-match') where exists (select 1 from cron.job where jobname = 'phone-sales-match');
select cron.schedule('phone-sales-match', '*/10 * * * *', $$select public.phone_sales_match()$$);

-- الإلغاء (تسجيل غلط): البياع على تسجيله لين ما ينربط، والإدارة ومشرف الفرع دايماً. يقعد في السجل.
create or replace function public.phone_sale_cancel(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare ps public.phone_sales%rowtype;
begin
  select * into ps from phone_sales where id = p_id;
  if ps.id is null then raise exception 'not found'; end if;
  if not (
    public.is_admin_or_supervisor(auth.uid())
    or (public.has_role(auth.uid(), 'manager') and ps.branch_code = public.my_branch_code())
    or (ps.created_by = auth.uid() and ps.status = 'waiting')
  ) then
    raise exception 'التسجيل انربط بفاتورة — المشرف بس يقدر يلغيه';
  end if;
  update phone_sales set status = 'cancelled', invoice_id = null, cancelled_at = now(), cancelled_by = auth.uid()
  where id = p_id;
end $$;

-- القائمة: البياع يشوف تسجيلاته، مشرف الفرع فرعه، والإدارة الكل — مع الفاتورة المربوطة واسم البياع.
create or replace function public.phone_sales_list(p_from date default null, p_branch text default null)
returns table(
  id uuid, branch_code text, created_at timestamptz, created_by uuid, seller text,
  customer_name text, customer_phone text, payment text, agreed_dirhams bigint, note text, items jsonb,
  status text, issues jsonb, matched_at timestamptz,
  invoice_id bigint, invoice_no text, invoice_net bigint, invoice_sman text, invoice_customer text, invoice_seen_at timestamptz
)
language sql stable security definer set search_path = public as $$
  select p.id, p.branch_code, p.created_at, p.created_by, pr.full_name,
         p.customer_name, p.customer_phone, p.payment, p.agreed_dirhams, p.note, p.items,
         p.status, p.issues, p.matched_at,
         a.id, a.invoice_no, a.net_dirhams::bigint, coalesce(s.name, a.sman), nullif(trim(a.details->>'customer'), ''), a.first_seen_at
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
grant execute on function public.sale_tag_key(text) to authenticated;
revoke execute on function public.amarsoft_invoices_phone_sales() from public, anon, authenticated;
revoke execute on function public.phone_sales_after_insert() from public, anon, authenticated;
revoke execute on function public.phone_sale_cancel(uuid) from public, anon;
grant execute on function public.phone_sale_cancel(uuid) to authenticated;
revoke execute on function public.phone_sales_list(date, text) from public, anon;
grant execute on function public.phone_sales_list(date, text) to authenticated;

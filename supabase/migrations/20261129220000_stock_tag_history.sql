-- «سجل القطعة»: كل شي صار لقطعة بباركودها — دخولها، مستند إدخالها (تسجّل/تعدّل/انمسح ومن أنهي جهاز)، تحويلاتها بين
-- الفروع، فواتير بيعها ورجوعها (وتعديلها ومسحها وطباعتها ومن أنهي جهاز)، نسخ الفاتورة قبل التعديل، وكل تبديل في
-- مخزون أمارسوفت من اليوم (الوزن، موجودة ولا لا، الفرع)، وشن صار لها في التطبيق (صورتها، بيعها، تحويلها، الجرد، البلاغات).
-- الهدف: لما حد يقول «رجعت» ولا «تحوّلت» — نشوفو المكتوب فعلاً في أمارسوفت.

-- (1) كل تبديل في مخزون أمارسوفت من توا — قبل كان عندنا الوضع الحالي بس.
create table if not exists public.amarsoft_stock_history (
  id bigint generated always as identity primary key,
  tag text not null,
  branch_code text not null,
  event text not null check (event in ('appeared', 'changed', 'removed')),
  changes jsonb not null default '{}',
  at timestamptz not null default now()
);
create index if not exists amarsoft_stock_history_tag_idx on public.amarsoft_stock_history (tag, at);
alter table public.amarsoft_stock_history enable row level security;
revoke all on public.amarsoft_stock_history from anon, authenticated;

create or replace function public.amarsoft_stock_log() returns trigger
language plpgsql security definer set search_path = public as $$
declare ch jsonb := '{}'; f text;
begin
  if tg_op = 'INSERT' then
    insert into amarsoft_stock_history (tag, branch_code, event, changes)
    values (new.tag, new.branch_code, 'appeared', jsonb_build_object('grams', new.grams, 'in_stock', new.in_stock, 'received_on', new.received_on, 'supplier', new.supplier_name));
    return new;
  elsif tg_op = 'DELETE' then
    insert into amarsoft_stock_history (tag, branch_code, event, changes)
    values (old.tag, old.branch_code, 'removed', jsonb_build_object('grams', old.grams, 'in_stock', old.in_stock));
    return old;
  end if;
  foreach f in array array['in_stock', 'grams', 'grams_in', 'sold_on', 'received_on', 'type_name', 'karat', 'supplier_name', 'cost_dirhams', 'making_sale_rate', 'item_code'] loop
    if (to_jsonb(old) -> f) is distinct from (to_jsonb(new) -> f) then
      ch := ch || jsonb_build_object(f, jsonb_build_array(to_jsonb(old) -> f, to_jsonb(new) -> f));
    end if;
  end loop;
  if ch <> '{}' then
    insert into amarsoft_stock_history (tag, branch_code, event, changes) values (new.tag, new.branch_code, 'changed', ch);
  end if;
  return new;
end $$;
drop trigger if exists amarsoft_stock_log on public.amarsoft_stock;
create trigger amarsoft_stock_log after insert or update or delete on public.amarsoft_stock
  for each row execute function public.amarsoft_stock_log();

-- (2) أسماء أجهزة أمارسوفت: «admin-10» = مين. أمارسوفت يبعت الجهاز بس، مش اسم المستخدم.
create table if not exists public.amarsoft_machines (
  machine text primary key,          -- الجزء بعد «#»، مثلاً admin-10
  person text not null,
  updated_by uuid default auth.uid() references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.amarsoft_machines enable row level security;
grant select, insert, update, delete on public.amarsoft_machines to authenticated;
drop policy if exists "managers read machines" on public.amarsoft_machines;
create policy "managers read machines" on public.amarsoft_machines for select to authenticated
  using (public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'supervisor') or public.has_role(auth.uid(), 'manager'));
drop policy if exists "admin names machines" on public.amarsoft_machines;
create policy "admin names machines" on public.amarsoft_machines for all to authenticated
  using (public.has_role(auth.uid(), 'admin')) with check (public.has_role(auth.uid(), 'admin'));

-- (3) السجل الكامل لقطعة — للإدارة والمشرفين والمدراء.
create or replace function public.stock_tag_history(p_tag text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare t text := public.stock_norm_tag(p_tag);
begin
  if not (public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'supervisor') or public.has_role(auth.uid(), 'manager')) then
    raise exception 'managers only';
  end if;
  return jsonb_build_object(
    'tag', t,
    'branch_names', (select jsonb_object_agg(code, amarsoft_name) from amarsoft_branch_map),
    'machines', coalesce((select jsonb_object_agg(machine, person) from amarsoft_machines), '{}'::jsonb),
    'stock', coalesce((select jsonb_agg(to_jsonb(s) - 'branch_id' order by s.received_on nulls first) from amarsoft_stock s where s.tag = t), '[]'::jsonb),
    -- مستند إدخال القطعة: TSF بنفس رقمها في فرع أول رقمين.
    'entry', coalesce((select jsonb_agg(jsonb_build_object('branch', e.branch_code, 'no', e.trn_no, 'doc_date', e.trn_date, 'status', e.status,
        'at', e.at, 'machine', e.machine, 'ip', e.ip) order by e.at)
      from amarsoft_doc_events e where e.trn_type = 'TSF' and e.trn_no ~ '^\d+$' and t ~ '^\d{8}$'
        and e.branch_code = left(t, 2) and e.trn_no::bigint = right(t, 6)::bigint), '[]'::jsonb),
    -- كل فاتورة بيع ولا رجوع فيها القطعة، وسطرها، وحركات الفاتورة في أمارسوفت (تسجّلت/تعدّلت/انمسحت/تطبعت).
    'invoices', coalesce((select jsonb_agg(x order by x->>'at') from (
      select jsonb_build_object('id', a.id, 'branch', a.branch_code, 'kind', a.kind, 'no', a.invoice_no, 'at', a.sold_at,
        'entered', a.details->>'entered', 'deleted', a.is_deleted, 'seller', coalesce(sm.name, a.sman), 'customer', a.details->>'customer',
        'phone', a.details->>'phone', 'net', a.net_dirhams, 'payments', a.details->'payments',
        'line', i, 'lines', jsonb_array_length(a.items),
        'events', coalesce((select jsonb_agg(jsonb_build_object('status', e.status, 'at', e.at, 'machine', e.machine, 'type', e.trn_type) order by e.at)
          from amarsoft_doc_events e where e.branch_code = a.branch_code and e.trn_no = a.invoice_no
            and e.trn_type = case a.kind when 'sale' then 'RSL' else 'SRT' end), '[]'::jsonb)) x
      from amarsoft_invoices a left join amarsoft_salesmen sm on sm.branch_code = a.branch_code and sm.sman = a.sman,
           jsonb_array_elements(a.items) i
      where i->>'tag' = t) q), '[]'::jsonb),
    -- نسخ الفواتير القديمة (قبل التعديل ولا المسح) اللي كانت فيها القطعة.
    'versions', coalesce((select jsonb_agg(jsonb_build_object('branch', h.branch_code, 'kind', h.kind, 'no', h.invoice_no, 'source', h.source,
        'seen', h.first_seen_at, 'date', h.invoice_date, 'sman', h.sman, 'customer', h.customer, 'net', h.net_dirhams, 'line', i) order by h.first_seen_at)
      from amarsoft_invoice_history h, jsonb_array_elements(h.items) i where i->>'tag' = t), '[]'::jsonb),
    'changes', coalesce((select jsonb_agg(jsonb_build_object('branch', c.branch_code, 'event', c.event, 'changes', c.changes, 'at', c.at) order by c.at)
      from amarsoft_stock_history c where c.tag = t), '[]'::jsonb),
    -- التطبيق: القطعة نفسها، بيعها، تحويلها، حجزها، جردها، البلاغات والملاحظات.
    'app', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'status', p.status, 'branch', b.name, 'weight', p.weight_grams,
        'created_at', p.created_at, 'created_by', cp.full_name, 'sku', p.sku,
        'sales', coalesce((select jsonb_agg(jsonb_build_object('at', s.sold_at, 'by', sp.full_name, 'price', s.final_price, 'invoice', s.amar_invoice_number,
            'returned_at', s.returned_at, 'returned_by', rp.full_name, 'reason', s.return_reason) order by s.sold_at)
          from sales s left join profiles sp on sp.id = s.sold_by left join profiles rp on rp.id = s.returned_by where s.product_id = p.id), '[]'::jsonb),
        'transfers', coalesce((select jsonb_agg(jsonb_build_object('at', tr.created_at, 'from', fb.name, 'to', tb.name, 'status', tr.status,
            'by', rq.full_name, 'received_at', tr.received_at, 'received_by', rc.full_name, 'reason', tr.reason) order by tr.created_at)
          from transfers tr left join branches fb on fb.id = tr.from_branch_id left join branches tb on tb.id = tr.to_branch_id
          left join profiles rq on rq.id = tr.requested_by left join profiles rc on rc.id = tr.received_by where tr.product_id = p.id), '[]'::jsonb),
        'reservations', coalesce((select jsonb_agg(jsonb_build_object('at', rv.created_at, 'customer', rv.customer_name, 'status', rv.status, 'by', rvp.full_name) order by rv.created_at)
          from reservations rv left join profiles rvp on rvp.id = rv.created_by where rv.product_id = p.id), '[]'::jsonb)))
      from products p left join branches b on b.id = p.branch_id left join profiles cp on cp.id = p.created_by
      where p.barcode_value = t), '[]'::jsonb),
    'scans', coalesce((select jsonb_agg(jsonb_build_object('at', s.scanned_at, 'branch', c.branch_code, 'by', p.full_name) order by s.scanned_at)
      from amarsoft_count_scans s join amarsoft_counts c on c.id = s.count_id left join profiles p on p.id = s.scanned_by where s.tag = t), '[]'::jsonb),
    'reports', coalesce((select jsonb_agg(jsonb_build_object('at', r.reported_at, 'branch', r.branch_code, 'by', p.full_name, 'note', r.note) order by r.reported_at)
      from stock_issue_reports r left join profiles p on p.id = r.reported_by where r.tag = t), '[]'::jsonb),
    'note', (select jsonb_build_object('status', n.status, 'note', n.note, 'at', n.updated_at, 'by', p.full_name)
      from stock_issue_notes n left join profiles p on p.id = n.updated_by where n.tag = t)
  );
end $$;
revoke all on function public.stock_tag_history(text) from public, anon;
grant execute on function public.stock_tag_history(text) to authenticated;

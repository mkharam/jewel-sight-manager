-- Each piece's balance worked out from Amarsoft's movement log (trn_stockdB), sent by the sync as mv_*.
-- Amarsoft's stored balance (stk4wd.GRCLSQTY -> in_stock/grams) is often wrong: sold pieces still in stock,
-- transfers left at the old branch, pieces at 0 that nothing took out. Checked on 2026-12-27 against the
-- photographed pieces of حي الأندلس: the movement log was right for 171 of 177, the stored balance for 160.
-- in_stock/grams stay as Amarsoft's own numbers ("Amarsoft says"); presence now follows the movements.

alter table public.amarsoft_stock
  add column if not exists mv_pcs numeric,
  add column if not exists mv_grams numeric,
  add column if not exists mv_last_type text,
  add column if not exists mv_last_no text,
  add column if not exists mv_last_on date;

comment on column public.amarsoft_stock.mv_pcs is 'Net pieces from Amarsoft''s movement log (live documents + opening); > 0 = in this branch. Null = not computed.';

-- Present in this branch: the movement log when we have it, otherwise the old rule.
create or replace function public.amarsoft_row_present(st amarsoft_stock)
returns boolean
language sql
stable
set search_path to 'public'
as $function$
  select case when st.mv_pcs is not null then st.mv_pcs > 0 else
    st.in_stock
      or (coalesce(st.grams_in, 0) > 0
          and (st.sold_on is null
               or (exists (select 1 from amarsoft_invoices i
                           where i.is_deleted and i.kind = 'sale' and i.branch_code = st.branch_code
                             and i.invoice_date = st.sold_on
                             and i.items @> jsonb_build_array(jsonb_build_object('tag', st.tag)))
                   and not exists (select 1 from amarsoft_invoices i
                                   where not i.is_deleted and i.kind = 'sale'
                                     and i.items @> jsonb_build_array(jsonb_build_object('tag', st.tag))))))
  end
$function$;

create or replace function public.amarsoft_ingest_master(p jsonb)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_branch text := p->>'branch';
  v_branch_id uuid;
  v_stock int := 0; v_links int := 0; v_created int := 0; v_matched int := 0;
  g record; v_cust uuid;
begin
  select branch_id into v_branch_id from amarsoft_branch_map where code = v_branch;
  if v_branch_id is null then raise exception 'unknown branch %', v_branch; end if;

  with src as (
    select s->>'tag' tag, nullif(s->>'item_code','') item_code, nullif(s->>'type_code','') type_code,
           nullif(s->>'type_name','') type_name, nullif(s->>'karat','') karat, (s->>'purity')::numeric purity,
           (s->>'grams_in')::numeric grams_in, (s->>'pure_grams_in')::numeric pure_grams_in,
           (s->>'grams')::numeric grams, (s->>'pure_grams')::numeric pure_grams, (s->>'in_stock')::boolean in_stock,
           (s->>'making_cost_rate')::numeric making_cost_rate, (s->>'making_sale_rate')::numeric making_sale_rate,
           (s->>'cost_dirhams')::bigint cost_dirhams, nullif(s->>'supplier_code','') supplier_code,
           nullif(s->>'supplier_name','') supplier_name, nullif(s->>'received_on','')::date received_on,
           nullif(s->>'sold_on','')::date sold_on,
           (s->>'mv_pcs')::numeric mv_pcs, (s->>'mv_grams')::numeric mv_grams, nullif(s->>'mv_last_type','') mv_last_type,
           nullif(s->>'mv_last_no','') mv_last_no, nullif(s->>'mv_last_on','')::date mv_last_on
    from jsonb_array_elements(coalesce(p->'stock','[]'::jsonb)) s
  )
  insert into amarsoft_stock as t (branch_code, tag, branch_id, item_code, type_code, type_name, karat, purity, grams_in,
         pure_grams_in, grams, pure_grams, in_stock, making_cost_rate, making_sale_rate, cost_dirhams, supplier_code,
         supplier_name, received_on, sold_on, mv_pcs, mv_grams, mv_last_type, mv_last_no, mv_last_on)
  select v_branch, tag, v_branch_id, item_code, type_code, type_name, karat, purity, grams_in, pure_grams_in, grams,
         pure_grams, in_stock, making_cost_rate, making_sale_rate, cost_dirhams, supplier_code, supplier_name,
         received_on, sold_on, mv_pcs, mv_grams, mv_last_type, mv_last_no, mv_last_on
  from src
  on conflict (branch_code, tag) do update
    set item_code = excluded.item_code, type_code = excluded.type_code, type_name = excluded.type_name,
        karat = excluded.karat, purity = excluded.purity, grams_in = excluded.grams_in,
        pure_grams_in = excluded.pure_grams_in, grams = excluded.grams, pure_grams = excluded.pure_grams,
        in_stock = excluded.in_stock, making_cost_rate = excluded.making_cost_rate,
        making_sale_rate = excluded.making_sale_rate, cost_dirhams = excluded.cost_dirhams,
        supplier_code = excluded.supplier_code, supplier_name = excluded.supplier_name,
        received_on = excluded.received_on, sold_on = excluded.sold_on,
        mv_pcs = excluded.mv_pcs, mv_grams = excluded.mv_grams, mv_last_type = excluded.mv_last_type,
        mv_last_no = excluded.mv_last_no, mv_last_on = excluded.mv_last_on, updated_at = now()
    where (t.item_code, t.type_code, t.type_name, t.karat, t.purity, t.grams_in, t.pure_grams_in, t.grams, t.pure_grams,
           t.in_stock, t.making_cost_rate, t.making_sale_rate, t.cost_dirhams, t.supplier_code, t.supplier_name,
           t.received_on, t.sold_on, t.mv_pcs, t.mv_grams, t.mv_last_type, t.mv_last_no, t.mv_last_on)
      is distinct from
          (excluded.item_code, excluded.type_code, excluded.type_name, excluded.karat, excluded.purity, excluded.grams_in,
           excluded.pure_grams_in, excluded.grams, excluded.pure_grams, excluded.in_stock, excluded.making_cost_rate,
           excluded.making_sale_rate, excluded.cost_dirhams, excluded.supplier_code, excluded.supplier_name,
           excluded.received_on, excluded.sold_on, excluded.mv_pcs, excluded.mv_grams, excluded.mv_last_type,
           excluded.mv_last_no, excluded.mv_last_on);
  get diagnostics v_stock = row_count;

  -- A full stock snapshot is authoritative: tags no longer in it are gone from Amarsoft (their entry
  -- document was deleted), so they are not in the branch by any measure.
  if coalesce((p->>'full')::boolean, false) then
    update amarsoft_stock t set in_stock = false, grams = 0, pure_grams = 0, mv_pcs = 0, updated_at = now()
    where t.branch_code = v_branch and (t.in_stock or t.mv_pcs is distinct from 0)
      and not exists (select 1 from jsonb_array_elements(coalesce(p->'stock','[]'::jsonb)) s where s->>'tag' = t.tag);
  end if;

  for g in
    select c->>'code' code, nullif(trim(c->>'name'),'') name, nullif(trim(c->>'phone'),'') phone, coalesce(c->'data','{}'::jsonb) data
    from jsonb_array_elements(coalesce(p->'customers','[]'::jsonb)) c
    where nullif(c->>'code','') is not null
  loop
    insert into amarsoft_customer_links as l (branch_code, guest_code, name, phone, data)
    values (v_branch, g.code, g.name, g.phone, g.data)
    on conflict (branch_code, guest_code) do update
      set name = excluded.name, phone = excluded.phone, data = excluded.data, updated_at = now()
      where (l.name, l.phone, l.data) is distinct from (excluded.name, excluded.phone, excluded.data);
    if found then v_links := v_links + 1; end if;

    select customer_id into v_cust from amarsoft_customer_links where branch_code = v_branch and guest_code = g.code;
    if v_cust is null and g.name is not null then
      select id into v_cust from customers
      where amarsoft_phone_key(phone) is not null and amarsoft_phone_key(phone) = amarsoft_phone_key(g.phone)
      order by created_at limit 1;
      if v_cust is not null then
        v_matched := v_matched + 1;
      else
        insert into customers (full_name, phone, branch_id, notes)
        values (g.name, g.phone, v_branch_id, 'من أمارسوفت — فرع ' || v_branch || '، رمز الزبون ' || g.code)
        returning id into v_cust;
        v_created := v_created + 1;
      end if;
      update amarsoft_customer_links set customer_id = v_cust where branch_code = v_branch and guest_code = g.code;
    end if;
  end loop;

  insert into amarsoft_sync_log (invoices, upserted, marked_deleted, salesmen, note)
  values (0, v_stock, 0, 0, format('master %s: stock %s, customers %s (new %s, matched %s)', v_branch, v_stock, v_links, v_created, v_matched));
  return jsonb_build_object('stock_changed', v_stock, 'customers_changed', v_links,
                            'customers_created', v_created, 'customers_matched', v_matched);
end $function$;

-- «شيّك قطعة»: each branch row also carries its movement balance.
create or replace function public.stock_tag_check(p_tag text)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
declare t text := public.stock_norm_tag(p_tag);
begin
  if auth.uid() is null then raise exception 'login required'; end if;
  return jsonb_build_object(
    'tag', t,
    'my_branch', (select m.code from profiles p join amarsoft_branch_map m on m.branch_id = p.branch_id where p.id = auth.uid()),
    'stock_synced_at', (select max(updated_at) from amarsoft_stock),
    'stock', coalesce((select jsonb_agg(jsonb_build_object('branch', s.branch_code, 'in_stock', s.in_stock, 'grams', s.grams, 'grams_in', s.grams_in,
        'type', s.type_name, 'karat', s.karat, 'received_on', s.received_on, 'sold_on', s.sold_on,
        'changed_at', case when s.updated_at::date > s.first_seen_at::date then s.updated_at end,
        'mv_pcs', s.mv_pcs, 'mv_grams', s.mv_grams, 'mv_last_type', s.mv_last_type, 'mv_last_no', s.mv_last_no, 'mv_last_on', s.mv_last_on)
        order by s.in_stock desc, s.updated_at desc)
      from amarsoft_stock s where s.tag = t), '[]'::jsonb),
    'entry', coalesce((select jsonb_agg(jsonb_build_object('status', e.status, 'at', e.at, 'machine', e.machine) order by e.at)
      from amarsoft_doc_events e where e.trn_type = 'TSF' and e.trn_no ~ '^\d+$' and t ~ '^\d{8}$'
        and e.branch_code = left(t, 2) and e.trn_no::bigint = right(t, 6)::bigint), '[]'::jsonb),
    'invoices', coalesce((select jsonb_agg(jsonb_build_object('branch', a.branch_code, 'no', a.invoice_no, 'at', a.sold_at, 'deleted', a.is_deleted,
        'seller', coalesce(sm.name, a.sman), 'grams', (i->>'grams')::numeric) order by a.sold_at desc)
      from amarsoft_invoices a left join amarsoft_salesmen sm on sm.branch_code = a.branch_code and sm.sman = a.sman,
           jsonb_array_elements(a.items) i
      where a.kind = 'sale' and i->>'tag' = t), '[]'::jsonb),
    'returns', coalesce((select jsonb_agg(jsonb_build_object('branch', a.branch_code, 'no', a.invoice_no, 'at', a.sold_at))
      from amarsoft_invoices a, jsonb_array_elements(a.items) i where a.kind = 'return' and not a.is_deleted and i->>'tag' = t), '[]'::jsonb),
    'reports', (select count(*) from stock_issue_reports r where r.tag = t),
    'note', (select jsonb_build_object('status', n.status, 'note', n.note, 'at', n.updated_at) from stock_issue_notes n where n.tag = t)
  );
end $function$;

-- «كل الناقص» on /check: for one branch, by the movement log —
--   missing: pieces in the branch that are not registered in the app (find and register them; whatever is left is lost),
--   app_gone: app pieces available in this branch that the movements say sold or moved,
--   amar_in: Amarsoft's stored balance says in stock but the movements say they left (sold / transferred),
--   amar_out: Amarsoft says 0 but the movements say they are here (Amarsoft must rebuild its balances).
create or replace function public.stock_movement_report(p_branch text)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
declare v_bid uuid; v jsonb;
begin
  if not (public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'supervisor') or public.has_role(auth.uid(), 'manager')) then
    raise exception 'managers only';
  end if;
  select branch_id into v_bid from amarsoft_branch_map where code = p_branch;
  if v_bid is null then raise exception 'unknown branch'; end if;

  with st as (
    select s.*, coalesce(nullif(s.mv_grams, 0), s.grams_in) w from amarsoft_stock s
    where s.branch_code = p_branch and s.mv_pcs is not null
  ),
  app as (
    select distinct on (amarsoft_tag_key(p.barcode_value)) amarsoft_tag_key(p.barcode_value) tag, p.id, p.name, p.branch_id, p.status::text status
    from products p
    where p.status::text <> 'archived' and amarsoft_tag_key(p.barcode_value) ~ '^\d{6,}$'
    order by amarsoft_tag_key(p.barcode_value), (p.status::text = 'available') desc, p.created_at desc
  ),
  here as (select * from st where mv_pcs > 0)
  select jsonb_build_object(
    'synced_at', (select max(updated_at) from amarsoft_stock where branch_code = p_branch),
    'in_branch', (select count(*) from here),
    'in_grams', (select coalesce(sum(w), 0) from here),
    'amar_in_branch', (select count(*) from amarsoft_stock where branch_code = p_branch and in_stock),
    'registered', (select count(*) from here h where exists (select 1 from app a where a.tag = h.tag)),
    'missing', coalesce((select jsonb_agg(to_jsonb(x) order by x.grams desc nulls last) from (
        select h.tag, h.type_name, h.karat, h.w grams, h.received_on, h.mv_last_type, h.mv_last_no, h.mv_last_on, h.in_stock amar_in
        from here h where not exists (select 1 from app a where a.tag = h.tag)) x), '[]'::jsonb),
    'app_gone', coalesce((select jsonb_agg(to_jsonb(x) order by x.grams desc nulls last) from (
        select a.id, a.name, a.tag, s.type_name, s.karat, coalesce(nullif(s.mv_grams, 0), s.grams_in) grams,
               s.mv_last_type, s.mv_last_no, s.mv_last_on,
               (select array_agg(o.branch_code) from amarsoft_stock o where o.tag = a.tag and o.mv_pcs > 0) now_in
        from app a join amarsoft_stock s on s.tag = a.tag and s.branch_code = p_branch
        where a.branch_id = v_bid and a.status = 'available' and s.mv_pcs is not null and s.mv_pcs <= 0) x), '[]'::jsonb),
    'amar_in', coalesce((select jsonb_agg(to_jsonb(x) order by x.grams desc nulls last) from (
        select s.tag, s.type_name, s.karat, s.grams, s.mv_last_type, s.mv_last_no, s.mv_last_on
        from st s where s.in_stock and s.mv_pcs <= 0) x), '[]'::jsonb),
    'amar_out', coalesce((select jsonb_agg(to_jsonb(x) order by x.grams desc nulls last) from (
        select s.tag, s.type_name, s.karat, s.w grams, s.mv_last_type, s.mv_last_no, s.mv_last_on
        from here s where not s.in_stock) x), '[]'::jsonb)
  ) into v;
  return v;
end $function$;

revoke all on function public.stock_movement_report(text) from public, anon;
grant execute on function public.stock_movement_report(text) to authenticated;

-- Matching app pieces. An available app piece only turns «sold» when Amarsoft's stored balance AND the movement
-- log both say it is gone: pieces a sale invoice took out but that are still in the shop (returned without a
-- return document, or a cancelled sale) are listed in stock_movement_report.app_gone for someone to look at
-- instead. A piece marked gone from Amarsoft that the movements show present is matched again (status untouched).
create or replace function public.amarsoft_recheck_pending()
 returns integer
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare v_pending int; v_sold int; v_back int; v_weights int; v_branch int;
begin
  with hit as (
    select distinct on (p.id) p.id, st.branch_code, amarsoft_row_present(st) present
    from products p join amarsoft_stock st on st.tag = amarsoft_tag_key(p.barcode_value)
    where p.amarsoft_status = 'pending'
    order by p.id, amarsoft_row_present(st) desc, st.in_stock desc, (st.branch_id = p.branch_id) desc, st.updated_at desc
  )
  update products p set amarsoft_status = case when hit.present then 'matched' else 'sold' end,
         amarsoft_branch_code = hit.branch_code, amarsoft_checked_at = now()
  from hit where p.id = hit.id;
  get diagnostics v_pending = row_count;

  update products p set amarsoft_status = 'sold', amarsoft_checked_at = now(),
         status = case when p.status::text = 'available' then 'sold'::product_status else p.status end
  where p.amarsoft_status = 'matched'
    and not exists (select 1 from amarsoft_stock st where st.tag = amarsoft_tag_key(p.barcode_value) and amarsoft_row_present(st))
    and not exists (select 1 from amarsoft_stock st where st.tag = amarsoft_tag_key(p.barcode_value) and st.in_stock)
    and exists (select 1 from amarsoft_stock st where st.tag = amarsoft_tag_key(p.barcode_value));
  get diagnostics v_sold = row_count;

  update products p set amarsoft_status = 'matched', amarsoft_checked_at = now()
  where p.amarsoft_status = 'sold' and p.status::text = 'available'
    and exists (select 1 from amarsoft_stock st where st.tag = amarsoft_tag_key(p.barcode_value) and st.mv_pcs > 0);
  get diagnostics v_back = row_count;

  update products p set amarsoft_branch_code = m.code, amarsoft_checked_at = now()
  from amarsoft_branch_map m
  where m.branch_id = p.branch_id and p.amarsoft_status = 'matched' and p.amarsoft_branch_code is distinct from m.code
    and exists (select 1 from amarsoft_stock st where st.tag = amarsoft_tag_key(p.barcode_value)
                and st.branch_code = m.code and amarsoft_row_present(st));
  get diagnostics v_branch = row_count;

  with w as (
    select distinct on (p.id) p.id, coalesce(nullif(st.grams, 0), nullif(st.mv_grams, 0), st.grams_in) grams, st.karat
    from products p join amarsoft_stock st on st.tag = amarsoft_tag_key(p.barcode_value) and amarsoft_row_present(st)
    where p.amarsoft_status = 'matched' and (p.weight_grams is null or p.karat is null)
    order by p.id, (st.branch_id = p.branch_id) desc, st.updated_at desc
  )
  update products p set weight_grams = coalesce(p.weight_grams, nullif(w.grams, 0)),
         karat = coalesce(p.karat, case when w.karat in ('18', '21', '24') then w.karat || 'K' end)
  from w where p.id = w.id;
  get diagnostics v_weights = row_count;

  return v_pending + v_sold + v_back + v_branch + v_weights;
end $function$;

-- Barcode count (الجرد): expected pieces and "in another branch" follow the movements too, so a piece
-- transferred here (that Amarsoft still keeps at the old branch) counts as expected here.
create or replace function public.amarsoft_count_result(p_count_id uuid)
 returns table(tag text, result text, type_name text, karat text, grams numeric, in_branch text, sold_on date, scanned_at timestamp with time zone, note text, other_branch text)
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  with c as (select * from amarsoft_counts where id = p_count_id and public.is_manager_or_admin(auth.uid())),
  expected as (
    select s.* from amarsoft_stock s, c where s.branch_code = c.branch_code and amarsoft_row_present(s)
      and (s.mv_pcs is not null or s.in_stock or not exists (select 1 from amarsoft_stock o where o.tag = s.tag and o.in_stock))),
  scans as (select sc.* from amarsoft_count_scans sc, c where sc.count_id = c.id)
  select e.tag, case when sc.tag is null then 'missing' else 'found' end, e.type_name, e.karat,
         coalesce(nullif(e.grams, 0), nullif(e.mv_grams, 0), e.grams_in), e.branch_code, null::date, sc.scanned_at,
         case when not e.in_stock then 'zero_no_sale' when sc.tag is null and o.branch_code is not null then 'also_in' end,
         o.branch_code
  from expected e left join scans sc on sc.tag = e.tag
  left join lateral (select s.branch_code from amarsoft_stock s where s.tag = e.tag and amarsoft_row_present(s) and s.branch_code <> e.branch_code
                     limit 1) o on true
  union all
  select sc.tag, 'extra', st.type_name, st.karat, coalesce(nullif(st.grams, 0), nullif(st.mv_grams, 0), st.grams_in), st.branch_code, st.sold_on,
         sc.scanned_at,
         case when st.tag is null then 'not_in_amarsoft'
              when amarsoft_row_present(st) then 'other_branch'
              when st.sold_on is null then 'zero_no_sale'
              else 'sold' end,
         case when amarsoft_row_present(st) then st.branch_code end
  from scans sc
  left join lateral (select * from amarsoft_stock s where s.tag = sc.tag order by amarsoft_row_present(s) desc, s.in_stock desc, s.updated_at desc limit 1) st on true
  where not exists (select 1 from expected e where e.tag = sc.tag);
$function$;

-- Pieces already gone from Amarsoft's stock file before this change (entry document deleted): not present.
update public.amarsoft_stock set mv_pcs = 0 where mv_pcs is null;

-- «قطع مختفية»: قطع موجودة في المحل بباركودها، لكن أمارسوفت يقول «No Stock Available» لما تبيعها.
--
-- اللي لقيناه من البيانات: «TSF + رقم» في أمارسوفت هو مستند إدخال القطعة نفسها — القطعة 03001880 = TSF رقم 1880
-- في فرع 03. لما المستند هذا ينمسح، أمارسوفت يطلّع القطعة من المخزون (وزنها يولي 0) وهي مازالت في الفترينة.
-- 16 من 23 قطعة اختفت من 3 نوفمبر كان مستندها انمسح نفس اليوم. باقي الأسباب: فاتورة بيع انمسحت، ولا أمارسوفت
-- يقول «مبيوعة» بلا فاتورة عندنا، ولا صفرت بلا سبب واضح.
--
-- (1) stock_tag_check(tag): أي موظف يشيّك قطعة قبل ما يكلّم الزبون — وين هي في أمارسوفت، وشن صار لمستندها وفواتيرها.
-- (2) stock_issue_reports: الموظف «يبلّغ» لما قطعة ما تتباعش — توصل للإدارة في صفحة «قطع مختفية».
-- (3) stock_issue_notes: الإدارة تكتب شن دارت في كل قطعة (قيد الإصلاح / مش في المحل / تجاهل).
-- (4) stock_issues(): القائمة كاملة بالسبب، ومين مسح المستند (الجهاز) وامتى، والبلاغات.
-- (5) stock_issues_recent(): كم قطعة اختفت آخر يومين — تنبيه فوق صفحة المحلات.

create table if not exists public.stock_issue_reports (
  id bigint generated always as identity primary key,
  tag text not null,
  branch_code text,
  note text,
  reported_by uuid default auth.uid() references public.profiles(id) on delete set null,
  reported_at timestamptz not null default now()
);
create index if not exists stock_issue_reports_tag_idx on public.stock_issue_reports (tag);
alter table public.stock_issue_reports enable row level security;
grant select, insert on public.stock_issue_reports to authenticated;
drop policy if exists "report a piece" on public.stock_issue_reports;
create policy "report a piece" on public.stock_issue_reports for insert to authenticated with check (reported_by = auth.uid());
drop policy if exists "managers read reports" on public.stock_issue_reports;
create policy "managers read reports" on public.stock_issue_reports for select to authenticated
  using (reported_by = auth.uid() or public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'supervisor') or public.has_role(auth.uid(), 'manager'));

create table if not exists public.stock_issue_notes (
  tag text primary key,
  status text not null check (status in ('fixing', 'not_in_shop', 'ignore', 'note')),
  note text,
  updated_by uuid default auth.uid() references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.stock_issue_notes enable row level security;
grant select, insert, update, delete on public.stock_issue_notes to authenticated;
drop policy if exists "read issue notes" on public.stock_issue_notes;
create policy "read issue notes" on public.stock_issue_notes for select to authenticated using (true);
drop policy if exists "managers edit issue notes" on public.stock_issue_notes;
create policy "managers edit issue notes" on public.stock_issue_notes for all to authenticated
  using (public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'supervisor') or public.has_role(auth.uid(), 'manager'))
  with check (public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'supervisor') or public.has_role(auth.uid(), 'manager'));

-- الباركود كيف يكتبه الموظف: أرقام بس، ولو ناقص الصفر الأول نكمّلوه (1001737 ← 01001737).
create or replace function public.stock_norm_tag(p text) returns text language sql immutable as $$
  select case when length(regexp_replace(coalesce(p, ''), '\D', '', 'g')) between 5 and 8
              then lpad(regexp_replace(p, '\D', '', 'g'), 8, '0') else upper(trim(coalesce(p, ''))) end
$$;

create or replace function public.stock_tag_check(p_tag text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare t text := public.stock_norm_tag(p_tag);
begin
  if auth.uid() is null then raise exception 'login required'; end if;
  return jsonb_build_object(
    'tag', t,
    'my_branch', (select m.code from profiles p join amarsoft_branch_map m on m.branch_id = p.branch_id where p.id = auth.uid()),
    'stock_synced_at', (select max(updated_at) from amarsoft_stock),
    'stock', coalesce((select jsonb_agg(jsonb_build_object('branch', s.branch_code, 'in_stock', s.in_stock, 'grams', s.grams, 'grams_in', s.grams_in,
        'type', s.type_name, 'karat', s.karat, 'received_on', s.received_on, 'sold_on', s.sold_on,
        'changed_at', case when s.updated_at::date > s.first_seen_at::date then s.updated_at end) order by s.in_stock desc, s.updated_at desc)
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
end $$;
revoke all on function public.stock_tag_check(text) from public, anon;
grant execute on function public.stock_tag_check(text) to authenticated;

drop function if exists public.stock_issues();
create or replace function public.stock_issues()
returns table (tag text, branch_code text, type_name text, karat text, grams_in numeric, received_on date, sold_on date,
               zeroed_at timestamptz, reason text, live_branches text[],
               entry_deleted_at timestamptz, entry_deleted_on text, invoice_no text, invoice_branch text, invoice_at timestamptz,
               reports bigint, report_branches text[], last_report_at timestamptz, last_report_by text, last_report_note text,
               note_status text, note text, note_by text, note_at timestamptz, replaced_by text, replaced_grams numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'supervisor') or public.has_role(auth.uid(), 'manager')) then
    raise exception 'managers only';
  end if;
  return query
  with sold as (
    select i->>'tag' t, max(a.invoice_no) no, max(a.branch_code) b, max(a.sold_at) at
    from amarsoft_invoices a, jsonb_array_elements(a.items) i where a.kind = 'sale' and not a.is_deleted group by 1
  ),
  delinv as (
    select i->>'tag' t, max(a.invoice_no) no, max(a.branch_code) b, max(a.sold_at) at
    from amarsoft_invoices a, jsonb_array_elements(a.items) i where a.kind = 'sale' and a.is_deleted group by 1
  ),
  live as (select s.tag t, array_agg(s.branch_code order by s.branch_code) bs from amarsoft_stock s where s.in_stock group by s.tag),
  -- آخر بلاغ مفتوح: بعد آخر قرار من الإدارة (ما عدا «ملاحظة»).
  rep as (
    select r.tag t, count(*) n, array_agg(distinct r.branch_code) filter (where r.branch_code is not null) bs, max(r.reported_at) last_at,
           (array_agg(p.full_name order by r.reported_at desc))[1] last_by, (array_agg(r.note order by r.reported_at desc))[1] last_note
    from stock_issue_reports r left join profiles p on p.id = r.reported_by
    left join stock_issue_notes x on x.tag = r.tag
    where x.tag is null or x.status = 'note' or r.reported_at > x.updated_at
    group by r.tag
  ),
  -- القطع اللي أمارسوفت يقول مش موجودة في حتى فرع، وما فيش فاتورة بيع ليها (+ اللي بلّغ عليها موظف).
  cand as (
    select s.tag t from amarsoft_stock s
    where not exists (select 1 from live where live.t = s.tag) and not exists (select 1 from sold where sold.t = s.tag)
    union select rep.t from rep
  ),
  ent as (
    select e.branch_code b, e.trn_no::bigint n, max(e.at) filter (where e.status = 'D') del_at,
           (array_agg(e.machine order by e.at desc) filter (where e.status = 'D'))[1] del_m
    from amarsoft_doc_events e where e.trn_type = 'TSF' and e.trn_no ~ '^\d+$' group by 1, 2
  )
  select c.t, st.branch_code, st.type_name, st.karat, st.grams_in, st.received_on, st.sold_on,
         case when st.updated_at::date > st.first_seen_at::date then st.updated_at end,
         case when live.t is not null then 'elsewhere'
              when sold.t is not null then 'sold_before'
              when ent.del_at is not null then 'entry_deleted'
              when delinv.t is not null then 'invoice_deleted'
              when st.tag is null then 'unknown_tag'
              when st.sold_on is not null then 'sold_no_invoice'
              else 'zeroed' end,
         live.bs, ent.del_at, ent.del_m,
         coalesce(sold.no, delinv.no), coalesce(sold.b, delinv.b), coalesce(sold.at, delinv.at),
         coalesce(rep.n, 0), rep.bs, rep.last_at, rep.last_by, rep.last_note,
         nt.status, nt.note, np.full_name, nt.updated_at, rp.tag, rp.grams_in
  from cand c
  left join lateral (select s.* from amarsoft_stock s where s.tag = c.t order by s.updated_at desc limit 1) st on true
  left join live on live.t = c.t
  left join sold on sold.t = c.t
  left join delinv on delinv.t = c.t
  left join rep on rep.t = c.t
  left join ent on c.t ~ '^\d{8}$' and ent.b = left(c.t, 2) and ent.n = right(c.t, 6)::bigint
  left join stock_issue_notes nt on nt.tag = c.t
  left join profiles np on np.id = nt.updated_by
  -- انمسح مستندها وتدخّلت قطعة بنفس النوع والعيار والمورد ووزن قريب (±20%) في نفس الفرع خلال يومين = غالباً نفس القطعة بباركود جديد
  -- (انعاد وزنها ولا تصلّحت). الليبل القديم لازم يتبدّل بالجديد.
  left join lateral (
    select n.tag, n.grams_in from amarsoft_stock n
    where ent.del_at is not null and n.branch_code = st.branch_code and n.tag <> c.t and n.in_stock
      and n.type_name is not distinct from st.type_name and n.karat is not distinct from st.karat
      and n.supplier_code is not distinct from st.supplier_code
      and abs(n.grams_in - st.grams_in) <= greatest(st.grams_in * 0.2, 0.5)
      and n.received_on between (ent.del_at at time zone 'Africa/Tripoli')::date and (ent.del_at at time zone 'Africa/Tripoli')::date + 2
    order by abs(n.grams_in - coalesce(st.grams_in, 0)) limit 1) rp on true
  -- قطعة في المخزون والبلاغ من نفس فرعها = تمام (غالباً الموظف غلط في الرقم) — ما نعرضوهاش.
  where not (live.t is not null and coalesce(rep.bs, '{}') <@ live.bs);
end $$;
revoke all on function public.stock_issues() from public, anon;
grant execute on function public.stock_issues() to authenticated;

-- تنبيه صفحة المحلات: قطع اختفت من المخزون بلا فاتورة بيع آخر يومين، وبلاغات الموظفين المفتوحة.
create or replace function public.stock_issues_recent() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'supervisor') or public.has_role(auth.uid(), 'manager') then
    jsonb_build_object(
      'vanished', (select count(distinct s.tag) from amarsoft_stock s
                   where not s.in_stock and s.sold_on is null and s.updated_at > now() - interval '2 days' and s.updated_at::date > s.first_seen_at::date
                     and not exists (select 1 from amarsoft_stock s2 where s2.tag = s.tag and s2.in_stock)
                     and not exists (select 1 from amarsoft_invoices a, jsonb_array_elements(a.items) i
                                     where a.kind = 'sale' and not a.is_deleted and i->>'tag' = s.tag)
                     and coalesce((select n.status from stock_issue_notes n where n.tag = s.tag), 'note') = 'note'),
      'reports', (select count(distinct r.tag) from stock_issue_reports r left join stock_issue_notes x on x.tag = r.tag
                  where r.reported_at > now() - interval '7 days' and (x.tag is null or x.status = 'note' or r.reported_at > x.updated_at)
                    and not exists (select 1 from amarsoft_stock s where s.tag = r.tag and s.in_stock and s.branch_code = r.branch_code)))
  end
$$;
revoke all on function public.stock_issues_recent() from public, anon;
grant execute on function public.stock_issues_recent() to authenticated;

-- «شيّك قطعة»: لو انمسح مستندها وتدخّلت قطعة شبهها (نفس منطق replaced_by فوق)، نقولو للموظف رقمها الجديد.
create or replace function public.stock_tag_replacement(p_tag text) returns jsonb
language sql stable security definer set search_path = public as $$
  with t as (select public.stock_norm_tag(p_tag) tag),
  st as (select s.* from amarsoft_stock s, t where s.tag = t.tag order by s.updated_at desc limit 1),
  del as (select max(e.at) at from amarsoft_doc_events e, t where e.trn_type = 'TSF' and e.status = 'D' and e.trn_no ~ '^\d+$'
            and t.tag ~ '^\d{8}$' and e.branch_code = left(t.tag, 2) and e.trn_no::bigint = right(t.tag, 6)::bigint)
  select case when auth.uid() is null then null else (
    select jsonb_build_object('tag', n.tag, 'grams', n.grams_in, 'received_on', n.received_on)
    from amarsoft_stock n, st, del
    where del.at is not null and n.branch_code = st.branch_code and n.tag <> st.tag and n.in_stock
      and n.type_name is not distinct from st.type_name and n.karat is not distinct from st.karat
      and n.supplier_code is not distinct from st.supplier_code and abs(n.grams_in - st.grams_in) <= greatest(st.grams_in * 0.2, 0.5)
      and n.received_on between (del.at at time zone 'Africa/Tripoli')::date and (del.at at time zone 'Africa/Tripoli')::date + 2
    order by abs(n.grams_in - st.grams_in) limit 1) end
$$;
revoke all on function public.stock_tag_replacement(text) from public, anon;
grant execute on function public.stock_tag_replacement(text) to authenticated;

-- «شيّك قطعة»: بحث بجزء من الرقم (مثلاً 1713 ← 02001713، 01001713…). الأقرب أول: آخر الرقم يطابق، فرع الموظف، الموجودة.
create or replace function public.stock_tag_search(p_q text, p_limit int default 12)
returns table (tag text, branch_code text, in_stock boolean, type_name text, karat text, grams_in numeric, sold_on date)
language sql stable security definer set search_path = public as $$
  with q as (select regexp_replace(coalesce(p_q, ''), '\D', '', 'g') d),
  me as (select m.code from profiles p join amarsoft_branch_map m on m.branch_id = p.branch_id where p.id = auth.uid())
  select x.tag, x.branch_code, x.in_stock, x.type_name, x.karat, x.grams_in, x.sold_on
  from (
    select distinct on (s.tag) s.* from amarsoft_stock s, q
    where auth.uid() is not null and length(q.d) >= 3 and s.tag like '%' || q.d || '%'
    order by s.tag, s.in_stock desc, s.updated_at desc
  ) x, q
  order by (x.tag like '%' || q.d) desc, (x.branch_code = (select code from me)) desc nulls last, x.in_stock desc, x.tag
  limit greatest(least(coalesce(p_limit, 12), 50), 1)
$$;
revoke all on function public.stock_tag_search(text, int) from public, anon;
grant execute on function public.stock_tag_search(text, int) to authenticated;

-- قطعة انمسحت في الجرد (موجودة في المحل) وأمارسوفت يقول مبيوعة ولا مش موجودة = تطلع في «قطع مختفية» بروحها
-- (مثلاً 05001533: تباعت في فاتورة 685 ورجعت من الزبون بلا فاتورة رجوع).
do $do$
declare d text := pg_get_functiondef('public.stock_issues()'::regprocedure);
begin
  if d ~ 'amarsoft_count_scans' then return; end if;
  d := replace(d, $$    union select rep.t from rep$$,
                  $$    union select rep.t from rep
    union select distinct cs.tag from amarsoft_count_scans cs where not exists (select 1 from live where live.t = cs.tag)$$);
  execute d;
end $do$;

-- «شيّك قطعة» بالوزن: قطعة ليبلها طاح ولا عليها ليبل قطعة ثانية — توزنها وتكتب الوزن (35.42) ويطلعلك كل
-- القطع في أمارسوفت بنفس الوزن تقريباً (±0.05 جم)، الموجودة أول، وفرع الموظف أول.
create or replace function public.stock_weight_search(p_grams numeric, p_karat text default null, p_tol numeric default 0.05)
returns table (tag text, branch_code text, in_stock boolean, type_name text, karat text, grams_in numeric, sold_on date, received_on date, diff numeric)
language sql stable security definer set search_path = public as $$
  with me as (select m.code from profiles p join amarsoft_branch_map m on m.branch_id = p.branch_id where p.id = auth.uid())
  select x.tag, x.branch_code, x.in_stock, x.type_name, x.karat, x.grams_in, x.sold_on, x.received_on, round(abs(x.grams_in - p_grams), 2)
  from (select distinct on (s.tag) s.* from amarsoft_stock s
        where auth.uid() is not null and p_grams > 0 and abs(s.grams_in - p_grams) <= least(greatest(coalesce(p_tol, 0.05), 0.01), 1)
          and (p_karat is null or s.karat = regexp_replace(p_karat, '\D', '', 'g'))
        order by s.tag, s.in_stock desc, s.updated_at desc) x
  order by x.in_stock desc, abs(x.grams_in - p_grams), (x.branch_code = (select code from me)) desc nulls last
  limit 30
$$;
revoke all on function public.stock_weight_search(numeric, text, numeric) from public, anon;
grant execute on function public.stock_weight_search(numeric, text, numeric) to authenticated;

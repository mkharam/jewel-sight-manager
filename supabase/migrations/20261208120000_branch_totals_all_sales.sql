-- وزن الفرع = كل فواتير البيع (بلا المسبوك والكسر بس). البيعات المشتركة («بيعة مشتركة»، «اشرف و محمد»، «محل»…)
-- تطلع من تقييم الموظف وترتيبه، لكن تقعد في أرقام الفرع: الترتيب، الاجتماع، التطوّر والجوايز.
--
-- 1) دوال «أرقام البائعين» (ترتيب الفروع): الفاتورة اللي بلا بائع (قبل نوفمبر 2026 أمارسوفت ما كانش يبعت البائع)
--    تنحسب على بائع فاضي ''، فالأشهر اللي فاتت تطلع فيها أرقام الفروع (بلا موظفين). وحساب «محل» في النوفليين
--    (حساب الفرع المشترك زي «بيعة مشتركة» في الفروع الثانية) يرجع لمجموع الفرع.
-- 2) meeting_branch_trend / meeting_lent_pieces: بلا استثناء الحسابات المشتركة.

create or replace function pg_temp.rep(d text, a text, b text) returns text language plpgsql as $$
begin
  if strpos(d, a) = 0 then raise exception 'pattern not found: %', a; end if;
  return replace(d, a, b);
end $$;

do $$
declare d text;
begin
  -- amarsoft_staff_eval
  d := pg_get_functiondef('public.amarsoft_staff_eval(timestamptz, timestamptz, text)'::regprocedure);
  d := pg_temp.rep(d, 'select a.id, a.branch_code, a.sman, a.kind', 'select a.id, a.branch_code, coalesce(a.sman, '''') sman, a.kind');
  d := pg_temp.rep(d, 'and a.sman is not null and', 'and');
  d := pg_temp.rep(d, 'and not public.amarsoft_is_store_sman(a.branch_code, a.sman)', '');
  d := pg_temp.rep(d, 'coalesce(nullif(pr.full_name, ''''), s.name, t.sman)', 'coalesce(nullif(pr.full_name, ''''), s.name, nullif(t.sman, ''''), ''بلا بائع'')');
  execute d;

  -- amarsoft_staff_eval_extra
  d := pg_get_functiondef('public.amarsoft_staff_eval_extra(timestamptz, timestamptz, text)'::regprocedure);
  d := pg_temp.rep(d, 'select a.id, a.branch_code, a.sman, a.sold_at', 'select a.id, a.branch_code, coalesce(a.sman, '''') sman, a.sold_at');
  d := pg_temp.rep(d, 'and a.sman is not null', '');
  d := pg_temp.rep(d, 'and not public.amarsoft_is_store_sman(a.branch_code, a.sman)', '');
  execute d;

  -- amarsoft_staff_eval_gold
  d := pg_get_functiondef('public.amarsoft_staff_eval_gold(timestamptz, timestamptz, text)'::regprocedure);
  d := pg_temp.rep(d, 'select a.branch_code, a.sman, a.items', 'select a.branch_code, coalesce(a.sman, '''') sman, a.items');
  d := pg_temp.rep(d, 'and a.sman is not null', '');
  d := pg_temp.rep(d, 'and not public.amarsoft_is_store_sman(a.branch_code, a.sman)', '');
  execute d;

  -- amarsoft_staff_detail
  d := pg_get_functiondef('public.amarsoft_staff_detail(timestamptz, timestamptz)'::regprocedure);
  d := pg_temp.rep(d, 'select a.branch_code, a.sman, a.invoice_no', 'select a.branch_code, coalesce(a.sman, '''') sman, a.invoice_no');
  d := pg_temp.rep(d, 'and a.sman is not null', '');
  d := pg_temp.rep(d, 'and not public.amarsoft_is_store_sman(a.branch_code, a.sman)', '');
  execute d;

  -- loyalty_staff_report (بائع فاضي '' زي الباقيين، مش null)
  d := pg_get_functiondef('public.loyalty_staff_report(timestamptz, timestamptz)'::regprocedure);
  d := pg_temp.rep(d, 'select a.branch_code, a.sman,', 'select a.branch_code, coalesce(a.sman, '''') sman,');
  d := pg_temp.rep(d, 'max(coalesce(sm.name, i.sman))', 'max(coalesce(sm.name, nullif(i.sman, ''''), ''بلا بائع''))');
  execute d;
end $$;

-- وزن الفرع للتطوّر وللجوايز: كل فواتير البيع (حتى المشتركة)، بلا المسبوك والكسر. كل سطر ينحسب للفرع اللي كانت
-- عنده القطعة (لو جت للبيعة)، والفواتير تقعد للفرع اللي باع.
create or replace function public.meeting_branch_trend(p_start timestamptz, p_end timestamptz)
returns table(branch_code text, grams numeric, invoices bigint, prev_grams numeric, prev_invoices numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'admins only'; end if;
  return query
  with inv as (
    select a.id, a.branch_code b, a.sold_at, a.sold_at >= p_start cur, a.items
    from amarsoft_invoices a
    where a.kind = 'sale' and not a.is_deleted and a.sold_at >= p_start - interval '3 months' and a.sold_at < p_end
      and not public.amarsoft_internal_customer(a.details->>'customer')
      and a.branch_code not in (select code from amarsoft_branch_map where separate)
  ), ln as (
    select coalesce(public.amarsoft_piece_lender(i.b, it->>'tag', i.sold_at), i.b) b, i.cur,
           coalesce((it->>'grams')::numeric, 0) g
    from inv i, jsonb_array_elements(i.items) it
  ), g as (
    select ln.b, round(coalesce(sum(ln.g) filter (where ln.cur), 0), 1) gc, round(coalesce(sum(ln.g) filter (where not ln.cur), 0) / 3, 1) gp
    from ln group by ln.b
  ), n as (
    select inv.b, count(*) filter (where inv.cur) nc, round(count(*) filter (where not inv.cur) / 3.0, 1) np from inv group by inv.b
  )
  select coalesce(g.b, n.b), coalesce(g.gc, 0), coalesce(n.nc, 0), coalesce(g.gp, 0), coalesce(n.np, 0)
  from g full join n on n.b = g.b;
end $$;

-- للاجتماع: القطع اللي جت من فرع ثاني وانباعت (حتى على الحساب المشترك) — الوزن يرجع لفرعها.
create or replace function public.meeting_lent_pieces(p_start timestamptz, p_end timestamptz)
returns table(branch_code text, sman text, invoice_no text, invoice_date date, tag text, grams numeric, lender text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'admins only'; end if;
  return query
  select a.branch_code, a.sman, a.invoice_no, a.invoice_date, it->>'tag', coalesce((it->>'grams')::numeric, 0),
         public.amarsoft_piece_lender(a.branch_code, it->>'tag', a.sold_at)
  from amarsoft_invoices a, jsonb_array_elements(a.items) it
  where a.kind = 'sale' and not a.is_deleted and a.sold_at >= p_start and a.sold_at < p_end
    and not public.amarsoft_internal_customer(a.details->>'customer')
    and a.branch_code not in (select code from amarsoft_branch_map where separate)
    and it->>'tag' is not null
    and public.amarsoft_piece_lender(a.branch_code, it->>'tag', a.sold_at) is not null
  order by a.invoice_date, a.invoice_no;
end $$;

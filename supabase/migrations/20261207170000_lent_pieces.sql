-- قطعة فرع ثاني انباعت عندك («جابها للبيعة»): الفرع يطلب قطعة في القروب، الفرع اللي عنده يبعتها، وتنباع عنده.
-- الوزن يقعد للفرع اللي كانت عنده القطعة (يتقسم على موظفينه في الاجتماع)، والفرع اللي باعها ما ياخذش وزنها.
-- الفاتورة نفسها (عددها، الزبون، الولاء، الوقت) تقعد للبياع اللي دارها.
--
-- كيف نعرفوها من أمارسوفت: القطعة في مخزون الفرع اللي باعها وصلته (received_on) قبل البيعة بـ7 أيام ولا أقل، وفي
-- مخزون فرع ثاني نفس الباركود طلع منه (sold_on) في نفس اليوم (ولا قبله بيوم) وكان عنده من قبل. القطع اللي تحوّلت
-- من زمان (ترتيب البضاعة بين الفروع) تقعد للفرع اللي باعها — مثلاً قطع النوفليين اللي وصلت حي الأندلس في يناير.

-- الفرع اللي كانت عنده القطعة، لو جت للفرع p_branch من فرع ثاني قبل البيعة بـ7 أيام ولا أقل — وإلا null.
create or replace function public.amarsoft_piece_lender(p_branch text, p_tag text, p_sold_at timestamptz)
returns text language sql stable security definer set search_path = public as $$
  select src.branch_code
  from amarsoft_stock me
  join amarsoft_stock src on src.tag = me.tag and src.branch_code <> me.branch_code
  where p_tag is not null and me.tag = p_tag and me.branch_code = p_branch
    and me.received_on is not null
    and (p_sold_at at time zone 'Africa/Tripoli')::date - me.received_on between 0 and 7
    and src.sold_on between me.received_on - 1 and me.received_on
    and src.received_on < me.received_on
    and src.branch_code not in (select code from amarsoft_branch_map where separate)
  order by src.sold_on desc, src.received_on desc
  limit 1
$$;
revoke execute on function public.amarsoft_piece_lender(text, text, timestamptz) from public, anon;
grant execute on function public.amarsoft_piece_lender(text, text, timestamptz) to authenticated;

-- وزن الفرع للتطوّر وللجوايز: كل سطر ينحسب للفرع اللي كانت عنده القطعة (لو جت للبيعة)، والفواتير تقعد للفرع اللي باع.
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
      and not exists (select 1 from amarsoft_salesmen s where s.shared and s.branch_code = a.branch_code and s.sman = a.sman)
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

-- للاجتماع: القطع اللي جت من فرع ثاني وانباعت (سطر لكل قطعة) — الوزن يطلع من البياع ويتقسم على موظفين الفرع اللي كانت عنده.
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
    and not exists (select 1 from amarsoft_salesmen s where s.shared and s.branch_code = a.branch_code and s.sman = a.sman)
    and it->>'tag' is not null
    and public.amarsoft_piece_lender(a.branch_code, it->>'tag', a.sold_at) is not null
  order by a.invoice_date, a.invoice_no;
end $$;
revoke execute on function public.meeting_lent_pieces(timestamptz, timestamptz) from public, anon;
grant execute on function public.meeting_lent_pieces(timestamptz, timestamptz) to authenticated;

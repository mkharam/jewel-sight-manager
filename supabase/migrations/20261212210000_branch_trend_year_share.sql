-- «التطوّر» (ديسمبر 2026، المالك): الفرع ينقارن بعادته في السنة، مش بالثلاث شهور. prev_grams = نصيبه المعتاد من بيع
-- الفروع في الـ12 شهر اللي قبل × بيع الفروع كلهم في الفترة هذي = «الوزن اللي كان يبيعه لو باع على قد عادته».
-- grams ÷ prev_grams = نصيبه الشهر هذا ÷ نصيبه المعتاد: الموسم (رمضان، الأعياد) ونص الشهر يجوا على الكل فما يأثروش،
-- والشهر الغريب ما يحرّكش متوسط سنة. prev_invoices نفس الشي بعدد الفواتير.
create or replace function public.meeting_branch_trend(p_start timestamptz, p_end timestamptz)
returns table(branch_code text, grams numeric, invoices bigint, prev_grams numeric, prev_invoices numeric)
language plpgsql stable security definer set search_path = public
as $function$
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'admins only'; end if;
  return query
  with inv as (
    select a.id, a.branch_code b, a.sold_at, a.sold_at >= p_start cur, a.items
    from amarsoft_invoices a
    where a.kind = 'sale' and not a.is_deleted and a.sold_at >= p_start - interval '12 months' and a.sold_at < p_end
      and not public.amarsoft_internal_customer(a.details->>'customer')
      and a.branch_code not in (select code from amarsoft_branch_map where separate)
  ), ln as (
    select coalesce(public.amarsoft_piece_lender(i.b, it->>'tag', i.sold_at), i.b) b, i.cur,
           coalesce((it->>'grams')::numeric, 0) g
    from inv i, jsonb_array_elements(i.items) it
  ), g as (
    select ln.b, coalesce(sum(ln.g) filter (where ln.cur), 0) gc, coalesce(sum(ln.g) filter (where not ln.cur), 0) gy
    from ln group by ln.b
  ), n as (
    select inv.b, count(*) filter (where inv.cur) nc, count(*) filter (where not inv.cur) ny from inv group by inv.b
  ), tg as (select sum(g.gc) c, nullif(sum(g.gy), 0) y from g),
  tn as (select sum(n.nc) c, nullif(sum(n.ny), 0) y from n)
  select coalesce(g.b, n.b), round(coalesce(g.gc, 0), 1), coalesce(n.nc, 0),
         round(coalesce(tg.c * g.gy / tg.y, 0), 1), round(coalesce(tn.c * n.ny / tn.y, 0), 1)
  from g full join n on n.b = g.b cross join tg cross join tn;
end $function$;
revoke all on function public.meeting_branch_trend(timestamptz, timestamptz) from public, anon;
grant execute on function public.meeting_branch_trend(timestamptz, timestamptz) to authenticated;

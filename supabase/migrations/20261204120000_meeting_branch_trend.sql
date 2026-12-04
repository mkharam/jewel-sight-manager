-- «جوايز الشهر»: كل فرع قدام نفسه — وزنه وفواتيره في الفترة، ومتوسط الثلاث شهور اللي قبلها.
-- بيعات الحسابات المشتركة («بيعة مشتركة» — جملة) ما تنحسبش، باش فاتورة جملة وحدة ما تطلّعش فرع فوق.
create or replace function public.meeting_branch_trend(p_start timestamptz, p_end timestamptz)
returns table (branch_code text, grams numeric, invoices bigint, prev_grams numeric, prev_invoices numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'admins only'; end if;
  return query
  with x as (
    select a.branch_code b, a.sold_at >= p_start cur,
           (select coalesce(sum(coalesce((it->>'grams')::numeric, 0)), 0) from jsonb_array_elements(a.items) it) g
    from amarsoft_invoices a
    where a.kind = 'sale' and not a.is_deleted and a.sold_at >= p_start - interval '3 months' and a.sold_at < p_end
      and a.branch_code not in (select code from amarsoft_branch_map where separate)
      and not exists (select 1 from amarsoft_salesmen s where s.shared and s.branch_code = a.branch_code and s.sman = a.sman)
  )
  select b, round(coalesce(sum(g) filter (where cur), 0), 1), count(*) filter (where cur),
         round(coalesce(sum(g) filter (where not cur), 0) / 3, 1), round(count(*) filter (where not cur) / 3.0, 1)
  from x group by b;
end $$;
revoke all on function public.meeting_branch_trend(timestamptz, timestamptz) from public, anon;
grant execute on function public.meeting_branch_trend(timestamptz, timestamptz) to authenticated;

-- «جايزة فتح يوم الجمعة»: كل يوم جمعة في الفترة، كل فرع فتح فيه (فيه فواتير)، ومين باع فيه.
-- اللي جا وما باعش ما يبانش هنا — الصفحة تخلّي الإدارة تزيده باليد.
create or replace function public.meeting_fridays(p_start timestamptz, p_end timestamptz)
returns table (day date, branch_code text, sman text, salesman_name text, shared boolean, invoices bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'admins only'; end if;
  return query
  select (a.sold_at at time zone 'Africa/Tripoli')::date, a.branch_code, a.sman, max(coalesce(s.name, a.sman)), coalesce(bool_or(s.shared), false), count(*)
  from amarsoft_invoices a
  left join amarsoft_salesmen s on s.branch_code = a.branch_code and s.sman = a.sman
  where a.kind = 'sale' and not a.is_deleted and a.sold_at >= p_start and a.sold_at < p_end
    and extract(dow from (a.sold_at at time zone 'Africa/Tripoli')) = 5
    and a.branch_code not in (select code from amarsoft_branch_map where separate)
  group by 1, 2, 3;
end $$;
revoke all on function public.meeting_fridays(timestamptz, timestamptz) from public, anon;
grant execute on function public.meeting_fridays(timestamptz, timestamptz) to authenticated;

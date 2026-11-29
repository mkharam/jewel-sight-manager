-- loyalty_branch_report بتاريخ بداية ونهاية (باش صفحة الولاء تقدر تختار شهر بعينه).
-- نفس الدالة بالضبط، منسوخة من تعريفها الحالي: «آخر p_days يوم» صارت [p_start, p_end).
do $do$
declare d text := pg_get_functiondef('public.loyalty_branch_report(int)'::regprocedure);
begin
  d := replace(d, 'FUNCTION public.loyalty_branch_report(p_days integer DEFAULT 30)', 'FUNCTION public.loyalty_branch_report_range(p_start timestamptz, p_end timestamptz)');
  d := replace(d, 'now() - make_interval(days => greatest(p_days, 1))', 'p_start');
  d := regexp_replace(d, '([a-z_.]+) >= \(select t from since\)', '\1 >= p_start and \1 < p_end', 'g');
  if d ~ 'p_days' then raise exception 'p_days still referenced'; end if;
  execute d;
end $do$;
revoke execute on function public.loyalty_branch_report_range(timestamptz, timestamptz) from public, anon;
grant execute on function public.loyalty_branch_report_range(timestamptz, timestamptz) to authenticated;

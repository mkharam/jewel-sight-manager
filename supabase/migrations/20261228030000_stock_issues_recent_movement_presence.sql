-- رقم «قطع مختفية» على التبويب (stock_issues_recent): القطعة «طلعت» حسب حركاتها (amarsoft_row_present)، مش رصيد stk4wd.
-- بعد ما المزامنة بدت تبعت mv_*، كل الصفوف تحدّث updated_at متاعها، فالرصيد المخزّن الغلط طلّع 229 «اختفت في آخر يومين».
do $$
declare d text := pg_get_functiondef('public.stock_issues_recent()'::regprocedure); n text;
begin
  n := replace(d, 'where not s.in_stock and s.sold_on is null', 'where not amarsoft_row_present(s) and s.sold_on is null');
  n := replace(n, 'where s2.tag = s.tag and s2.in_stock)', 'where s2.tag = s.tag and amarsoft_row_present(s2))');
  n := replace(n, 'where s.tag = r.tag and s.in_stock and s.branch_code = r.branch_code)', 'where s.tag = r.tag and amarsoft_row_present(s) and s.branch_code = r.branch_code)');
  if position('in_stock' in n) > 0 then raise exception 'pattern mismatch'; end if;
  execute n;
end $$;

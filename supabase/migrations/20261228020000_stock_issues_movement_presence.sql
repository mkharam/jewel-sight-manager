-- «قطع مختفية» (stock_issues) و«جرد بالصور» (branch_photo_inventory): القطعة «في المخزون» تتحسب من حركاتها
-- (amarsoft_row_present)، زي ما شاشة البيع في أمارسوفت تشوفها — مش من رصيد stk4wd المخزّن اللي فيه أغلاط.
-- قبل هذا، قطع موجودة (زي قطع الفاتورة التجريبية 1359) كانت تطلع «مختفية».
do $$
declare d text; n text;
begin
  d := pg_get_functiondef('public.stock_issues()'::regprocedure);
  n := replace(d, 'live as (select s.tag t, array_agg(s.branch_code order by s.branch_code) bs from amarsoft_stock s where s.in_stock group by s.tag)',
                  'live as (select s.tag t, array_agg(s.branch_code order by s.branch_code) bs from amarsoft_stock s where amarsoft_row_present(s) group by s.tag)');
  n := replace(n, 'n.tag <> c.t and n.in_stock', 'n.tag <> c.t and amarsoft_row_present(n.*)');
  if position('s.in_stock' in n) > 0 or position('n.in_stock' in n) > 0 then raise exception 'stock_issues: pattern mismatch'; end if;
  execute n;

  d := pg_get_functiondef('public.branch_photo_inventory(text)'::regprocedure);
  n := replace(d, 'am as (select tag, max(type_name) t, max(karat) k, sum(grams) g from amarsoft_stock where branch_code = p_branch and in_stock group by tag)',
                  'am as (select s.tag, max(s.type_name) t, max(s.karat) k, sum(coalesce(nullif(s.grams, 0), nullif(s.mv_grams, 0), s.grams_in)) g from amarsoft_stock s where s.branch_code = p_branch and amarsoft_row_present(s) group by s.tag)');
  n := replace(n, 'live as (select tag, array_agg(distinct branch_code) b from amarsoft_stock where in_stock group by tag)',
                  'live as (select s.tag, array_agg(distinct s.branch_code) b from amarsoft_stock s where amarsoft_row_present(s) group by s.tag)');
  if position('and in_stock' in n) > 0 or position('where in_stock' in n) > 0 then raise exception 'branch_photo_inventory: pattern mismatch'; end if;
  execute n;
end $$;

-- «آخر التغييرات» (stock_recent_changes): «القطعة في المخزون» تتحسب من حركاتها (amarsoft_row_present)، زي ما شاشة البيع
-- في أمارسوفت تشوفها — مش من رصيد stk4wd المخزّن اللي فيه أغلاط. هكي فاتورة تجريبية انمسحت ما تطلعش «والقطعة مش في المخزون».
do $$
declare d text := pg_get_functiondef('public.stock_recent_changes(integer)'::regprocedure);
declare n text;
begin
  n := replace(d, $a$s.tag = e.branch_code || lpad(e.trn_no, 6, '0') and s.in_stock))$a$, $a$s.tag = e.branch_code || lpad(e.trn_no, 6, '0') and amarsoft_row_present(s)))$a$);
  n := replace(n, $a$s.tag = i->>'tag' and s.in_stock),$a$, $a$s.tag = i->>'tag' and amarsoft_row_present(s)),$a$);
  if position('and s.in_stock)' in n) > 0 then raise exception 'pattern mismatch'; end if;
  execute n;
end $$;
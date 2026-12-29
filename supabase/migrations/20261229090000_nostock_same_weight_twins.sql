-- «موجودة و No Stock»:
-- 1) twins: القطع اللي مازالت في المخزون بنفس الوزن (±0.02) والعيار. لو القطعة «مبيوعة» وهي في المحل،
--    الأرجح وحدة منهم هي اللي انباعت فعلاً والموظف مسح الليبل الغلط (مثال: 01001510 ↔ 01001291، 142.69 جم).
-- 2) قطعة ما عندهاش سطر في stk4wd لكن مستند إدخالها انمسح (01000150) = «مستند إدخالها انمسح».
do $$
declare d text := pg_get_functiondef('public.stock_nostock_present()'::regprocedure); n text;
begin
  n := replace(d, 'n.status note_status, n.note note_text',
    '(select jsonb_agg(t order by t.received_on desc) from (
         select o.tag, o.branch_code br, o.type_name, o.received_on, o.grams_in,
                exists (select 1 from products p where amarsoft_tag_key(p.barcode_value) = o.tag and p.status = ''available'') in_app
           from amarsoft_stock o
          where h.grams_in is not null and o.tag <> e.tag and amarsoft_row_present(o)
            and abs(o.grams_in - h.grams_in) <= 0.02 and o.karat is not distinct from h.karat
          limit 3) t) twins,
      n.status note_status, n.note note_text');
  n := replace(n, 'case when x.home_br is null then ''unknown_tag''',
                  'case when x.home_br is null and x.entry_del is not null then ''entry_deleted''
           when x.home_br is null then ''unknown_tag''');
  if n = d or position(' twins,' in n) = 0 then raise exception 'pattern mismatch'; end if;
  execute n;
end $$;
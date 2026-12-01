-- «المشاكل»: الكراسة — فروع ما صوّروش كراسة أمس، وصور لسه ما تسجّلتش.
-- يشتغلوا بس بعد ما تبدا تُستعمل (أول صورة) باش ما يزعّجوش قبل.
do $do$
declare d text := pg_get_functiondef('public.ops_problems()'::regprocedure);
begin
  if d !~ 'notebook_missing' then
    d := replace(d, $$  begin
    j := public.stock_issues_recent();$$, $$  begin
    if exists (select 1 from notebook_pages) then
      select string_agg(regexp_replace(coalesce(b.name, m.code), '^\d+\s*-\s*', ''), '، '), count(*) into t, n
      from amarsoft_branch_map m left join branches b on b.id = m.branch_id
      where not m.separate and not exists (select 1 from notebook_pages p where p.branch_code = m.code and p.day = (now() at time zone 'Africa/Tripoli')::date - 1);
      if n > 0 then
        out := out || jsonb_build_object('key', 'notebook_missing', 'level', 'amber', 'count', n, 'title', n || ' فرع ما صوّرش الكراسة أمس',
          'detail', t || ' — المصروفات ودفعات الديون متاع أمس ما وصلتش.', 'link', '/notebook');
      end if;
      select count(*) into n from notebook_pages where status = 'new' and day < (now() at time zone 'Africa/Tripoli')::date;
      if n > 0 then
        out := out || jsonb_build_object('key', 'notebook_pending', 'level', 'amber', 'count', n, 'title', n || ' صورة كراسة لسه ما تسجّلتش',
          'detail', 'افتح «الكراسة»، اقرا الصورة بالذكاء، وسجّل المصروفات والدفعات.', 'link', '/notebook');
      end if;
    end if;
  exception when others then null; end;

  begin
    j := public.stock_issues_recent();$$);
  end if;
  execute d;
end $do$;

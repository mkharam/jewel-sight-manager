-- Count: pieces Amarsoft has at zero but never sold (stale closing balance, still in the shop) are expected too,
-- marked 'zero_no_sale' so a gap there reads as an Amarsoft balance issue, not lost goods.
create or replace function public.amarsoft_count_result(p_count_id uuid)
returns table(tag text, result text, type_name text, karat text, grams numeric, in_branch text, sold_on date,
              scanned_at timestamptz, note text, other_branch text)
language sql stable security definer set search_path to 'public' as $function$
  with c as (select * from amarsoft_counts where id = p_count_id and public.is_manager_or_admin(auth.uid())),
  expected as (
    select s.* from amarsoft_stock s, c where s.branch_code = c.branch_code and amarsoft_row_present(s)
      and (s.in_stock or not exists (select 1 from amarsoft_stock o where o.tag = s.tag and o.in_stock))),
  scans as (select sc.* from amarsoft_count_scans sc, c where sc.count_id = c.id)
  select e.tag, case when sc.tag is null then 'missing' else 'found' end, e.type_name, e.karat,
         coalesce(nullif(e.grams, 0), e.grams_in), e.branch_code, null::date, sc.scanned_at,
         case when not e.in_stock then 'zero_no_sale' when sc.tag is null and o.branch_code is not null then 'also_in' end,
         o.branch_code
  from expected e left join scans sc on sc.tag = e.tag
  left join lateral (select s.branch_code from amarsoft_stock s where s.tag = e.tag and s.in_stock and s.branch_code <> e.branch_code
                     limit 1) o on true
  union all
  select sc.tag, 'extra', st.type_name, st.karat, coalesce(nullif(st.grams, 0), st.grams_in), st.branch_code, st.sold_on,
         sc.scanned_at,
         case when st.tag is null then 'not_in_amarsoft'
              when st.in_stock then 'other_branch'
              when st.sold_on is null then 'zero_no_sale'
              else 'sold' end,
         case when st.in_stock then st.branch_code end
  from scans sc
  left join lateral (select * from amarsoft_stock s where s.tag = sc.tag order by s.in_stock desc, s.updated_at desc limit 1) st on true
  where not exists (select 1 from expected e where e.tag = sc.tag);
$function$;

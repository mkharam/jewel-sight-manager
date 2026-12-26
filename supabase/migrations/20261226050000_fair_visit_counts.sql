-- عدد البيعات العادل في الجوايز والمتصدرين (المالك، ديسمبر 2026):
--  1) فواتير نفس الزبون (نفس الرقم) عند نفس البائع في نفس اليوم = بيعة وحدة. الوزن والقطع و«في وقتها» ما يتبدّلوش.
--  2) «زبون رجع» = شرى في يوم قبل، مش فاتورة ثانية في نفس اليوم.
--  3) اسم الفرع مكتوب مكان الزبون («القادسية») = الزبون ما تسجّلش.
-- نفس القاعدة على الشهور اللي قبل، باش «تطوّر» و«تحسّن» يقعدوا عادلين.
create or replace function public.amarsoft_shop_customer(p_name text)
returns boolean language sql immutable set search_path = public as $$
  select btrim(coalesce(p_name, '')) in ('القادسية','القادسيه','القاسية','القاسيه','حي الأندلس','حي الاندلس','الأندلس','الاندلس',
                                         'النوفليين','الجرابة','الجرابه','جرابة','جرابه','بن عاشور')
$$;
revoke all on function public.amarsoft_shop_customer(text) from public, anon;
grant execute on function public.amarsoft_shop_customer(text) to authenticated;

create or replace function pg_temp.patch(sig text, pairs text[]) returns void language plpgsql as $f$
declare d text := pg_get_functiondef(sig::regprocedure); i int;
begin
  for i in 1..array_length(pairs, 1) by 2 loop
    if strpos(d, pairs[i]) = 0 then raise exception 'pattern not found in %: %', sig, pairs[i]; end if;
    d := replace(d, pairs[i], pairs[i+1]);
  end loop;
  execute d;
end $f$;

do $do$
declare nm1 text := $q$nullif(btrim(coalesce(a.details->>'customer', '')), '') cname$q$;
 nm2 text := $q$case when not public.amarsoft_shop_customer(a.details->>'customer') then nullif(btrim(coalesce(a.details->>'customer', '')), '') end cname$q$;
 p1 text := $q$case when length(regexp_replace(coalesce(a.details->>'phone', ''), '\D', '', 'g')) >= 9$q$;
 p2 text := $q$case when not public.amarsoft_shop_customer(a.details->>'customer') and length(regexp_replace(coalesce(a.details->>'phone', ''), '\D', '', 'g')) >= 9$q$;
 v text := $q$  inv as (
    -- first1: أول فاتورة لنفس الزبون عند نفس البائع في نفس اليوم = البيعة؛ الباقي تكملة ليها.
    select i0.*, row_number() over (partition by i0.branch_code, coalesce(i0.sman, ''), coalesce(i0.p9, i0.id::text), (i0.sold_at at time zone 'Africa/Tripoli')::date
                                    order by (i0.cname is null), i0.sold_at, i0.id) = 1 first1
    from inv0 i0
  ),
$q$;
 r1 text := 'f.first_at < i.sold_at'; r2 text := $q$(f.first_at at time zone 'Africa/Tripoli')::date < (i.sold_at at time zone 'Africa/Tripoli')::date$q$;
 b1 text := 'filter (where i.cname is not null and i.p9 is not null)'; b2 text := 'filter (where i.first1 and i.cname is not null and i.p9 is not null)';
 c1 text := 'filter (where c.has_card)'; c2 text := 'filter (where i.first1 and c.has_card)';
 d1 text := 'filter (where i.cname is null and i.p9 is not null)'; d2 text := 'filter (where i.first1 and i.cname is null and i.p9 is not null)';
begin
 perform pg_temp.patch('public.leaderboard_quality(timestamptz, timestamptz, date)', array['with inv as (','with inv0 as (',nm1,nm2,p1,p2,'  crd as (',v||'  crd as (',r1,r2,
  E'bool_or(coalesce(sm.is_manager, false)),\n         count(*),',E'bool_or(coalesce(sm.is_manager, false)),\n         count(*) filter (where i.first1),',b1,b2,c1,c2,d1,d2]);
 perform pg_temp.patch('public.meeting_staff(timestamptz, timestamptz, integer)', array['with inv as (','with inv0 as (',nm1,nm2,p1,p2,'  cards as (',v||'  cards as (',r1,r2,
  E'max(coalesce(sm.name, i.sman)),\n         count(*), count(*) filter (where i.cname is not null and not i.internal), count(*) filter (where i.p9',E'max(coalesce(sm.name, i.sman)),\n         count(*) filter (where i.first1), count(*) filter (where i.first1 and i.cname is not null and not i.internal), count(*) filter (where i.first1 and i.p9',
  'filter (where i.cname is not null and i.p9 is not null and not i.internal)','filter (where i.first1 and i.cname is not null and i.p9 is not null and not i.internal)',
  'filter (where not i.internal and c.lvl)','filter (where i.first1 and not i.internal and c.lvl)','filter (where not i.internal and c.stm)','filter (where i.first1 and not i.internal and c.stm)',
  'filter (where not i.internal and (c.lvl or c.stm))','filter (where i.first1 and not i.internal and (c.lvl or c.stm))']);
 perform pg_temp.patch('public.manager_team_rates(timestamptz, timestamptz, date, boolean)', array[E'with inv as (\n    select a.branch_code,',E'with inv0 as (\n    select a.id, a.sman, a.sold_at, a.branch_code,',nm1,nm2,p1,p2,'  crd as (',v||'  crd as (',
  'select i.branch_code, count(*),','select i.branch_code, count(*) filter (where i.first1),',b1,b2,c1,c2,d1,d2]);
 perform pg_temp.patch('public.meeting_branch_trend(timestamptz, timestamptz)', array['a.sold_at >= p_start cur, a.items',
  $q$a.sold_at >= p_start cur, a.items,
           case when not public.amarsoft_shop_customer(a.details->>'customer') and length(regexp_replace(coalesce(a.details->>'phone', ''), '\D', '', 'g')) >= 9
                then right(regexp_replace(a.details->>'phone', '\D', '', 'g'), 9) || (a.sold_at at time zone 'Africa/Tripoli')::date::text || coalesce(a.sman, '')
                else a.id::text end visit$q$,
  'count(*) filter (where inv.cur) nc, count(*) filter (where not inv.cur) ny','count(distinct inv.visit) filter (where inv.cur) nc, count(distinct inv.visit) filter (where not inv.cur) ny']);
end $do$;

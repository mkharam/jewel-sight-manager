-- الشريط الأحمر في الرئيسية والمشاكل («ربط بطاقات الولاء واقف»): قبل كان يتفقّد دخول حسابات مدراء الفروع في MSTRMND،
-- والربط توا بالمفتاح وما عادش يستعملهم. صار يتفقّد الربط نفسه: آخر دورة طاحت (last_error)، ولا ما دارش من ساعة.
create or replace function pg_temp.rep(d text, a text, b text) returns text language plpgsql as $$
begin
  if strpos(d, a) = 0 then raise exception 'pattern not found: %', a; end if;
  return replace(d, a, b);
end $$;

do $$
declare d text;
begin
  d := pg_get_functiondef('public.ops_problems()'::regprocedure);
  d := pg_temp.rep(d, 'select count(*) into n from mstrmnd_auth where last_error is not null and id > 1000;',
    'select count(*) into n from mstrmnd_sync_settings ms
     where ms.id = 1 and ms.mode = ''live'' and (ms.last_error is not null or ms.last_run_at < now() - interval ''1 hour'');');
  d := pg_temp.rep(d, 'jsonb_build_object(''key'', ''mstrmnd'', ''level'', ''red'', ''count'', n, ''title'', ''ربط بطاقات الولاء واقف في '' || n || '' فرع'',',
    '(select jsonb_build_object(''key'', ''mstrmnd'', ''level'', ''red'', ''title'', ''ربط بطاقات الولاء واقف'',');
  d := pg_temp.rep(d, '''detail'', ''الفواتير ما توصلش لبطاقات الزبائن — لازم دخول جديد لـ MSTRMND.'', ''link'', ''/loyalty'');',
    '''detail'', ''الفواتير ما توصلش لبطاقات الزبائن. '' || case
          when ms.last_error ilike any (array[''%401%'', ''%403%'', ''%api key%'']) then ''مفتاح MSTRMND تبدّل ولا انمسح: حط الجديد في أسرار Supabase (MSTRMND_API_KEY).''
          when ms.last_error is not null then ''السبب: '' || left(ms.last_error, 120)
          else ''آخر دورة ناجحة '' || to_char(ms.last_run_at at time zone ''Africa/Tripoli'', ''DD/MM HH24:MI'') end,
        ''link'', ''/loyalty'') from mstrmnd_sync_settings ms where ms.id = 1);');
  execute d;
end $$;

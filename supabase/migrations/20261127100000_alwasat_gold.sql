-- مصدر ثاني لسعر الكسر غير «بكم»: بوابة الوسط (alwasat.ly) تنشر كل يوم «أسعار الذهب في ليبيا <اليوم> (<التاريخ>)»
-- فيها سعر كسر عيار 18 مساءً. السيرفر يقدر يقراها (مش Cloudflare). كل ساعة نقراو صفحة الوسم ونجيبو أي مقال جديد.
-- كسر 21 ما يتكتبش في المقال: نحسبوه من 18 (× 7/6 = نفس نسبة الذهب الصافي، زي ما «بكم» يسعّرهم بالضبط).
create table if not exists public.alwasat_requests (id bigint primary key, kind text not null, url text not null,
  created_at timestamptz not null default now());
alter table public.alwasat_requests enable row level security;
revoke all on public.alwasat_requests from anon, authenticated;

create or replace function public.alwasat_collect() returns void
language plpgsql security definer set search_path = public as $$
declare r record; t text; k18 numeric; d date; ids text[]; ua jsonb := '{"User-Agent":"Mozilla/5.0 (Windows NT 10.0; Win64; x64)"}';
  months text[] := array['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
  m text[];
begin
  for r in select q.*, h.status_code, h.content from alwasat_requests q join net._http_response h on h.id = q.id loop
    begin
      if r.status_code = 200 and r.kind = 'tag' then
        -- المقالات اللي ما عندناش (آخر 40 يوم)، 10 في المرة.
        select array_agg(x.id) into ids from (
          select distinct mm[1] id from regexp_matches(r.content, 'href="/news/(\d+)"><h4[^>]*>أسعار الذهب في ليبيا', 'g') mm
          where not exists (select 1 from ly_gold_market g where g.url = 'https://alwasat.ly/news/' || mm[1])
            and not exists (select 1 from alwasat_requests q where q.url = 'https://alwasat.ly/news/' || mm[1])
          order by 1 desc limit 10) x;
        insert into alwasat_requests (id, kind, url)
        select net.http_get('https://alwasat.ly/news/' || i, headers := ua, timeout_milliseconds := 20000), 'article', 'https://alwasat.ly/news/' || i
        from unnest(coalesce(ids, '{}')) i;
      elsif r.status_code = 200 and r.kind = 'article' then
        t := regexp_replace(regexp_replace(regexp_replace(r.content, '<script.*?</script>', '', 'g'), '<[^>]+>', ' ', 'g'), '\s+', ' ', 'g');
        m := regexp_match(t, 'أسعار الذهب في ليبيا \S+ \((\d{1,2}) (\S+) (\d{4})\)');
        k18 := substring(t from 'كسر الذهب[^0-9]{0,40}?(?:18[^0-9]{1,15})?([0-9]{3,4}(?:\.[0-9]+)?) ?دينار')::numeric;
        if m is not null and array_position(months, m[2]) is not null and k18 between 300 and 5000 then
          d := make_date(m[3]::int, array_position(months, m[2]), m[1]::int);
          insert into ly_gold_market (url, observed_at, kasr18, kasr21, source, recorded_by)
          values (r.url, (d + time '19:00') at time zone 'Africa/Tripoli', k18, round(k18 * 7 / 6 * 2) / 2, 'alwasat', null)
          on conflict (url) do nothing;
        end if;
      end if;
    exception when others then null;
    end;
    delete from alwasat_requests where id = r.id;
  end loop;
  delete from alwasat_requests where created_at < now() - interval '1 hour';
  insert into alwasat_requests (id, kind, url)
  select net.http_get(u, headers := ua, timeout_milliseconds := 20000), 'tag', u
  from (values ('https://alwasat.ly/news/tags?tag=%D8%B3%D8%B9%D8%B1+%D9%83%D8%B3%D8%B1+%D8%A7%D9%84%D8%B0%D9%87%D8%A8')) v(u);
end $$;
revoke all on function public.alwasat_collect() from public, anon, authenticated;

-- كل ساعة (الوسط ينشر مرة في اليوم، عادة العشية). أول مرات تجيب أرشيف الشهر اللي فات.
select cron.unschedule('alwasat-gold') where exists (select 1 from cron.job where jobname = 'alwasat-gold');
select cron.schedule('alwasat-gold', '17 * * * *', $$select public.alwasat_collect()$$);

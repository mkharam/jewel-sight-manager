-- تنبيه «ربط بطاقات الولاء واقف» في «المشاكل المفتوحة»: نفس قاعدة الشريط الأحمر (src/lib/mstrmndHealth.ts).
-- * قبل: أي دورة وحدة تطيح تطلع أحمر. توا: بس لو ما فيش دورة ناجحة من 25 دقيقة (دورتين ورا بعض؛ الربط كل 10 دقايق).
-- * قبل: أي 403 يطلع «المفتاح تبدّل»، حتى لو الحساب موقوف (22–23 ديسمبر 2026: «Service is blocked»). توا كل سبب برسالته.
create or replace function pg_temp.rep(d text, a text, b text) returns text language plpgsql as $$
begin
  if strpos(d, a) = 0 then raise exception 'pattern not found: %', a; end if;
  return replace(d, a, b);
end $$;

do $do$
declare d text := pg_get_functiondef('public.ops_problems()'::regprocedure);
begin
  d := pg_temp.rep(d, $$and (ms.last_error is not null or ms.last_run_at < now() - interval '1 hour');$$,
                      $$and (ms.last_run_at is null or ms.last_run_at < now() - interval '25 minutes');$$);
  d := pg_temp.rep(d, $$when ms.last_error ilike any (array['%401%', '%403%', '%api key%']) then 'مفتاح MSTRMND تبدّل ولا انمسح: حط الجديد في أسرار Supabase (MSTRMND_API_KEY).'$$,
    $$when ms.last_error ~* 'blocked|contact support|suspended|unpaid|payment required|\m402\M' then 'حساب MSTRMND موقوف: شوف الاشتراك مدفوع ولا لا، وكلّم الدعم متاعهم يفتحوه. آخر دورة ناجحة ' || coalesce(to_char(ms.last_run_at at time zone 'Africa/Tripoli', 'DD/MM HH24:MI'), 'ما فيش')
          when ms.last_error ~* '\m401\M|api key' then 'مفتاح MSTRMND تبدّل ولا انمسح: حط الجديد في أسرار Supabase (MSTRMND_API_KEY).'
          when ms.last_error ~ '\m403\M' then 'MSTRMND رافض الدخول: يا الحساب موقوف ولا مش مدفوع (كلّم الدعم متاعهم)، يا المفتاح تبدّل (MSTRMND_API_KEY في أسرار Supabase).'$$);
  d := pg_temp.rep(d, $$else 'آخر دورة ناجحة ' || to_char(ms.last_run_at at time zone 'Africa/Tripoli', 'DD/MM HH24:MI') end$$,
                      $$else 'آخر دورة ناجحة ' || coalesce(to_char(ms.last_run_at at time zone 'Africa/Tripoli', 'DD/MM HH24:MI'), 'ما فيش') end$$);
  execute d;
end $do$;

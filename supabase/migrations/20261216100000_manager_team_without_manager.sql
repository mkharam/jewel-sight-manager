-- «أحسن مشرف» على فريقه بس (المالك، ديسمبر 2026): نسب فريقه (تسجيل الزبون، الولاء، في وقتها) بلا فواتيره هو
-- (amarsoft_salesmen.is_manager). الفواتير قبل نوفمبر 2026 بلا بائع، فتقعد كلها للفريق (ما نقدروش نفرزوها).
create or replace function pg_temp.rep(d text, a text, b text) returns text language plpgsql as $$
begin
  if strpos(d, a) = 0 then raise exception 'pattern not found: %', a; end if;
  return replace(d, a, b);
end $$;

do $$
declare d text;
begin
  d := pg_get_functiondef('public.manager_team_rates(timestamptz, timestamptz, date)'::regprocedure);
  d := pg_temp.rep(d, 'and s.sman = coalesce(a.sman, '''') and s.shared)',
                      'and s.sman = coalesce(a.sman, '''') and (s.shared or s.is_manager))');
  execute d;
end $$;

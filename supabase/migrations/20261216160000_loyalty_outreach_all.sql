-- «التواصل مع الزباين»: حملة نهاية السنة — كل الزباين اللي عندهم رقم (مش بس 5 شريات ولا 70,000 فوق)،
-- باش يتفرزوا بالفرع والمستوى (والبرونزي القريب للفضي) واللي بلا بطاقة تتقدّمله هدية.
create or replace function pg_temp.rep(d text, a text, b text) returns text language plpgsql as $$
begin
  if strpos(d, a) = 0 then raise exception 'pattern not found: %', a; end if;
  return replace(d, a, b);
end $$;
do $$
declare d text;
begin
  d := pg_get_functiondef('public.loyalty_outreach()'::regprocedure);
  d := pg_temp.rep(d, 'where (per.days >= 5 or per.total >= 70000) and public.has_role', 'where per.total > 0 and public.has_role');
  execute d;
end $$;

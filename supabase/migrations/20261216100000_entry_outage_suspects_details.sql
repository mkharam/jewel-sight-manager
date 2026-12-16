-- «فواتير تسجّلت بعدين — للتبليغ»: كل فاتورة في الدفعة بتفاصيلها (اسم الزبون، الوزن، القيمة) — المشرفين يسألوا
-- عليها بالتاريخ ولا الاسم ولا الوزن.
create or replace function pg_temp.rep(d text, a text, b text) returns text language plpgsql as $$
begin
  if strpos(d, a) = 0 then raise exception 'pattern not found: %', a; end if;
  return replace(d, a, b);
end $$;
do $$
declare d text;
begin
  d := pg_get_functiondef('public.entry_outage_suspects(date, date)'::regprocedure);
  d := pg_temp.rep(d, 'status text, picked boolean)', 'status text, picked boolean, customer text, grams numeric, net_ld numeric)');
  d := pg_temp.rep(d, '(o.id is not null and (o.invoices is null or x.trn_no = any(o.invoices)))',
    '(o.id is not null and (o.invoices is null or x.trn_no = any(o.invoices))),
         nullif(btrim(i.details->>''customer''), ''''),
         round((select sum(coalesce((it->>''grams'')::numeric, 0)) from jsonb_array_elements(coalesce(i.items, ''[]''::jsonb)) it), 2),
         round(i.net_dirhams / 1000.0, 0)');
  execute 'drop function public.entry_outage_suspects(date, date)';
  execute d;
  execute 'revoke execute on function public.entry_outage_suspects(date, date) from public, anon';
  execute 'grant execute on function public.entry_outage_suspects(date, date) to authenticated';
end $$;

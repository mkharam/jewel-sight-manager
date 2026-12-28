-- قطعة بباركود فرع ثاني في المحل = عادي: القطع تتحوّل بين الفروع وتتباع، والتحويل مش ديما يتعمل في أمارسوفت —
-- الباركود يقعد على الفرع الأول لأنها محسوبة من وزنه. فلو حركاتها تقول موجودة في أي فرع، ما هيش مشكلة «No Stock».
-- (موجودة و No Stock) و(القطع المصوّرة) ما يعرضوهاش؛ يفضل بس اللي ما عندهاش رصيد في حتى فرع.
do $$
declare d text; n text;
begin
  d := pg_get_functiondef('public.stock_nostock_present()'::regprocedure);
  n := replace(d,
    $a$where not (x.br is not null and x.br = any(coalesce(x.live, '{}')))
      and not (x.br is null and x.live is not null)$a$,
    $a$where x.live is null$a$);
  if n = d then raise exception 'stock_nostock_present: pattern not found'; end if;
  execute n;

  d := pg_get_functiondef('public.branch_photo_inventory(text)'::regprocedure);
  n := replace(d, $a$    where a.tag not in (select tag from am)
  ),$a$, $a$    where a.tag not in (select tag from am) and l.b is null
  ),$a$);
  if n = d then raise exception 'branch_photo_inventory: pattern not found'; end if;
  execute n;
end $$;

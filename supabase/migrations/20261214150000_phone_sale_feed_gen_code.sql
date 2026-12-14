-- «بيع من التلفون»: القطعة اللي بلا باركود تتسجّل توا بكودها في tag («18K GEN»، عيار 18) — كاتب الفواتير يلصقه في
-- خانة الكود. التسجيلات القديمة كان الكود في «code» وtag فاضي: الـfeed يرجّع الكود بدال tag الفاضي، والعيار من الكود.
-- القطع بالباركود ما يتغيرلهاش شي (tag موجود، والعيار زي ما هو).
do $mig$
declare
  d text := pg_get_functiondef('public.phone_sale_feed(text)'::regprocedure);
  n text;
begin
  n := replace(d,
    $o$'tag', e->>'tag', 'type_name', e->>'type_name', 'karat', e->>'karat',$o$,
    $o$'tag', coalesce(nullif(e->>'tag', ''), nullif(e->>'code', '')), 'type_name', e->>'type_name',
                        'karat', coalesce(e->>'karat', substring(upper(coalesce(nullif(e->>'tag', ''), e->>'code', '')) from '^(\d{2})\s*K')),$o$);
  if n = d then raise exception 'phone_sale_feed: items line not found'; end if;
  execute n;
end $mig$;

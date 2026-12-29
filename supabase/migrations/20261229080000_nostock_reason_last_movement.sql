-- «موجودة و No Stock»: السبب يتحكم من آخر حركة للقطعة في كل الفروع (مش فرع واحد).
-- قبل: 05001533 طلعت «تحويل ما تستلمش» لأنها شافت آخر حركة في النوفليين (STB)، والحقيقة إنها انباعت بعدها في الأندلس (RSL 685).
do $$
declare d text := pg_get_functiondef('public.stock_nostock_present()'::regprocedure); n text;
begin
  n := replace(d, 'n.status note_status, n.note note_text',
    '(select m.trn_type from amarsoft_movements m where m.tag = e.tag and not m.deleted order by m.trn_date desc, m.recno desc limit 1) last_mv,
      n.status note_status, n.note note_text');
  n := replace(n, 'when x.mv_last_type = ''RSL'' and x.sale is not null then ''sold''',
                  'when coalesce(x.last_mv, x.mv_last_type) = ''RSL'' and x.sale is not null then ''sold''');
  n := replace(n, 'when x.mv_last_type = ''STB'' then ''transferred''',
                  'when coalesce(x.last_mv, x.mv_last_type) = ''STB'' then ''transferred''');
  if n = d or position('x.last_mv, x.mv_last_type) = ''RSL''' in n) = 0 or position('x.last_mv, x.mv_last_type) = ''STB''' in n) = 0 then
    raise exception 'pattern mismatch';
  end if;
  execute n;
end $$;
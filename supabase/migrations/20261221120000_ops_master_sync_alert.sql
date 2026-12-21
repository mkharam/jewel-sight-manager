-- «المشاكل المفتوحة»: تنبيه لما المزامنة الكاملة (كل 5 دقايق: المخزون والزباين وسجل التسجيل) تقف في فرع والفواتير
-- الحية تقعد توصل — زي 15 ديسمبر 2026 (وقفت أسبوع وما حد درى، وفواتير الجرابة والنوفليين ولّت «مش معروف»).
-- يحط بلوك جديد بعد تنبيه «أمارسوفت ما بعتش بيانات» (نفس أسلوب التعديل بالنص — يفشل لو النص مش لاقيه).
do $$
declare
  v_def text := pg_get_functiondef('public.ops_problems()'::regprocedure);
  v_anchor text := $s$  -- فرع ساكت:$s$;
  v_new text := $s$  -- المزامنة الكاملة واقفة في فرع (المخزون والزباين وسجل التسجيل) والفواتير تقعد توصل من المزامنة الحية.
  begin
    select string_agg(regexp_replace(coalesce(b.name, m.code), '^\d+\s*-\s*', '') || ' (من ' ||
                      coalesce(to_char(x.last_at at time zone 'Africa/Tripoli', 'DD/MM HH24:MI'), 'زمان') || ')', '، '), count(*), min(x.last_at)
      into t, n, ts
    from amarsoft_branch_map m left join branches b on b.id = m.branch_id
    cross join lateral (select max(l.received_at) last_at from amarsoft_sync_log l
                        where l.received_at > now() - interval '30 days' and l.note like 'master ' || m.code || ':%') x
    where not m.separate and (x.last_at is null or x.last_at < now() - interval '2 hours');
    if n > 0 then
      out := out || jsonb_build_object('key', 'sync_master', 'level', 'red',
        'title', 'المزامنة الكاملة واقفة في ' || n || ' فرع: ' || t,
        'detail', 'الفواتير الجديدة توصل، لكن المخزون والزباين وسجل التسجيل (امتى انضافت كل فاتورة) ما يتحدّثوش — فواتيرهم تطلع «مش معروف» في «في وقتها». شيّك على السيرفر مهمة «Amarsoft Sales Sync» في Task Scheduler وملف sync.log.',
        'link', '/shops?tab=entry');
    end if;
  exception when others then null; end;

$s$;
begin
  if position(v_anchor in v_def) = 0 then raise exception 'ops_problems: anchor missing'; end if;
  if position('sync_master' in v_def) > 0 then return; end if;
  execute replace(v_def, v_anchor, v_new || v_anchor);
end $$;

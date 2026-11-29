-- «المشاكل المفتوحة»: كل المشاكل في مكان واحد للمدير العام والمشرفين — مش فواتير وبضاعة بس:
-- المزامنة، القطع المختفية، المسح بدل الرجوع، تسجيل الزبائن، الديون، التقييم اليومي، إقفال اليوم والمصروفات،
-- الصيانة المتأخرة، التحويلات والطلبات المعلّقة، بكم وMSTRMND، الولاء، الحسابات المشتركة، ومين ما دخلش التطبيق.
-- كل بند: key, level (red/amber/info), title, detail, count, link. كل بند يتحسب لحاله — لو واحد طاح الباقي يطلع.

create or replace function public.ops_problems() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  out jsonb := '[]'::jsonb;
  is_admin boolean := public.has_role(auth.uid(), 'admin');
  today date := (now() at time zone 'Africa/Tripoli')::date;
  -- آخر يوم شغل: أمس، ولو أمس جمعة نرجعو للخميس.
  last_day date := case when extract(dow from today - 1) = 5 then today - 2 else today - 1 end;
  n bigint; n2 bigint; n3 bigint; t text; j jsonb; ts timestamptz;
begin
  if not (is_admin or public.has_role(auth.uid(), 'supervisor')) then raise exception 'admins only'; end if;

  -- 1) مزامنة أمارسوفت واقفة (أكثر من 30 دقيقة، من 9 الصبح لـ 11 الليل).
  begin
    select max(received_at) into ts from amarsoft_sync_log;
    if ts < now() - interval '30 minutes' and extract(hour from now() at time zone 'Africa/Tripoli') between 9 and 22 then
      out := out || jsonb_build_object('key', 'sync', 'level', 'red', 'title', 'أمارسوفت ما بعتش بيانات من ' || round(extract(epoch from now() - ts) / 60) || ' دقيقة',
        'detail', 'كل الأرقام (المبيعات، المخزون، الفواتير) واقفة. شيّك جهاز السيرفر في المحل والإنترنت.', 'link', '/shops');
    end if;
  exception when others then null; end;

  -- 2) قطع اختفت من المخزون + بلاغات الموظفين.
  begin
    j := public.stock_issues_recent();
    if coalesce((j->>'vanished')::int, 0) + coalesce((j->>'reports')::int, 0) > 0 then
      out := out || jsonb_build_object('key', 'missing', 'level', 'red', 'count', (j->>'vanished')::int + (j->>'reports')::int,
        'title', 'قطع اختفت من المخزون ولا ما تتباعش',
        'detail', coalesce((j->>'vanished')::int, 0) || ' اختفت آخر يومين بلا بيع · ' || coalesce((j->>'reports')::int, 0) || ' بلاغ من الموظفين',
        'link', '/stock?tab=missing');
    end if;
  exception when others then null; end;

  -- 3) مسح فاتورة بيع بدل فاتورة رجوع (آخر 30 يوم).
  begin
    select count(distinct branch_code || '-' || (detail->>'invoice')), count(*) into n, n2 from public.stock_recent_changes(30)
    where kind = 'invoice_deleted' and (detail->'resold' is null or detail->'resold' = 'null'::jsonb) and not (detail->>'returned')::boolean
      and (detail->>'in_stock')::boolean and ((detail->>'printed')::boolean or (detail->>'later_day')::boolean or (detail->>'minutes')::numeric > 60);
    if n > 0 then
      out := out || jsonb_build_object('key', 'return_by_delete', 'level', 'red', 'count', n, 'title', n || ' فاتورة بيع انمسحت بدل فاتورة رجوع (آخر 30 يوم)',
        'detail', n2 || ' قطعة رجعت للمخزون بمسح الفاتورة — البيع ولّى كأنه ما صارش.', 'link', '/check');
    end if;
  exception when others then null; end;

  -- 4) فواتير بيع انمسحت اليوم.
  begin
    select count(distinct branch_code || trn_no) into n from amarsoft_doc_events
    where trn_type = 'RSL' and status = 'D' and (at at time zone 'Africa/Tripoli')::date = today;
    if n > 0 then
      out := out || jsonb_build_object('key', 'deleted_today', 'level', 'amber', 'count', n, 'title', 'انمسحت ' || n || ' فاتورة بيع اليوم',
        'detail', 'شوف مين مسحها وليش.', 'link', '/shops?tab=log');
    end if;
  exception when others then null; end;

  -- 5) فواتير بلا رقم زبون (آخر 7 أيام) — الفروع الضعيفة.
  begin
    select string_agg(regexp_replace(coalesce(b.name, x.branch_code), '^\d+\s*-\s*', '') || ' ' || x.p || '%', '، ' order by x.p), count(*) into t, n
    from (select a.branch_code, round(100.0 * count(*) filter (where length(regexp_replace(coalesce(a.details->>'phone', ''), '\D', '', 'g')) >= 9) / count(*)) p
          from amarsoft_invoices a where a.kind = 'sale' and not a.is_deleted and a.sold_at > now() - interval '7 days'
            and a.branch_code not in (select code from amarsoft_branch_map where separate) and not public.amarsoft_internal_customer(a.details->>'customer')
          group by 1 having count(*) >= 5) x
    left join amarsoft_branch_map m on m.code = x.branch_code left join branches b on b.id = m.branch_id
    where x.p < 50;
    if n > 0 then
      out := out || jsonb_build_object('key', 'capture', 'level', 'amber', 'count', n, 'title', 'فروع ما تكتبش رقم الزبون في الفاتورة',
        'detail', 'آخر 7 أيام: ' || t || ' من الفواتير فيها رقم. بلا رقم: لا ولاء، لا ديون واضحة، ولا تواصل مع الزبون.', 'link', '/team?tab=customers');
    end if;
  exception when others then null; end;

  -- 6) الديون: الباقي على الزبائن، وفواتير آجل بلا اسم، وهل فيه دفعات تتسجّل.
  begin
    select count(*) filter (where credit_dirhams > paid_dirhams), coalesce(sum(greatest(credit_dirhams - paid_dirhams, 0)), 0) / 1000,
           count(*) filter (where customer is null and phone9 is null and credit_dirhams > paid_dirhams)
      into n, n2, n3 from public.credit_debts();
    if n > 0 then
      out := out || jsonb_build_object('key', 'debts', 'level', 'amber', 'count', n,
        'title', n || ' فاتورة آجل مفتوحة — باقي ' || to_char(n2, 'FM999,999,999') || ' د.ل',
        'detail', case when not exists (select 1 from credit_payments) then 'ولا دفعة تسجّلت لين توا — سجّل اللي سدّدوا باش الباقي يكون صحيح. ' else '' end
                  || case when n3 > 0 then n3 || ' فاتورة آجل بلا اسم ولا رقم زبون.' else '' end,
        'link', '/money?tab=debts');
    end if;
  exception when others then null; end;

  -- 7) التقييم: مشرفين ما قيّموش موظفينهم في آخر يوم شغل، وموظفين ما قيّموش مشرفهم يوم الخميس.
  begin
    select string_agg(e.name || ' (' || regexp_replace(coalesce(b.name, ''), '^\d+\s*-\s*', '') || ')', '، '), count(*) into t, n
    from eval_staff e left join branches b on b.id = e.branch_id
    where e.active and e.role = 'manager'
      and exists (select 1 from eval_staff x where x.active and x.role = 'employee' and x.branch_id = e.branch_id)
      and not exists (select 1 from staff_evaluations s where s.evaluator_id = e.id and s.kind = 'by_manager' and s.period = last_day);
    if n > 0 then
      out := out || jsonb_build_object('key', 'eval_daily', 'level', 'amber', 'count', n,
        'title', n || ' مشرف ما قيّمش موظفينه ' || to_char(last_day, 'DD/MM'),
        'detail', t || ' — التقييم اليومي هو اللي يطلع ترتيب آخر الشهر.', 'link', '/team?tab=evaluations');
    end if;
    if extract(dow from today) in (4, 5, 6) then
      select count(*) into n from eval_staff e
      where e.active and e.role = 'employee'
        and exists (select 1 from eval_staff m where m.active and m.role = 'manager' and m.branch_id = e.branch_id)
        and not exists (select 1 from staff_evaluations s where s.evaluator_id = e.id and s.kind = 'of_manager' and public.eval_week(s.period) = public.eval_week(today));
      if n > 0 then
        out := out || jsonb_build_object('key', 'eval_weekly', 'level', 'amber', 'count', n, 'title', n || ' موظف ما قيّمش مشرفه هذا الخميس',
          'detail', 'تقييم المشرف كل خميس (والجمعة والسبت للي فاته).', 'link', '/team?tab=evaluations');
      end if;
    end if;
  exception when others then null; end;

  -- 8) إقفال اليوم والمصروفات (المدير العام).
  if is_admin then
    begin
      select string_agg(distinct regexp_replace(coalesce(b.name, a.branch_code), '^\d+\s*-\s*', ''), '، '), count(distinct a.branch_code) into t, n
      from amarsoft_invoices a join amarsoft_branch_map m on m.code = a.branch_code and not m.separate left join branches b on b.id = m.branch_id
      where a.kind = 'sale' and not a.is_deleted and (a.sold_at at time zone 'Africa/Tripoli')::date = last_day
        and not exists (select 1 from daily_closings c where c.branch_id = m.branch_id and c.closing_date = last_day);
      if n > 0 then
        select max(closing_date) into ts from daily_closings;
        out := out || jsonb_build_object('key', 'closing', 'level', 'amber', 'count', n, 'title', n || ' فرع باع وما قفلش الخزينة ' || to_char(last_day, 'DD/MM'),
          'detail', t || case when ts is null then ' — إقفال اليوم عمره ما تعمل في حتى فرع: الفلوس اللي في الخزينة ما يتقارنوش بالمبيعات.' else '' end,
          'link', '/money?tab=closing');
      end if;
      select count(*) into n from expenses where expense_date >= date_trunc('month', today)::date;
      if n = 0 then
        out := out || jsonb_build_object('key', 'expenses', 'level', 'info', 'title', 'ولا مصروف تسجّل هذا الشهر',
          'detail', 'الكراء والكهرباء والرواتب ما يتسجلوش — صفحة الأرباح تحسب الربح بلا مصاريف.', 'link', '/money?tab=closing');
      end if;
    exception when others then null; end;
  end if;

  -- 9) الصيانة: متأخرة عند الفني، وجاهزة والزبون ما جاش، وبلا موعد.
  begin
    select count(*) filter (where status in ('received', 'in_progress') and received_at < now() - interval '14 days'),
           count(*) filter (where status = 'ready' and coalesce(ready_at, received_at) < now() - interval '7 days')
      into n, n2 from repair_tickets;
    if n + n2 > 0 then
      out := out || jsonb_build_object('key', 'repairs', 'level', 'amber', 'count', n + n2, 'title', 'صيانة متأخرة',
        'detail', n || ' قطعة عند الفني أكثر من أسبوعين · ' || n2 || ' جاهزة والزبون ما استلمهاش من أسبوع — كلّموه.', 'link', '/admin/repairs');
    end if;
  exception when others then null; end;

  -- 10) تحويلات وطلبات معلّقة في التطبيق.
  begin
    select count(*) into n from transfers where status = 'pending' and created_at < now() - interval '3 days';
    select count(*) into n2 from product_reorder_requests where status not in ('cancelled', 'done', 'received', 'delivered', 'completed') and created_at < now() - interval '14 days';
    if n + n2 > 0 then
      out := out || jsonb_build_object('key', 'transfers', 'level', 'info', 'count', n + n2, 'title', 'تحويلات وطلبات معلّقة',
        'detail', n || ' تحويل مستني من أكثر من 3 أيام · ' || n2 || ' طلب قطعة مفتوح من أكثر من أسبوعين — كمّلها ولا الغيها.', 'link', '/transfers');
    end if;
  exception when others then null; end;

  -- 11) مصادر الأسعار والولاء.
  begin
    select last_error, last_ok_at into t, ts from bekam_auth where id = 1;
    if t is not null then
      out := out || jsonb_build_object('key', 'bekam', 'level', 'info', 'title', 'بكم واقف من ' || to_char(ts at time zone 'Africa/Tripoli', 'DD/MM'),
        'detail', 'سعر الكسر يجي من الوسط، لكن الخارجي والمسبوك لا — حط كوكي بكم جديد.', 'link', '/gold-price');
    end if;
    select count(*) into n from gold_prices where effective_date = today;
    if n = 0 and extract(hour from now() at time zone 'Africa/Tripoli') >= 10 then
      out := out || jsonb_build_object('key', 'gold_price', 'level', 'amber', 'title', 'سعر الذهب لليوم ما تسجّلش', 'detail', 'الموظفين يبيعوا بسعر قديم.', 'link', '/gold-price?tab=price');
    end if;
    select count(*) into n from mstrmnd_auth where last_error is not null and id > 1000;
    if n > 0 then
      out := out || jsonb_build_object('key', 'mstrmnd', 'level', 'red', 'count', n, 'title', 'ربط بطاقات الولاء واقف في ' || n || ' فرع',
        'detail', 'الفواتير ما توصلش لبطاقات الزبائن — لازم دخول جديد لـ MSTRMND.', 'link', '/loyalty');
    end if;
  exception when others then null; end;

  -- 12) الولاء: زبائن ذهبي/فضي بلا بطاقة، وبطاقات انصنعت بلا فاتورة (آخر 7 أيام).
  if is_admin then
    begin
      select count(*) filter (where deserved = 'gold' and not has_card), count(*) filter (where deserved = 'silver' and not has_card) into n, n2 from public.loyalty_levels();
      if n + n2 > 0 then
        out := out || jsonb_build_object('key', 'loyalty_levels', 'level', 'info', 'count', n + n2, 'title', (n + n2) || ' زبون ذهبي ولا فضي ما عندهمش بطاقة',
          'detail', n || ' ذهبي · ' || n2 || ' فضي — كلّموهم وطلّعولهم بطاقة.', 'link', '/loyalty?tab=levels');
      end if;
      select count(*) into n from public.loyalty_cards_audit(now() - interval '7 days', now()) where invoice_no is null;
      if n > 0 then
        out := out || jsonb_build_object('key', 'cards_no_invoice', 'level', 'amber', 'count', n, 'title', n || ' بطاقة ولاء انصنعت بلا فاتورة (آخر 7 أيام)',
          'detail', 'شوف مين صنعها وليش.', 'link', '/loyalty?tab=cards');
      end if;
    exception when others then null; end;
  end if;

  -- 13) الحسابات: حساب مشترك، وبائعين أمارسوفت مش مربوطين بحساب في التطبيق، ومين ما دخلش.
  begin
    select count(*) into n from profiles p where p.is_active and lower(trim(p.full_name)) in ('staff', 'employee', 'موظف', 'shop', 'محل');
    if n > 0 then
      out := out || jsonb_build_object('key', 'shared_account', 'level', 'amber', 'title', 'فيه حساب مشترك في التطبيق («Staff»)',
        'detail', 'أي حاجة تتعمل بيه (بطاقة ولاء، بيع، تعديل) ما نعرفوش مين عملها — كل موظف لازم بحسابه.', 'link', '/team?tab=accounts');
    end if;
    select count(*) into n from amarsoft_salesmen where not shared and profile_id is null and is_active;
    if n > 0 then
      out := out || jsonb_build_object('key', 'salesmen_unlinked', 'level', 'info', 'count', n, 'title', n || ' بائع في أمارسوفت مش مربوط بحسابه في التطبيق',
        'detail', 'باش كل موظف يشوف أرقامه وترتيبه في «مبيعاتي»، اربط رقمه في أمارسوفت بحسابه.', 'link', '/team?tab=accounts');
    end if;
    if exists (select 1 from user_presence where day >= today - 2) then
      select string_agg(p.full_name, '، '), count(*) into t, n from profiles p
      where p.is_active and not exists (select 1 from user_presence u where u.user_id = p.id and u.day >= today - 3);
      if n > 0 then
        out := out || jsonb_build_object('key', 'not_seen', 'level', 'info', 'count', n, 'title', n || ' حساب ما دخلش التطبيق من 3 أيام', 'detail', t, 'link', '/team?tab=accounts');
      end if;
    end if;
  exception when others then null; end;

  -- 14) قطع التطبيق بلا باركود أمارسوفت.
  begin
    select count(*) into n from products where status = 'available' and barcode_value is null;
    if n > 0 then
      out := out || jsonb_build_object('key', 'pieces_link', 'level', 'info', 'count', n, 'title', n || ' قطعة في التطبيق بلا رقم أمارسوفت',
        'detail', 'ما نعرفوش امتى تتباع ولا وين هي — اربطها.', 'link', '/pieces?tab=link');
    end if;
  exception when others then null; end;

  return out;
end $$;
revoke all on function public.ops_problems() from public, anon;
grant execute on function public.ops_problems() to authenticated;

-- تصليحات: فواتير بلا اسم زبون ما تتحسبش «داخلية»، وحالة الطلبات نص (enum)، وفرع ساكت في أمارسوفت.
do $do$
declare d text := pg_get_functiondef('public.ops_problems()'::regprocedure);
begin
  d := replace(d, $$and not public.amarsoft_internal_customer(a.details->>'customer')
          group by 1 having count(*) >= 5) x$$,
                  $$and not coalesce(nullif(trim(a.details->>'customer'), '') is not null and public.amarsoft_internal_customer(a.details->>'customer'), false)
          group by 1 having count(*) >= 5) x$$);
  d := replace(d, $$where status not in ('cancelled', 'done', 'received', 'delivered', 'completed')$$,
                  $$where status::text not in ('cancelled', 'done', 'received', 'delivered', 'completed')$$);
  d := replace(d, $$from transfers where status = 'pending'$$, $$from transfers where status::text = 'pending'$$);
  if d !~ 'silent_branch' then
    d := replace(d, $$  begin
    j := public.stock_issues_recent();$$, $$  begin
    select string_agg(regexp_replace(coalesce(b.name, m.code), '^\d+\s*-\s*', '') || ' (آخر حركة ' || to_char(x.last_at at time zone 'Africa/Tripoli', 'DD/MM') || ')', '، '), count(*)
      into t, n
    from amarsoft_branch_map m left join branches b on b.id = m.branch_id
    cross join lateral (select max(e.at) last_at from amarsoft_doc_events e where e.branch_code = m.code) x
    where not m.separate and x.last_at < now() - interval '2 days'
      and exists (select 1 from amarsoft_doc_events e2 where e2.at > now() - interval '1 day');
    if n > 0 then
      out := out || jsonb_build_object('key', 'silent_branch', 'level', 'red', 'count', n, 'title', n || ' فرع ساكت في أمارسوفت',
        'detail', t || ' — ولا فاتورة ولا مستند. يا الفرع ما يبيعش، يا أمارسوفت في الفرع ما يحفظش على السيرفر (شيّك الجهاز والشبكة).', 'link', '/shops?tab=overview');
    end if;
  exception when others then null; end;

  begin
    j := public.stock_issues_recent();$$);
  end if;
  execute d;
end $do$;

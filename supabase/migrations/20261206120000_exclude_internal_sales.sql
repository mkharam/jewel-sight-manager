-- فواتير «ذهب مسبوك / دهب كسر / بضاعة» مش بيع لزبون: تطلع من حسابات الأداء
-- (ترتيب الفروع، التقارير، المتصدرين، تقييم الموظفين، تقرير الشهر، سعر الجرام، الاجتماع، ساعات البيع، الزبائن).
-- مثال: حي الأندلس فاتورة 1228 (7/11، 162.91g) و1242 (12/11، 448.14g) = 611.05g.
-- الخزينة والمحاسبة والمخزون والأرباح ما تتغيرش: الفاتورة موجودة وفلوسها حقيقية.
--
-- كل دالة نضيفلها شرط واحد بعد سطر الفترة، على تعريفها الحالي في القاعدة (pg_get_functiondef)،
-- ولو السطر مش موجود مرة وحدة بالضبط توقف المايقريشن (ما نعدلوش حاجة غلط).

do $$
declare
  r record;
  def text;
  n int;
  cond constant text := ' and not public.amarsoft_internal_customer(a.details->>''customer'')';
begin
  for r in
    select * from (values
      ('public.amarsoft_branch_overview(timestamptz, timestamptz)', 'a.sold_at >= p_start and a.sold_at < p_end'),
      ('public.amarsoft_branch_tagging(timestamptz, timestamptz)', 'a.sold_at >= p_start and a.sold_at < p_end'),
      ('public.amarsoft_leaderboard_v2(timestamptz, timestamptz, text)', 'a.sold_at >= p_start and a.sold_at < p_end'),
      ('public.amarsoft_sales_analytics(timestamptz, timestamptz, text)', 'a.sold_at >= p_start and a.sold_at < p_end'),
      ('public.amarsoft_daily(timestamptz, timestamptz, text)', 'a.sold_at >= p_start and a.sold_at < p_end'),
      ('public.amarsoft_sales_heatmap(timestamptz, timestamptz, text, boolean)', 'a.sold_at >= p_start and a.sold_at < p_end'),
      ('public.amarsoft_staff_eval(timestamptz, timestamptz, text)', 'a.sold_at >= p_start and a.sold_at < p_end'),
      ('public.amarsoft_staff_eval_extra(timestamptz, timestamptz, text)', 'a.sold_at >= p_start and a.sold_at < p_end'),
      ('public.amarsoft_staff_eval_gold(timestamptz, timestamptz, text)', 'a.sold_at >= p_start and a.sold_at < p_end'),
      ('public.amarsoft_staff_detail(timestamptz, timestamptz)', 'a.sold_at >= p_start and a.sold_at < p_end'),
      ('public.amarsoft_gram_report(date, date, text, text)', 'a.kind = ''sale'' and not a.is_deleted'),
      ('public.amarsoft_customer_insights(timestamptz, timestamptz)', 'not a.is_deleted and a.kind = ''sale'''),
      ('public.month_report_trend(date, integer)', 'a.sold_at >= s and a.sold_at < e'),
      ('public.meeting_branch_trend(timestamptz, timestamptz)', 'a.sold_at >= p_start - interval ''3 months'' and a.sold_at < p_end')
    ) v(fn, anchor)
  loop
    def := pg_get_functiondef(r.fn::regprocedure);
    if position('amarsoft_internal_customer' in def) > 0 then
      continue; -- already filtered
    end if;
    n := (length(def) - length(replace(def, r.anchor, ''))) / length(r.anchor);
    if n <> 1 then
      raise exception '%: anchor found % times', r.fn, n;
    end if;
    execute replace(def, r.anchor, r.anchor || cond);
  end loop;
end $$;

-- جداول الاجتماع: فاتورة المسبوك/الكسر ما تنحسبش فاتورة خالص (كانت تنحسب في عدد الفواتير والقطع
-- وتنقّص نسبة التسجيل لصاحبها). نفس اللي درناه في باقي حسابات الأداء.
do $$
declare
  def text := pg_get_functiondef('public.meeting_staff(timestamptz, timestamptz, integer)'::regprocedure);
  anchor constant text := 'and not public.amarsoft_is_store_sman(a.branch_code, a.sman)';
  n int;
begin
  if position('and not public.amarsoft_internal_customer(a.details->>''customer'')' in def) > 0 then return; end if;
  n := (length(def) - length(replace(def, anchor, ''))) / length(anchor);
  if n <> 1 then raise exception 'meeting_staff: anchor found % times', n; end if;
  execute replace(def, anchor, anchor || E'\n      and not public.amarsoft_internal_customer(a.details->>''customer'')');
end $$;

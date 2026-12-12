-- ديسمبر 2026: غازي (مشرف القادسية) مريض، وسراج مشرف القادسية في مكانه — في التقييم والجوايز («أحسن مشرف»).
-- غازي يتوقف (active=false) لين يرجع؛ ساعتها: غازي active=true، وسراج active=false (ولا يتمسح).
-- (اتطبّق بـ execute_sql؛ هنا للتاريخ — ما يعاودش لو سراج موجود.)
insert into public.eval_staff (name, branch_id, role, profile_id, active)
select 'سراج', g.branch_id, 'manager', p.id, true
from public.eval_staff g, public.profiles p join public.user_roles r on r.user_id = p.id and r.role = 'admin'
where g.name = 'غازي' and g.role = 'manager' and p.full_name = 'سراج'
  and not exists (select 1 from public.eval_staff where name = 'سراج' and role = 'manager');
update public.eval_staff set active = false where name = 'غازي' and role = 'manager';
-- علامة المشرف للمتصدرين والجوايز (الاجتماع يحدّثها وحده برضو).
update public.amarsoft_salesmen set is_manager = (sman = '00') where branch_code = '02' and sman in ('00', '01');

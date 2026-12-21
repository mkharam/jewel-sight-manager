-- «قيّم مشرفك» داخل التطبيق: الموظف داخل بحسابه، فنعرفوه من eval_staff.profile_id ونعطوه نفس رابط
-- الاستمارة اللي يوصله أصلاً (ما فيش صلاحية جديدة) — من غير ما يختار اسمه. الموظف بس، مش المشرف.
-- ربط الموظفين اللي ما كانوش مربوطين بحساباتهم (نفس الاسم ونفس الفرع).
update public.eval_staff s set profile_id = p.id
from public.profiles p
where s.profile_id is null and s.active and s.role = 'employee'
  and btrim(p.full_name) = btrim(s.name) and p.branch_id = s.branch_id
  and (select count(*) from public.profiles p2 where btrim(p2.full_name) = btrim(s.name) and p2.branch_id = s.branch_id) = 1;

create or replace function public.eval_my_access() returns jsonb
language sql security definer set search_path = public stable as $$
  select jsonb_build_object('token', (select link_token from eval_config), 'staff_id', s.id)
  from eval_staff s
  where s.profile_id = auth.uid() and s.active and s.role = 'employee'
  limit 1
$$;
revoke all on function public.eval_my_access() from public, anon;
grant execute on function public.eval_my_access() to authenticated;

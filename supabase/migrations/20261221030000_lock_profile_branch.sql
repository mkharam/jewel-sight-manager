-- الموظف كان يقدر يبدّل فرعه (ويفعّل حسابه) بروحه عبر سياسة «self update profile».
-- توا: الفرع والتفعيل و«حساب تجربة» يبدّلهم المدير العام بس. حساب التجربة (is_preview) يقدر يبدّل فرعه.
-- الاسم والهاتف يبقوا مفتوحين للموظف.
create or replace function public.guard_profile_preview() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.has_role(auth.uid(), 'admin') then return new; end if;
  if new.is_preview is distinct from old.is_preview then
    raise exception 'only admin can change preview accounts';
  end if;
  if new.is_active is distinct from old.is_active then
    raise exception 'only admin can activate or deactivate accounts';
  end if;
  if new.branch_id is distinct from old.branch_id and not old.is_preview then
    raise exception 'only admin can change an employee branch';
  end if;
  return new;
end $$;
revoke all on function public.guard_profile_preview() from public, anon, authenticated;

-- حساب تجربة (Staff): موظف عادي، لكن يقدر يبدّل فرعه من شريط فوق الصفحة باش المالك يشوف بالضبط
-- اللي يشوفه موظف في أي فرع، من غير ما يدخل على حسابات الموظفين.
alter table public.profiles add column if not exists is_preview boolean not null default false;

-- ما حد يقدر يخلّي حسابه «تجربة» بروحه — بس المدير العام.
create or replace function public.guard_profile_preview() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.is_preview is distinct from old.is_preview and not public.has_role(auth.uid(), 'admin') and auth.uid() is not null then
    raise exception 'only admin can change preview accounts';
  end if;
  return new;
end $$;
drop trigger if exists trg_guard_profile_preview on public.profiles;
create trigger trg_guard_profile_preview before update on public.profiles for each row execute function public.guard_profile_preview();
revoke all on function public.guard_profile_preview() from public, anon, authenticated;

update public.profiles set is_preview = true where id = (select id from auth.users where split_part(email, '@', 1) = 'staff');

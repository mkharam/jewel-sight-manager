-- 1) كل حساب يقرا دوره هو: من أغسطس جدول الأدوار للإدارة بس، فالتطبيق يقرا دور المشرف فاضي ويعامله «موظف».
drop policy if exists "read roles admin only" on public.user_roles;
drop policy if exists "read own role or admin" on public.user_roles;
create policy "read own role or admin"
on public.user_roles for select to authenticated
using (user_id = auth.uid() or public.has_role(auth.uid(), 'admin'));

-- 2) تبليغ «المنظومة طاحت»: للمشرف (مشرف فرع ولا مشرف عام) والإدارة بس حالياً، بفرع حسابه.
do $$
declare
  v_def text := pg_get_functiondef('public.entry_outage_report(date, text, text)'::regprocedure);
  v_old text := $s$if auth.uid() is null then raise exception 'سجّل دخول أول'; end if;$s$;
  v_new text := $s$if auth.uid() is null then raise exception 'سجّل دخول أول'; end if;
  if not (v_admin or public.has_role(auth.uid(), 'manager') or public.has_role(auth.uid(), 'supervisor')) then
    raise exception 'التبليغ للمشرف بس — قول لمشرف فرعك';
  end if;$s$;
begin
  if position(v_old in v_def) = 0 then raise exception 'entry_outage_report: snippet missing'; end if;
  execute replace(v_def, v_old, v_new);
end $$;

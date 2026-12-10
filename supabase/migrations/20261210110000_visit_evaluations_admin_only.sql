-- تقييم سراج: للإدارة بس (سراج حسابه إدارة) — مش لمسؤولي التقييم.
drop policy if exists visit_eval_read on public.visit_evaluations;
create policy visit_eval_read on public.visit_evaluations for select to authenticated
  using (public.has_role(auth.uid(), 'admin'));

do $$
declare src text := pg_get_functiondef('public.visit_eval_submit(jsonb)'::regprocedure);
begin
  execute replace(src, 'if not public.is_eval_admin(auth.uid()) then', 'if not public.has_role(auth.uid(), ''admin'') then');
end $$;

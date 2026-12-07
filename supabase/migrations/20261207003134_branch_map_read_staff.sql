-- الكراسة: المدير والمشرف والموظف المربوط بفرع يقدروا يقروا ربط أكواد الفروع (كود ↔ فرع)،
-- وإلا صفحة الكراسة تقول «حسابك مش مربوط بفرع» لأي حد غير المدير العام.
create policy "staff read branch map" on public.amarsoft_branch_map
  for select to authenticated
  using (is_manager_or_admin(auth.uid()) or is_admin_or_supervisor(auth.uid()) or has_branch(auth.uid()));

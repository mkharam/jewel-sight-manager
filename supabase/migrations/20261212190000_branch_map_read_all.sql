-- «بيع من التلفون» والكراسة: الحساب يلقى كود فرعه في أمارسوفت من amarsoft_branch_map. الجدول كان للإدارة بس،
-- فالمشرف والموظف يطلعلهم «حسابك مش مربوط بفرع». فيه أكواد الفروع وأسماءها بس (بلا بيانات زباين) — يقراه أي حساب داخل.
drop policy if exists "signed in read branch map" on public.amarsoft_branch_map;
create policy "signed in read branch map"
on public.amarsoft_branch_map for select to authenticated
using (true);

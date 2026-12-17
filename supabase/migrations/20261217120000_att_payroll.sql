-- كشف المرتبات الشهري (زي ملف «اجور ومرتبات الموظفين» اللي تستعمله الإدارة):
-- المرتب − خصم الغياب (أيام × att_settings.absent_fee) − خصم التأخير (مرات × late_fee) − الخصم اليدوي
-- + الإضافي − الاستقطاعات − السلفة = الصافي. الغياب والتأخير ينحسبوا من البصمات (lib/attendance.ts)،
-- والجدول هذا فيه بس اللي يتكتب باليد كل شهر. للإدارة بس (فيه فلوس الموظفين).
create table if not exists public.att_payroll (
  person_id uuid not null references public.att_people(id) on delete cascade,
  month text not null check (month ~ '^\d{4}-\d{2}$'),
  extra numeric not null default 0 check (extra >= 0),
  deduct numeric not null default 0 check (deduct >= 0),
  advance numeric not null default 0 check (advance >= 0),
  note text,
  updated_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  primary key (person_id, month)
);
alter table public.att_payroll enable row level security;
drop policy if exists "att payroll admin" on public.att_payroll;
create policy "att payroll admin" on public.att_payroll for all
  using (public.has_role(auth.uid(), 'admin')) with check (public.has_role(auth.uid(), 'admin'));
revoke all on public.att_payroll from anon;
grant select, insert, update, delete on public.att_payroll to authenticated;

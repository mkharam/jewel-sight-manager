-- «برا الجوايز»: ناس ما يبيعوش (المحاسب، العمال) ياخذوا مكافأة من برا الميزانية،
-- وما يدخلوش في تقسيم جايزة الفرع — باش ما ينقّصوش نصيب البياعين (الفرع اللي فيه محاسب ما يتضرّش).
--   mode = 'branch_win': لما فرعه ياخذ «أحسن فرع» ولا «أكثر فرع تطوّر» ياخذ نصيب بياع من فريقه في كل وحدة
--                        (ولا amount لو محدد).
--   mode = 'fixed':      amount ثابت كل شهر.
create table if not exists public.award_extras (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  branch_code text not null,
  mode text not null default 'branch_win' check (mode in ('branch_win', 'fixed')),
  amount numeric check (amount is null or amount >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.award_extras enable row level security;
drop policy if exists "award extras admin" on public.award_extras;
create policy "award extras admin" on public.award_extras for all
  using (public.has_role(auth.uid(), 'admin')) with check (public.has_role(auth.uid(), 'admin'));
revoke all on public.award_extras from anon;
grant select, insert, update, delete on public.award_extras to authenticated;

-- حي الأندلس: عبدو المحاسب مربوط بجوايز الفرع، والعاملين 250 ثابت كل شهر (الأسماء تتبدّل من الصفحة).
insert into public.award_extras (name, branch_code, mode, amount)
select v.name, '01', v.mode, v.amount
from (values ('عبدالرحمن البلعزي (عبدو)', 'branch_win', null::numeric),
             ('عامل 1', 'fixed', 250),
             ('عامل 2', 'fixed', 250)) v(name, mode, amount)
where not exists (select 1 from public.award_extras);

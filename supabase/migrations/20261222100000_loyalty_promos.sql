-- عروض الولاء المؤقتة: نسبة زيادة على خصم البطاقة لكل اللي عندهم بطاقة، على كل الفواتير، بين وقتين.
-- البرنامج (lib/loyaltyPromo.ts) يزيدها على الخصم في لوحة الولاء و«فواتير الفرع» و«البيع من التلفون»،
-- ويبان للموظفين شريط يشرح العرض. القراءة لكل اللي داخلين، والكتابة للإدارة بس.
create table if not exists public.loyalty_promos (
  id bigserial primary key,
  label text not null,
  extra_pct numeric not null check (extra_pct > 0 and extra_pct <= 20),
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
alter table public.loyalty_promos enable row level security;
drop policy if exists "loyalty promos read" on public.loyalty_promos;
create policy "loyalty promos read" on public.loyalty_promos for select to authenticated using (true);
drop policy if exists "loyalty promos admin" on public.loyalty_promos;
create policy "loyalty promos admin" on public.loyalty_promos for all to authenticated
  using (public.has_role(auth.uid(), 'admin')) with check (public.has_role(auth.uid(), 'admin'));
revoke all on public.loyalty_promos from anon;
grant select, insert, update, delete on public.loyalty_promos to authenticated;
grant usage on sequence public.loyalty_promos_id_seq to authenticated;

-- عرض البضاعة الجديدة: 2% زيادة، 3 أيام (23–25 ديسمبر، بتوقيت طرابلس — نفس أيام إشعارات الزباين).
insert into public.loyalty_promos (label, extra_pct, starts_at, ends_at)
select 'بضاعة جديدة', 2, '2026-12-23 00:00+02', '2026-12-26 00:00+02'
where not exists (select 1 from public.loyalty_promos where label = 'بضاعة جديدة' and starts_at = '2026-12-23 00:00+02');

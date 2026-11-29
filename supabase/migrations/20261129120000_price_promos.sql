-- أيام العروض (بلاك فرايدي…): سعر الجرام فيها أقل من العادي. تقييم البائعين ينبّه لو الفترة فيها عرض.
create table if not exists public.price_promos (
  id uuid primary key default gen_random_uuid(),
  title text not null, starts_on date not null, ends_on date not null check (ends_on >= starts_on),
  tiers jsonb not null default '[]', note text,
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.price_promos enable row level security;
grant select, insert, update, delete on public.price_promos to authenticated;
drop policy if exists "read promos" on public.price_promos;
create policy "read promos" on public.price_promos for select to authenticated using (true);
drop policy if exists "admin edits promos" on public.price_promos;
create policy "admin edits promos" on public.price_promos for all to authenticated
  using (public.has_role(auth.uid(), 'admin')) with check (public.has_role(auth.uid(), 'admin'));
insert into public.price_promos (title, starts_on, ends_on, tiers, note, created_by)
select 'بلاك فرايدي', '2026-11-27', '2026-11-28',
  '[{"label":"بضاعة بلعيد","price":1250},{"label":"بضاعة المحلات","price":1300,"price_to":1350},{"label":"السبيشل","price":1450}]'::jsonb,
  'سعر الجرام عيار 18 كاش. بعدها رجعنا للسعر العادي.', null
where not exists (select 1 from public.price_promos where title = 'بلاك فرايدي' and starts_on = '2026-11-27');

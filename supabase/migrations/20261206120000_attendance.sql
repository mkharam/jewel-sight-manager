-- الحضور والغياب: الإدارة ترفع «إجمالي بطاقة الوقت» من جهاز البصمة في كل فرع (Excel)، والتطبيق يخزّن
-- البصمات لكل موظف ويوم، ويحسب التأخير والغياب والخصم بقواعد الإدارة (lib/attendance.ts) — مش حالة الجهاز.
-- اليوم اللي ما فيهش بصمة وفيه فواتير باسم الموظف في أمارسوفت = «حضر بلا بصمة» مش غياب.

create table if not exists public.att_people (
  id uuid primary key default gen_random_uuid(),
  branch_code text not null,
  -- الاسم زي ما هو في الجهاز (الاسم الأول + العائلة)، ورقمه في الجهاز.
  device_name text not null,
  device_id text,
  -- الاسم اللي يبان في الصفحة.
  name text not null,
  -- البائع في أمارسوفت «فرع|رقم» — منه نعرفوا أيام البيع.
  seller text,
  -- المرتب الشهري بالدينار (لحسبة يوم الغياب لو ما فيش مبلغ ثابت للغياب).
  salary numeric,
  -- دوام خاص بيه (لو فاضي: دوام الإعدادات).
  shift_start text check (shift_start is null or shift_start ~ '^\d{2}:\d{2}$'),
  shift_end text check (shift_end is null or shift_end ~ '^\d{2}:\d{2}$'),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (branch_code, device_name)
);

create table if not exists public.att_days (
  person_id uuid not null references public.att_people(id) on delete cascade,
  day date not null,
  punches text[] not null default '{}',
  -- يوم التصدير نفسه: الخروج لسه ما صارش، فما ينحسبش بصمة ناقصة ولا غياب لين ملف بعده.
  partial boolean not null default false,
  uploaded_at timestamptz not null default now(),
  primary key (person_id, day)
);

create table if not exists public.att_adjust (
  id bigserial primary key,
  person_id uuid not null references public.att_people(id) on delete cascade,
  day date not null,
  kind text not null check (kind in ('excused', 'leave', 'sick', 'off', 'deduct', 'note')),
  amount numeric,
  note text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists att_adjust_person_day_idx on public.att_adjust (person_id, day);

create table if not exists public.att_settings (
  id boolean primary key default true check (id),
  shift_start text not null default '11:30' check (shift_start ~ '^\d{2}:\d{2}$'),
  shift_end text not null default '22:00' check (shift_end ~ '^\d{2}:\d{2}$'),
  grace_min int not null default 15 check (grace_min between 0 and 180),
  off_dow int not null default 5 check (off_dow between 0 and 6),
  late_fee numeric not null default 0 check (late_fee >= 0),
  early_fee numeric not null default 0 check (early_fee >= 0),
  miss_fee numeric not null default 0 check (miss_fee >= 0),
  absent_fee numeric not null default 0 check (absent_fee >= 0),
  work_days int not null default 26 check (work_days between 1 and 31)
);
insert into public.att_settings (id) values (true) on conflict do nothing;

alter table public.att_people enable row level security;
alter table public.att_days enable row level security;
alter table public.att_adjust enable row level security;
alter table public.att_settings enable row level security;

drop policy if exists "att people admin" on public.att_people;
create policy "att people admin" on public.att_people for all
  using (public.is_admin_or_supervisor(auth.uid())) with check (public.is_admin_or_supervisor(auth.uid()));
drop policy if exists "att days admin" on public.att_days;
create policy "att days admin" on public.att_days for all
  using (public.is_admin_or_supervisor(auth.uid())) with check (public.is_admin_or_supervisor(auth.uid()));
drop policy if exists "att adjust admin" on public.att_adjust;
create policy "att adjust admin" on public.att_adjust for all
  using (public.is_admin_or_supervisor(auth.uid())) with check (public.is_admin_or_supervisor(auth.uid()));
drop policy if exists "att settings read" on public.att_settings;
create policy "att settings read" on public.att_settings for select using (public.is_admin_or_supervisor(auth.uid()));
drop policy if exists "att settings write" on public.att_settings;
create policy "att settings write" on public.att_settings for update
  using (public.is_admin_or_supervisor(auth.uid())) with check (public.is_admin_or_supervisor(auth.uid()));

/** أيام البيع لكل بائع في فترة (لـ «حضر بلا بصمة»): [{seller: 'فرع|رقم', day, invoices}]. */
create or replace function public.att_sales_days(p_from date, p_to date)
returns table (seller text, day date, invoices bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin_or_supervisor(auth.uid()) then raise exception 'مش مسموح'; end if;
  return query
  select a.branch_code || '|' || a.sman, (a.sold_at at time zone 'Africa/Tripoli')::date, count(*)
  from amarsoft_invoices a
  where a.kind = 'sale' and not a.is_deleted and a.sman is not null
    and a.sold_at >= (p_from::timestamp at time zone 'Africa/Tripoli')
    and a.sold_at < ((p_to + 1)::timestamp at time zone 'Africa/Tripoli')
  group by 1, 2;
end $$;
revoke all on function public.att_sales_days(date, date) from public, anon;
grant execute on function public.att_sales_days(date, date) to authenticated;

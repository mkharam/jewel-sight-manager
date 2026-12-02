-- سرعة الرد في قروب الواتساب: الإدارة ترفع ملف «تصدير الدردشة» (بدون وسائط)، والتطبيق يخزّن الرسايل (الوقت،
-- اللي بعت، نوعها، أول النص) ويحسب لكل فرع وكل موظف: كم طلب (صورة قطعة ولا «وين موجود؟») رد عليه، وفي كم دقيقة.
-- الحسبة في المتصفح (lib/waReplies.ts) — هنا التخزين، ومين في أي فرع، وساعات الدوام.
create table if not exists public.wa_messages (
  id bigserial primary key,
  at timestamptz not null,
  sender text not null,
  kind text not null check (kind in ('txt', 'img', 'vid', 'aud', 'stk', 'doc', 'call', 'sys')),
  body text,
  -- نفس الرسالة لو انرفعت مرتين (تصديرين فيهم أيام مشتركة) ما تتكررش.
  key text not null unique,
  uploaded_by uuid default auth.uid(),
  uploaded_at timestamptz not null default now()
);
create index if not exists wa_messages_at_idx on public.wa_messages (at);

create table if not exists public.wa_people (
  wa_name text primary key,
  branch_code text,
  role text not null default 'asker' check (role in ('staff', 'asker', 'ignore')),
  eval_staff_id uuid references public.eval_staff(id) on delete set null,
  updated_at timestamptz not null default now()
);

create table if not exists public.wa_settings (
  id boolean primary key default true check (id),
  day_start int not null default 10 check (day_start between 0 and 23),
  day_end int not null default 22 check (day_end between 1 and 24),
  window_min int not null default 180 check (window_min between 10 and 1440)
);
insert into public.wa_settings (id) values (true) on conflict do nothing;

alter table public.wa_messages enable row level security;
alter table public.wa_people enable row level security;
alter table public.wa_settings enable row level security;
drop policy if exists "wa messages read" on public.wa_messages;
create policy "wa messages read" on public.wa_messages for select using (public.is_admin_or_supervisor(auth.uid()) or public.is_eval_admin(auth.uid()));
drop policy if exists "wa people read" on public.wa_people;
create policy "wa people read" on public.wa_people for select using (public.is_admin_or_supervisor(auth.uid()) or public.is_eval_admin(auth.uid()));
drop policy if exists "wa people write" on public.wa_people;
create policy "wa people write" on public.wa_people for all using (public.is_admin_or_supervisor(auth.uid())) with check (public.is_admin_or_supervisor(auth.uid()));
drop policy if exists "wa settings read" on public.wa_settings;
create policy "wa settings read" on public.wa_settings for select using (public.is_admin_or_supervisor(auth.uid()) or public.is_eval_admin(auth.uid()));
drop policy if exists "wa settings write" on public.wa_settings;
create policy "wa settings write" on public.wa_settings for update using (public.is_admin_or_supervisor(auth.uid())) with check (public.is_admin_or_supervisor(auth.uid()));

/** رفع رسايل: p_rows = [{at: 'YYYY-MM-DDTHH:MM:SS' بتوقيت طرابلس, sender, kind, body, key}],
 *  p_people = [{wa_name, branch_code, role}] تخمين أول مرة (ما يغيّرش اللي اتحدد قبل). */
create or replace function public.wa_ingest(p_rows jsonb, p_people jsonb default '[]')
returns jsonb language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.is_admin_or_supervisor(auth.uid()) then raise exception 'مش مسموح'; end if;
  insert into wa_messages (at, sender, kind, body, key)
  select (r->>'at')::timestamp at time zone 'Africa/Tripoli', left(r->>'sender', 120), r->>'kind', left(r->>'body', 300), left(r->>'key', 400)
  from jsonb_array_elements(p_rows) r
  on conflict (key) do nothing;
  get diagnostics n = row_count;
  insert into wa_people (wa_name, branch_code, role)
  select left(x->>'wa_name', 120), nullif(x->>'branch_code', ''), coalesce(nullif(x->>'role', ''), 'asker')
  from jsonb_array_elements(coalesce(p_people, '[]')) x
  on conflict (wa_name) do nothing;
  return jsonb_build_object('inserted', n);
end $$;
revoke all on function public.wa_ingest(jsonb, jsonb) from public, anon;
grant execute on function public.wa_ingest(jsonb, jsonb) to authenticated;

-- طلباته طلبات إدارة (يوصلوه طلبات الزباين: عمي محمد، بوي، عمي احمد) — كل الفروع لازم ترد عليها.
alter table public.wa_people add column if not exists mgmt boolean not null default false;

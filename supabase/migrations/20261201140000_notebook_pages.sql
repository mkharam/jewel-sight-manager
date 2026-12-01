-- «الكراسة»: الفروع تكتب المصروفات ودفعات الديون في كراسة ورق. كل يوم كل فرع يصوّر صفحة الكراسة من التطبيق،
-- والمدير العام (ولا المشرف العام) يفتح الصورة ويسجّل اللي فيها — والذكاء الاصطناعي يقرا الصورة ويقترح السطور.
--  • notebook_pages: صورة لكل صفحة (فرع، يوم، مين صوّرها)، وحالتها (جديدة / تسجّلت / ما فيهاش حاجة)، وقراءة الذكاء.
--  • المصروفات ودفعات الديون اللي تتسجّل منها تتربط بالصفحة (notebook_page_id) — باش أي رقم نعرفوا جا من وين.
--  • notebook_status(يوم): كل فرع صوّر ولا لا، وكم صفحة، وكم تسجّلت.
-- الديون اللي في الكراسة ومش في أمارسوفت: على جنب لين نلقولها حل (تقعد في قراءة الصفحة بس).
create or replace function public.my_branch_code() returns text
language sql stable security definer set search_path = public as $$
  select m.code from profiles p join amarsoft_branch_map m on m.branch_id = p.branch_id where p.id = auth.uid()
$$;
grant execute on function public.my_branch_code() to authenticated;

create table if not exists public.notebook_pages (
  id bigserial primary key,
  branch_code text not null,
  day date not null default ((now() at time zone 'Africa/Tripoli')::date),
  image_path text not null,
  note text,
  uploaded_by uuid not null default auth.uid(),
  uploaded_at timestamptz not null default now(),
  status text not null default 'new' check (status in ('new', 'entered', 'skipped')),
  entered_by uuid,
  entered_at timestamptz,
  ai jsonb,
  ai_at timestamptz
);
create index if not exists notebook_pages_day_idx on public.notebook_pages (day desc, branch_code);
alter table public.notebook_pages enable row level security;
grant select, insert, update, delete on public.notebook_pages to authenticated;
grant usage on sequence public.notebook_pages_id_seq to authenticated;

drop policy if exists "notebook read" on public.notebook_pages;
create policy "notebook read" on public.notebook_pages for select to authenticated
  using (public.is_admin_or_supervisor(auth.uid()) or branch_code = public.my_branch_code());
drop policy if exists "notebook upload" on public.notebook_pages;
create policy "notebook upload" on public.notebook_pages for insert to authenticated
  with check (uploaded_by = auth.uid() and (public.is_admin_or_supervisor(auth.uid()) or branch_code = public.my_branch_code()));
drop policy if exists "notebook review" on public.notebook_pages;
create policy "notebook review" on public.notebook_pages for update to authenticated
  using (public.is_admin_or_supervisor(auth.uid())) with check (public.is_admin_or_supervisor(auth.uid()));
drop policy if exists "notebook delete" on public.notebook_pages;
create policy "notebook delete" on public.notebook_pages for delete to authenticated
  using (public.is_admin_or_supervisor(auth.uid()) or (uploaded_by = auth.uid() and status = 'new' and day = (now() at time zone 'Africa/Tripoli')::date));

alter table public.expenses add column if not exists notebook_page_id bigint references public.notebook_pages (id) on delete set null;
alter table public.credit_payments add column if not exists notebook_page_id bigint references public.notebook_pages (id) on delete set null;
-- المشرف العام يسجّل مصروفات من صور الكراسة بس (مش مصروفات عامة).
drop policy if exists "supervisor notebook expenses" on public.expenses;
create policy "supervisor notebook expenses" on public.expenses for insert to authenticated
  with check (public.has_role(auth.uid(), 'supervisor') and notebook_page_id is not null);
drop policy if exists "supervisor read expenses" on public.expenses;
create policy "supervisor read expenses" on public.expenses for select to authenticated
  using (public.has_role(auth.uid(), 'supervisor'));

-- الصور: خانة خاصة. أي واحد في التطبيق يرفع؛ يشوفها المدير العام والمشرف العام واللي صوّرها.
insert into storage.buckets (id, name, public) values ('notebook', 'notebook', false) on conflict (id) do nothing;
drop policy if exists "notebook upload images" on storage.objects;
create policy "notebook upload images" on storage.objects for insert to authenticated with check (bucket_id = 'notebook');
drop policy if exists "notebook read images" on storage.objects;
create policy "notebook read images" on storage.objects for select to authenticated
  using (bucket_id = 'notebook' and (public.is_admin_or_supervisor(auth.uid()) or owner = auth.uid()));
drop policy if exists "notebook delete images" on storage.objects;
create policy "notebook delete images" on storage.objects for delete to authenticated
  using (bucket_id = 'notebook' and (public.is_admin_or_supervisor(auth.uid()) or owner = auth.uid()));

create or replace function public.notebook_status(p_day date)
returns table (branch_code text, branch_name text, pages bigint, entered bigint, last_at timestamptz, by_names text, expenses_n bigint, payments_n bigint)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not public.is_admin_or_supervisor(auth.uid()) then raise exception 'admins only'; end if;
  return query
  select m.code, coalesce(b.name, m.code),
    (select count(*) from notebook_pages n where n.branch_code = m.code and n.day = p_day),
    (select count(*) from notebook_pages n where n.branch_code = m.code and n.day = p_day and n.status <> 'new'),
    (select max(n.uploaded_at) from notebook_pages n where n.branch_code = m.code and n.day = p_day),
    (select string_agg(distinct p.full_name, '، ') from notebook_pages n join profiles p on p.id = n.uploaded_by where n.branch_code = m.code and n.day = p_day),
    (select count(*) from expenses x join notebook_pages n on n.id = x.notebook_page_id where n.branch_code = m.code and n.day = p_day),
    (select count(*) from credit_payments c join notebook_pages n on n.id = c.notebook_page_id where n.branch_code = m.code and n.day = p_day)
  from amarsoft_branch_map m left join branches b on b.id = m.branch_id
  where not m.separate
  order by m.code;
end $$;
grant execute on function public.notebook_status(date) to authenticated;

-- «إرسال إشعار»: الإدارة والمشرفين يبعتوا رسالة (ومعاها صفحة من البرنامج اختياري) لموظف ولا فرع ولا الكل.
-- توصل إشعار على التليفون، والضغط عليه يفتح البرنامج نفسه على الصفحة (حتى في الآيفون) — بدل روابط الواتساب
-- اللي تفتح في سفاري. وتتسجّل: مين شافها ومين لا.
create table if not exists public.notices (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  sender uuid default auth.uid() references auth.users(id) on delete set null,
  title text not null check (length(btrim(title)) between 1 and 120),
  body text check (length(body) <= 1000),
  url text check (url is null or url ~ '^/'),
  target text not null
);
create table if not exists public.notice_recipients (
  notice_id uuid not null references public.notices(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  read_at timestamptz,
  primary key (notice_id, user_id)
);
create index if not exists notice_recipients_user_idx on public.notice_recipients (user_id, notice_id);

alter table public.notices enable row level security;
alter table public.notice_recipients enable row level security;
drop policy if exists "notices read" on public.notices;
create policy "notices read" on public.notices for select using (
  sender = auth.uid() or public.is_admin_or_supervisor(auth.uid())
  or exists (select 1 from public.notice_recipients r where r.notice_id = id and r.user_id = auth.uid()));
drop policy if exists "notice recipients read" on public.notice_recipients;
create policy "notice recipients read" on public.notice_recipients for select using (
  user_id = auth.uid() or public.is_admin_or_supervisor(auth.uid())
  or exists (select 1 from public.notices n where n.id = notice_id and n.sender = auth.uid()));

/** يبعت: p_all = الكل، ولا فروع، ولا أشخاص (ولا الاثنين). يرجّع {id, recipients, with_push}. */
create or replace function public.send_notice(p_title text, p_body text, p_url text, p_all boolean, p_branch_ids uuid[], p_user_ids uuid[])
returns jsonb language plpgsql security definer set search_path = public, extensions, net, vault as $$
declare
  v_id uuid;
  v_ids uuid[];
  v_target text;
  anon_key text;
  webhook_secret text;
  n_push int;
begin
  if not public.is_admin_or_supervisor(auth.uid()) then raise exception 'الإرسال للإدارة والمشرفين بس'; end if;
  if nullif(btrim(coalesce(p_title, '')), '') is null then raise exception 'اكتب عنوان'; end if;
  if p_url is not null and p_url !~ '^/' then raise exception 'الرابط لازم يكون صفحة من البرنامج'; end if;
  select coalesce(array_agg(distinct p.id), '{}') into v_ids
  from profiles p
  where p.is_active and p.id <> auth.uid()
    and (coalesce(p_all, false) or p.branch_id = any(coalesce(p_branch_ids, '{}')) or p.id = any(coalesce(p_user_ids, '{}')));
  if array_length(v_ids, 1) is null then raise exception 'اختار لمين تبعت'; end if;
  v_target := case when coalesce(p_all, false) then 'الكل'
    else concat_ws(' + ',
      nullif((select string_agg(b.name, '، ' order by b.name) from branches b where b.id = any(coalesce(p_branch_ids, '{}'))), ''),
      nullif((select string_agg(coalesce(p.full_name, '—'), '، ' order by p.full_name) from profiles p where p.id = any(coalesce(p_user_ids, '{}'))), '')) end;
  insert into notices (title, body, url, target) values (btrim(p_title), nullif(btrim(coalesce(p_body, '')), ''), nullif(p_url, ''), coalesce(v_target, '—'))
  returning id into v_id;
  insert into notice_recipients (notice_id, user_id) select v_id, unnest(v_ids);
  select count(distinct user_id) into n_push from push_subscriptions where user_id = any(v_ids);

  select decrypted_secret into anon_key from vault.decrypted_secrets where name = 'analyze_image_anon_key' limit 1;
  select decrypted_secret into webhook_secret from vault.decrypted_secrets where name = 'push_webhook_secret' limit 1;
  if anon_key is not null and webhook_secret is not null then
    perform net.http_post(
      url := 'https://iiyaytfdxfvjcvzlnlpp.supabase.co/functions/v1/send-push',
      headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || anon_key, 'x-webhook-secret', webhook_secret),
      -- الضغط على الإشعار يفتح الرسالة (تتعلّم مقروءة) وهي تفتح الصفحة.
      body := jsonb_build_object('userIds', to_jsonb(v_ids), 'title', btrim(p_title), 'body', coalesce(btrim(p_body), ''),
                                 'url', '/notifications?notice=' || v_id));
  end if;
  return jsonb_build_object('id', v_id, 'recipients', array_length(v_ids, 1), 'with_push', n_push);
end $$;
revoke all on function public.send_notice(text, text, text, boolean, uuid[], uuid[]) from public, anon;
grant execute on function public.send_notice(text, text, text, boolean, uuid[], uuid[]) to authenticated;

/** الرسايل اللي وصلتني (آخر 50) — وتتعلّم مقروءة لما نفتحها. */
create or replace function public.my_notices()
returns table (id uuid, created_at timestamptz, title text, body text, url text, sender_name text, read_at timestamptz)
language sql stable security definer set search_path = public as $$
  select n.id, n.created_at, n.title, n.body, n.url, p.full_name, r.read_at
  from notice_recipients r join notices n on n.id = r.notice_id left join profiles p on p.id = n.sender
  where r.user_id = auth.uid() order by n.created_at desc limit 50
$$;
grant execute on function public.my_notices() to authenticated;

create or replace function public.notice_read(p_id uuid)
returns void language sql security definer set search_path = public as $$
  update notice_recipients set read_at = now() where notice_id = p_id and user_id = auth.uid() and read_at is null
$$;
grant execute on function public.notice_read(uuid) to authenticated;

/** اللي بعتّهم (ولا كلهم للإدارة): كل رسالة، لمين، كم شافها، ومين لسه. */
create or replace function public.sent_notices(p_limit int default 50)
returns table (id uuid, created_at timestamptz, title text, body text, url text, target text, sender_name text,
               total int, seen int, unseen_names text[])
language sql stable security definer set search_path = public as $$
  select n.id, n.created_at, n.title, n.body, n.url, n.target, s.full_name,
         count(r.*)::int, count(r.read_at)::int,
         coalesce(array_agg(coalesce(p.full_name, '—') order by p.full_name) filter (where r.read_at is null), '{}')
  from notices n
  left join notice_recipients r on r.notice_id = n.id
  left join profiles p on p.id = r.user_id
  left join profiles s on s.id = n.sender
  where n.sender = auth.uid() or public.has_role(auth.uid(), 'admin')
  group by n.id, s.full_name order by n.created_at desc limit greatest(1, least(p_limit, 200))
$$;
grant execute on function public.sent_notices(int) to authenticated;

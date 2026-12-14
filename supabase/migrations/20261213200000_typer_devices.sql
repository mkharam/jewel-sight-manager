-- «كاتب الفواتير» بلا دخول: كل كمبيوتر يطلّع كود من 4 أرقام، والمدير العام يوافق عليه من التطبيق (بيع من التلفون)،
-- والكمبيوتر ياخذ «مفتاح جهاز» مربوط بفرعه بس. ما فيش كلمة سر في الكاتب ولا في ملف التركيب.
-- المفتاح يوصل في الهيدر x-typer-token؛ القاعدة تخزّن الـ sha256 متاعه بس، والكمبيوتر يخزّنه مشفّر (DPAPI).
-- دوال الكاتب (feed / mark_typed / typer_result / set_rate) تقبل: حساب مسجّل (زي قبل) ولا جهاز موافق عليه لنفس الفرع.
-- بلا مفتاح موافق عليه ما ترجع شي (phone_sale_can_type = false → exception)، فما فيش بيانات زباين لحد مش معروف.

create table if not exists public.typer_devices (
  id uuid primary key default gen_random_uuid(),
  branch_code text not null,
  pc_name text not null default '',
  code text not null,
  secret_hash text,
  token_hash text unique,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'revoked')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references auth.users (id) on delete set null,
  last_seen_at timestamptz
);
alter table public.typer_devices enable row level security;   -- no policies: only the functions below touch it
revoke all on public.typer_devices from anon, authenticated;

create or replace function public.typer_sha(p text) returns text
language sql immutable set search_path = public, extensions as $$
  select encode(extensions.digest(p, 'sha256'), 'hex')
$$;
revoke all on function public.typer_sha(text) from public, anon, authenticated;

-- the approved device of this request (header x-typer-token), or null
create or replace function public.typer_device_id() returns uuid
language plpgsql volatile security definer set search_path = public as $$
declare
  v_tok text := nullif(nullif(current_setting('request.headers', true), '')::json ->> 'x-typer-token', '');
  v_id uuid;
begin
  if v_tok is null or length(v_tok) < 32 then return null; end if;
  select d.id into v_id from typer_devices d where d.token_hash = public.typer_sha(v_tok) and d.status = 'approved';
  if v_id is not null then
    update typer_devices set last_seen_at = now()
     where id = v_id and (last_seen_at is null or last_seen_at < now() - interval '1 minute');
  end if;
  return v_id;
end $$;
revoke all on function public.typer_device_id() from public, anon, authenticated;

-- a signed-in account (admin/supervisor or that branch's own) OR an approved device of that branch
create or replace function public.phone_sale_can_type(p_branch text) returns boolean
language plpgsql volatile security definer set search_path = public as $$
begin
  if p_branch is null then return false; end if;
  if auth.uid() is not null then
    return public.is_admin_or_supervisor(auth.uid()) or public.my_branch_code() = p_branch;
  end if;
  return exists (select 1 from typer_devices d where d.id = public.typer_device_id() and d.branch_code = p_branch);
end $$;
revoke all on function public.phone_sale_can_type(text) from public, anon;
grant execute on function public.phone_sale_can_type(text) to authenticated;

-- the feed's «user» line: the device's PC when there is no signed-in account
do $$
declare v_def text; v_old text := $s$'user', (select full_name from profiles where id = auth.uid()),$s$;
begin
  v_def := pg_get_functiondef('public.phone_sale_feed(text)'::regprocedure);
  if position(v_old in v_def) = 0 then raise exception 'phone_sale_feed: user line not found'; end if;
  v_def := replace(v_def, v_old,
    $s$'user', coalesce((select full_name from profiles where id = auth.uid()), (select 'كمبيوتر ' || d.pc_name from typer_devices d where d.id = public.typer_device_id())),$s$);
  execute v_def;
end $$;

-- the typer calls these with the device key (no account): anon may call them, the branch check above guards them
grant execute on function public.phone_sale_feed(text) to anon;
grant execute on function public.phone_sale_mark_typed(uuid, boolean) to anon;
grant execute on function public.phone_sale_typer_result(uuid, text, text, text) to anon;
grant execute on function public.phone_sale_set_rate(text, numeric, numeric) to anon;

-- 1) the PC asks: gets a 4-digit code to show (no data comes back)
create or replace function public.typer_pair_request(p_branch text, p_pc text, p_secret text) returns json
language plpgsql volatile security definer set search_path = public as $$
declare v_code text; v_id uuid; i int := 0;
begin
  if p_secret is null or length(p_secret) < 32 then raise exception 'طلب غلط'; end if;
  if not exists (select 1 from amarsoft_branch_map m where m.code = p_branch and not m.separate) then raise exception 'فرع غلط'; end if;
  delete from typer_devices where status in ('pending', 'rejected') and created_at < now() - interval '1 hour';
  if (select count(*) from typer_devices where status = 'pending') >= 20 then
    raise exception 'فيه طلبات كثير تستنى — جرّب بعد شوية';
  end if;
  loop
    v_code := lpad((floor(random() * 10000))::int::text, 4, '0'); i := i + 1;
    exit when i > 20 or not exists (select 1 from typer_devices where status = 'pending' and code = v_code);
  end loop;
  insert into typer_devices (branch_code, pc_name, code, secret_hash)
  values (p_branch, left(coalesce(trim(p_pc), ''), 60), v_code, public.typer_sha(p_secret))
  returning id into v_id;
  return json_build_object('id', v_id, 'code', v_code);
end $$;

-- 2) the PC asks again every few seconds: once approved it gets its key, one time only
create or replace function public.typer_pair_poll(p_id uuid, p_secret text) returns json
language plpgsql volatile security definer set search_path = public as $$
declare d typer_devices; v_tok text;
begin
  select * into d from typer_devices t where t.id = p_id and t.secret_hash = public.typer_sha(coalesce(p_secret, ''));
  if not found then return json_build_object('state', 'gone'); end if;
  if d.status = 'pending' then
    if d.created_at < now() - interval '1 hour' then return json_build_object('state', 'gone'); end if;
    return json_build_object('state', 'pending', 'code', d.code);
  end if;
  if d.status = 'approved' and d.token_hash is null then
    v_tok := encode(extensions.gen_random_bytes(32), 'hex');
    update typer_devices set token_hash = public.typer_sha(v_tok), secret_hash = null, last_seen_at = now() where id = d.id;
    return json_build_object('state', 'approved', 'token', v_tok, 'branch', d.branch_code);
  end if;
  return json_build_object('state', d.status);
end $$;

revoke all on function public.typer_pair_request(text, text, text) from public;
revoke all on function public.typer_pair_poll(uuid, text) from public;
grant execute on function public.typer_pair_request(text, text, text) to anon, authenticated;
grant execute on function public.typer_pair_poll(uuid, text) to anon, authenticated;

-- 3) the owner (admin) sees the waiting codes and the approved PCs, approves / refuses / removes
create or replace function public.typer_devices_list()
returns table (id uuid, branch_code text, pc_name text, code text, status text, created_at timestamptz,
               decided_at timestamptz, last_seen_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'للمدير العام بس'; end if;
  return query
    select d.id, d.branch_code, d.pc_name, d.code, d.status, d.created_at, d.decided_at, d.last_seen_at
      from typer_devices d
     where d.status = 'approved' or (d.status = 'pending' and d.created_at > now() - interval '1 hour')
     order by (d.status = 'pending') desc, d.branch_code, d.created_at desc;
end $$;

create or replace function public.typer_device_decide(p_id uuid, p_action text) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'للمدير العام بس'; end if;
  if p_action = 'approve' then
    update typer_devices set status = 'approved', decided_at = now(), decided_by = auth.uid()
     where id = p_id and status = 'pending' and created_at > now() - interval '1 hour';
    if not found then raise exception 'الطلب هذا انتهى — الكمبيوتر يطلّع كود جديد وحده'; end if;
  elsif p_action in ('reject', 'revoke') then
    update typer_devices set status = case when status = 'pending' then 'rejected' else 'revoked' end,
           decided_at = now(), decided_by = auth.uid()
     where id = p_id and status in ('pending', 'approved');
  else
    raise exception 'غلط';
  end if;
end $$;

revoke all on function public.typer_devices_list() from public, anon;
revoke all on function public.typer_device_decide(uuid, text) from public, anon;
grant execute on function public.typer_devices_list() to authenticated;
grant execute on function public.typer_device_decide(uuid, text) to authenticated;

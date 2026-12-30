-- رابط مجموعة زباين للفرع (حملة نهاية السنة): الإدارة تختار الفرع والمجموعة، وتبعت الرابط للفرع؛ الفرع يفتحه بحسابه من
-- تليفون المحل ويلقى الزباين والرسايل جاهزة للواتساب. الرابط يوري مجموعته بس، لحسابات فرعه والإدارة، ويوقف بعد 30 يوم ولا بيد الإدارة.
-- بلا دخول ما يطلع شي (أسماء وأرقام زباين).
do $$
declare d text;
begin
  -- نفس قائمة loyalty_outreach بلا فحص الدور — داخلية بس (ممنوعة على الكل)، والدوال تحت هي اللي تفحص.
  d := pg_get_functiondef('public.loyalty_outreach()'::regprocedure);
  if strpos(d, 'where per.total > 0 and public.has_role(auth.uid(), ''admin'')') = 0 then raise exception 'loyalty_outreach changed'; end if;
  d := replace(d, 'where per.total > 0 and public.has_role(auth.uid(), ''admin'')', 'where per.total > 0');
  d := replace(d, 'FUNCTION public.loyalty_outreach()', 'FUNCTION public._outreach_rows()');
  execute d;
end $$;
revoke all on function public._outreach_rows() from public, anon, authenticated;

create table if not exists public.outreach_links (
  id uuid primary key default gen_random_uuid(),
  branch_code text not null,
  category text not null default 'year_end_2026',
  who text not null check (who in ('none', 'card', 'all')),
  tier text check (tier in ('gold', 'silver', 'near', 'bronze')),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days'
);
alter table public.outreach_links enable row level security;
drop policy if exists "outreach links admin" on public.outreach_links;
create policy "outreach links admin" on public.outreach_links for all to authenticated
  using (public.has_role(auth.uid(), 'admin')) with check (public.has_role(auth.uid(), 'admin'));
revoke all on public.outreach_links from anon;
grant select, insert, update, delete on public.outreach_links to authenticated;

-- الرابط لو الحساب مسموحله وما وفاش وقته؛ غيرها خطأ واضح.
create or replace function public._outreach_link(p_id uuid) returns public.outreach_links
language plpgsql stable security definer set search_path to 'public' as $$
declare l public.outreach_links;
begin
  select * into l from outreach_links where id = p_id;
  if auth.uid() is null or l.id is null or not (public.has_role(auth.uid(), 'admin')
      or l.branch_code in (select code from public.loyalty_counter_branches())) then
    raise exception 'الرابط هذا مش لفرعك';
  end if;
  if l.expires_at <= now() then raise exception 'الرابط وقف — اطلب واحد جديد من الإدارة'; end if;
  return l;
end $$;
revoke all on function public._outreach_link(uuid) from public, anon, authenticated;

create or replace function public._outreach_link_rows(l public.outreach_links) returns setof record
language sql stable security definer set search_path to 'public' as $$
  select r.phone9, r.phone, r.full_name, r.branch_code, r.branch_name, r.purchase_days, r.total_ld, r.last_at, r.has_card, r.card_installed, r.contacted
  from public._outreach_rows() r
  where r.branch_code = l.branch_code
    and (l.who = 'all' or r.has_card = (l.who = 'card'))
    and (l.tier is null or l.tier = case when r.total_ld >= 100000 then 'gold' when r.total_ld >= 70000 then 'silver' when r.total_ld >= 50000 then 'near' else 'bronze' end)
$$;
revoke all on function public._outreach_link_rows(public.outreach_links) from public, anon, authenticated;

create or replace function public.outreach_link_open(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare l public.outreach_links := public._outreach_link(p_id);
begin
  return (
    select jsonb_build_object('branch_code', l.branch_code, 'who', l.who, 'tier', l.tier, 'category', l.category, 'expires_at', l.expires_at,
      'branch_name', (select regexp_replace(b.name, '^\d+\s*-\s*', '') from branches b where b.code = l.branch_code),
      'branch_phone', (select b.phone from branches b where b.code = l.branch_code),
      'rows', coalesce((select jsonb_agg(to_jsonb(x) order by x.total_ld desc) from public._outreach_link_rows(l)
        x(phone9 text, phone text, full_name text, branch_code text, branch_name text, purchase_days bigint, total_ld numeric, last_at timestamptz,
          has_card boolean, card_installed boolean, contacted text[])), '[]'::jsonb)));
end $$;
revoke all on function public.outreach_link_open(uuid) from public, anon;
grant execute on function public.outreach_link_open(uuid) to authenticated;

create or replace function public.outreach_link_mark(p_id uuid, p_phone9 text, p_done boolean) returns void
language plpgsql security definer set search_path to 'public' as $$
declare l public.outreach_links := public._outreach_link(p_id);
begin
  if not exists (select 1 from public._outreach_rows() r where r.phone9 = p_phone9 and r.branch_code = l.branch_code) then
    raise exception 'الزبون مش من فرع الرابط';
  end if;
  if p_done then
    insert into loyalty_contacts (phone9, category, contacted_by) values (p_phone9, l.category, auth.uid())
    on conflict (phone9, category) do update set contacted_at = now(), contacted_by = excluded.contacted_by;
  else
    delete from loyalty_contacts where phone9 = p_phone9 and category = l.category;
  end if;
end $$;
revoke all on function public.outreach_link_mark(uuid, text, boolean) from public, anon;
grant execute on function public.outreach_link_mark(uuid, text, boolean) to authenticated;

-- 1) «زباين الفرع»: لما الموظف يدوّر، تطلعله زادة النتايج من الفروع الثانية (زبون فرع ثاني جا لفرعه).
--    بلا بحث القائمة تقعد على فرعه بس. البحث على الخادم (ما تمشيش قايمة الفروع الثانية كاملة للتليفون).
-- 2) الإدارة تحذف بطاقة (نفس «حذف البطاقة» في لوحة MSTRMND: POST /cards/{id}/remove من mstrmnd-link?action=remove)،
--    والحذف يتسجّل. لو الزبون طلّع بطاقة جديدة بعدها، شرياته القديمة تنضاف للجديدة من أول (الحماية من التكرار
--    بقت لكل بطاقة، مش لكل فاتورة).

-- كتابة عربية موحّدة للبحث: أ/إ/آ = ا، ة = ه، ى = ي، بلا تشكيل، والأرقام العربية = 0-9.
create or replace function public.ar_norm(p text)
returns text language sql immutable parallel safe set search_path to 'public'
as $$
  select btrim(regexp_replace(lower(translate(
    regexp_replace(normalize(coalesce(p, ''), NFKC), '[ً-ْٰـ]', '', 'g'),
    'أإآٱةىؤئ٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', 'ااااهيوي01234567890123456789')), '\s+', ' ', 'g'))
$$;

-- كل اللي عندهم بطاقة (داخلي — اللي يستعملوه: loyalty_branch_customers و loyalty_customers_search).
drop function if exists public.loyalty_branch_customers();
create or replace function public.loyalty_customers_all()
returns table(
  customer_id text, full_name text, phone9 text, branch_code text, used_code text, office boolean, card_created timestamptz,
  lvl_level text, lvl_pct numeric, lvl_purchases numeric, lvl_to_next numeric, lvl_status text, lvl_card_id bigint,
  stamp_now int, stamp_rewards int, stamp_status text, stamp_card_id bigint,
  invoices bigint, spend_ld numeric, last_at timestamptz, last_branch text, inv_names text[]
)
language sql stable security definer set search_path to 'public'
as $$
  with st as (select template_id tpl, stamp_template_id stpl from mstrmnd_sync_settings where id = 1),
  cb as (select * from public.mstrmnd_customer_branches_all()),
  inv as (
    select right(regexp_replace(a.details->>'phone', '\D', '', 'g'), 9) p9,
           count(*) filter (where a.kind = 'sale') n,
           round(sum(case when a.kind = 'return' then -1 else 1 end * a.net_dirhams) / 1000.0) spend,
           max(a.sold_at) filter (where a.kind = 'sale') last_at,
           (array_agg(a.branch_code order by a.sold_at desc) filter (where a.kind = 'sale'))[1] last_branch,
           array_remove(array_agg(distinct nullif(btrim(a.details->>'customer'), '')), null) names
    from amarsoft_invoices a
    where not a.is_deleted and a.kind in ('sale', 'return')
      and length(regexp_replace(coalesce(a.details->>'phone', ''), '\D', '', 'g')) >= 9
      and not public.amarsoft_internal_customer(a.details->>'customer')
    group by 1
  )
  select c.id, c.full_name, c.phone9, cb.branch_code, cb.used_code, coalesce(cb.office, false),
         (select to_timestamp(min((e->>'card_created')::bigint)) from jsonb_array_elements(c.cards) e),
         l.card->>'level', (l.card->>'discount_pct')::numeric, (l.card->>'purchases')::numeric, (l.card->>'to_next')::numeric,
         l.card->>'status', (l.card->>'card_id')::bigint,
         (s.card->>'stamps_now')::int, (s.card->>'rewards_unused')::int, s.card->>'status', (s.card->>'card_id')::bigint,
         coalesce(inv.n, 0), coalesce(inv.spend, 0), inv.last_at, inv.last_branch, coalesce(inv.names, '{}')
  from mstrmnd_customers c
  cross join st
  left join lateral (select e card from jsonb_array_elements(c.cards) e where (e->>'template_id')::int = st.tpl limit 1) l on true
  left join lateral (select e card from jsonb_array_elements(c.cards) e where (e->>'template_id')::int = st.stpl limit 1) s on true
  left join cb on cb.customer_id = c.id
  left join inv on inv.p9 = c.phone9
  where jsonb_array_length(coalesce(c.cards, '[]'::jsonb)) > 0
$$;
revoke execute on function public.loyalty_customers_all() from public, anon, authenticated;

-- الموظف: فرعه (طلّعها عنده ولا يشري منه أكثر) + اللي بلا فرع معروف. المشرف والإدارة: الكل.
create or replace function public.loyalty_branch_customers()
returns table(
  customer_id text, full_name text, phone9 text, branch_code text, used_code text, office boolean, card_created timestamptz,
  lvl_level text, lvl_pct numeric, lvl_purchases numeric, lvl_to_next numeric, lvl_status text, lvl_card_id bigint,
  stamp_now int, stamp_rewards int, stamp_status text, stamp_card_id bigint,
  invoices bigint, spend_ld numeric, last_at timestamptz, last_branch text, inv_names text[]
)
language sql stable security definer set search_path to 'public'
as $$
  with mine as (select code from public.loyalty_counter_branches()),
  lead as (select count(*) > 1 v from mine)
  select a.* from public.loyalty_customers_all() a
  where auth.uid() is not null
    and ((select v from lead) or a.branch_code in (select code from mine) or a.used_code in (select code from mine)
         or (a.branch_code is null and a.used_code is null))
$$;
revoke execute on function public.loyalty_branch_customers() from public, anon;
grant execute on function public.loyalty_branch_customers() to authenticated;

-- البحث في الفروع الثانية (اللي مش في قائمة الموظف): 3 أرقام من التليفون وفوق، ولا حرفين من الاسم وفوق. 30 على الأكثر.
create or replace function public.loyalty_customers_search(p_q text)
returns table(
  customer_id text, full_name text, phone9 text, branch_code text, used_code text, office boolean, card_created timestamptz,
  lvl_level text, lvl_pct numeric, lvl_purchases numeric, lvl_to_next numeric, lvl_status text, lvl_card_id bigint,
  stamp_now int, stamp_rewards int, stamp_status text, stamp_card_id bigint,
  invoices bigint, spend_ld numeric, last_at timestamptz, last_branch text, inv_names text[]
)
language sql stable security definer set search_path to 'public'
as $$
  with mine as (select code from public.loyalty_counter_branches()),
  q as (select public.ar_norm(p_q) nq,
               regexp_replace(regexp_replace(public.ar_norm(p_q), '\D', '', 'g'), '^(00218|218|0)', '') d,
               public.ar_norm(p_q) ~ '^[0-9 +()-]+$' digits)
  select a.* from public.loyalty_customers_all() a, q
  where auth.uid() is not null
    and not (a.branch_code in (select code from mine) or a.used_code in (select code from mine)
             or (a.branch_code is null and a.used_code is null))
    and case when q.digits then length(q.d) >= 3 and a.phone9 like '%' || q.d || '%'
             else length(q.nq) >= 2 and (
               replace(public.ar_norm(coalesce(a.full_name, '') || ' | ' || array_to_string(a.inv_names, ' ')), ' ', '') like '%' || replace(q.nq, ' ', '') || '%'
               or (select bool_and(h.hay like '%' || w || '%' or replace(h.hay, ' ', '') like '%' || regexp_replace(w, '^ال', '') || '%')
                   from unnest(string_to_array(q.nq, ' ')) w,
                        lateral (select public.ar_norm(coalesce(a.full_name, '') || ' | ' || array_to_string(a.inv_names, ' ')) hay) h))
        end
  order by a.card_created desc nulls last
  limit 30
$$;
revoke execute on function public.loyalty_customers_search(text) from public, anon;
grant execute on function public.loyalty_customers_search(text) to authenticated;

-- سجل البطاقات اللي انحذفت (مين حذفها، وشن كان عليها، وهل MSTRMND قبل).
create table if not exists public.mstrmnd_card_removals (
  id bigserial primary key,
  card_id bigint not null,
  customer_id text,
  template_id int,
  full_name text,
  phone9 text,
  level text,
  purchases numeric,
  stamps int,
  reason text,
  removed_by uuid,
  http_status int,
  ok boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists mstrmnd_card_removals_card on public.mstrmnd_card_removals (card_id);
alter table public.mstrmnd_card_removals enable row level security;
drop policy if exists "card removals admin read" on public.mstrmnd_card_removals;
create policy "card removals admin read" on public.mstrmnd_card_removals for select using (public.has_role(auth.uid(), 'admin'));
revoke all on public.mstrmnd_card_removals from anon;
grant select on public.mstrmnd_card_removals to authenticated;

-- الشريات القديمة للبطاقة الجديدة: الحماية من التكرار لكل بطاقة (بطاقة انحذفت وطلعت جديدة تاخذ شرياتها من أول)،
-- وعمليات MSTRMND قبل ما تطلع البطاقة الجديدة ما تنحسبش عليها.
do $$
declare
  def text := pg_get_functiondef('public.mstrmnd_backfill_new_members()'::regprocedure);
  r record;
begin
  if position('n.card_created' in def) > 0 then return; end if;
  for r in select * from (values
    ('select c.id, c.full_name, c.phone9, (k->>''card_id'')::bigint card_id',
     'select c.id, c.full_name, c.phone9, (k->>''card_id'')::bigint card_id, nullif(k->>''card_created'', '''')::bigint card_created'),
    ('select n.id cust, n.full_name, n.card_id, a.id inv_id,',
     'select n.id cust, n.full_name, n.card_id, n.card_created, a.id inv_id,'),
    ('and not exists (select 1 from mstrmnd_sync s where s.invoice_id = a.id and s.mode = ''live'' and s.template_id = 908119 and s.status = ''sent'')',
     'and not exists (select 1 from mstrmnd_sync s where s.invoice_id = a.id and s.mode = ''live'' and s.template_id = 908119 and s.status = ''sent'' and s.card_id = n.card_id)'),
    ('and not exists (select 1 from mstrmnd_backfill b where b.invoice_id = a.id and b.op like ''add%'')',
     'and not exists (select 1 from mstrmnd_backfill b where b.invoice_id = a.id and b.op like ''add%'' and b.card_id = n.card_id)'),
    ('where t.customer_id = inv.cust and t.template_id = 908119',
     'where t.customer_id = inv.cust and t.template_id = 908119 and (inv.card_created is null or t.created_at >= to_timestamp(inv.card_created) - interval ''5 minutes'')')
  ) v(old, new)
  loop
    if (length(def) - length(replace(def, r.old, ''))) / length(r.old) <> 1 then
      raise exception 'backfill anchor not found once: %', r.old;
    end if;
    def := replace(def, r.old, r.new);
  end loop;
  execute def;
end $$;

-- MSTRMND بمفتاح الـ API (ما ينتهيش) بدل دخول الحساب (رمز التجديد يموت بعد 30 يوم: الربط وقف 8/12 لين حد يدخل من جديد).
-- * الربط يحط المفتاح هنا من السر MSTRMND_API_KEY، باش دوال قاعدة البيانات اللي تكتب في MSTRMND (مراجعة البطاقات،
--   شريات الأعضاء الجدد) تخدم بيه. الجدول للخادم بس (RLS بلا سياسات).
-- * المفتاح يعرّف البطاقة برقمها التسلسلي (349348-640-403)، مش برقم MSTRMND الداخلي. card_id يقعد زي ما هو في كل
--   الجداول والدوال، والرقم التسلسلي يتحفظ جنبه (serial في بطاقات mstrmnd_customers، card_serial في mstrmnd_sync).
--   البطاقة الجديدة اللي ما عندهاش رقم داخلي card_id متاعها أرقام التسلسلي (349348640403).
-- * أحداث البطاقات (مسح، رصيد، تركيب، حذف) توصل من MSTRMND بالـ webhook (mstrmnd-webhook) لـ mstrmnd_events.
--   التركيب يتزاد لـ mstrmnd_transactions («Card installed» بمصدره b01…) برقم سالب (−رقم الحدث) باش فرع الـ QR يقعد يخدم.
alter table public.mstrmnd_auth add column if not exists api_key text;
alter table public.mstrmnd_sync add column if not exists card_serial text;
alter table public.mstrmnd_card_removals add column if not exists serial text;
alter table public.mstrmnd_sync_settings
  add column if not exists last_error text,
  add column if not exists last_error_at timestamptz,
  add column if not exists webhook_result jsonb;

create table if not exists public.mstrmnd_events (
  id bigint generated always as identity primary key,
  event text not null,
  serial text,
  customer_id text,
  template_id integer,
  utm text,
  "user" jsonb,
  purchase_sum numeric,
  comment text,
  at timestamptz,
  payload jsonb,
  tx_operation text,
  received_at timestamptz not null default now()
);
create index if not exists mstrmnd_events_serial_at on public.mstrmnd_events (serial, at desc);
alter table public.mstrmnd_events enable row level security;

-- رقم البطاقة التسلسلي من نسخة البطاقات.
create or replace function public.mstrmnd_card_serial(p_card bigint)
returns text language sql stable security definer set search_path = public as $$
  select k->>'serial' from mstrmnd_customers c, jsonb_array_elements(c.cards) k
  where (k->>'card_id')::bigint = p_card and k->>'serial' is not null limit 1
$$;
revoke execute on function public.mstrmnd_card_serial(bigint) from public, anon, authenticated;

-- حالة الربط للشريط الأحمر عند الإدارة: وقف أكثر من ساعة، ولا آخر دورة طاحت.
create or replace function public.mstrmnd_link_health()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'mode', s.mode, 'last_run_at', s.last_run_at, 'error', s.last_error, 'error_at', s.last_error_at,
    'stale', s.mode = 'live' and (s.last_run_at is null or s.last_run_at < now() - interval '1 hour'))
  from mstrmnd_sync_settings s
  where s.id = 1 and public.has_role(auth.uid(), 'admin')
$$;
revoke execute on function public.mstrmnd_link_health() from public, anon;
grant execute on function public.mstrmnd_link_health() to authenticated;

create or replace function pg_temp.rep(d text, a text, b text) returns text language plpgsql as $$
begin
  if strpos(d, a) = 0 then raise exception 'pattern not found: %', a; end if;
  return replace(d, a, b);
end $$;

-- مراجعة البطاقات: تنقيص المسحة الغلط بالمفتاح والرقم التسلسلي.
do $$
declare d text;
begin
  d := pg_get_functiondef('public.loyalty_card_review_decide(bigint, text)'::regprocedure);
  d := pg_temp.rep(d, 'select a.access_token into tok from mstrmnd_auth a where a.id = 1 and a.access_expires_at > now() + interval ''3 minutes'';',
                      'select a.api_key into tok from mstrmnd_auth a where a.id = 1;');
  d := pg_temp.rep(d, 'الربط مع MSTRMND قاعد يجدد الدخول، جرب بعد دقيقتين', 'مفتاح MSTRMND لسه ما وصلش، جرب بعد 10 دقايق');
  d := pg_temp.rep(d, 'if not public.mstrmnd_link_acquire(60) then',
                      'if public.mstrmnd_card_serial((c->>''card_id'')::bigint) is null then raise exception ''البطاقة مش في نسخة MSTRMND، استنى دورة الربط الجاية''; end if;
  if not public.mstrmnd_link_acquire(60) then');
  d := pg_temp.rep(d, '''https://api.digitalwallet.cards/cards/'' || (c->>''card_id'') || ''/subtract-point''',
                      '''https://api.digitalwallet.cards/api/v2/cards/'' || public.mstrmnd_card_serial((c->>''card_id'')::bigint) || ''/subtract-point''');
  d := pg_temp.rep(d, '''Authorization'', ''Bearer '' || tok', '''X-API-Key'', tok');
  d := pg_temp.rep(d, 'jsonb_build_object(''sourceType'', 1, ''points'', amt::int,', 'jsonb_build_object(''points'', amt::int,');
  execute d;

  -- شريات الأعضاء الجدد القديمة: نفس الشي، والبطاقة اللي ما عندهاش رقم تسلسلي في النسخة تستنى الدورة الجاية.
  d := pg_get_functiondef('public.mstrmnd_backfill_new_members()'::regprocedure);
  d := pg_temp.rep(d, 'select access_token into tok from mstrmnd_auth where id = 1 and access_expires_at > now() + interval ''3 minutes'';',
                      'select api_key into tok from mstrmnd_auth where id = 1;');
  d := pg_temp.rep(d, 'nullif(k->>''card_created'', '''')::bigint card_created',
                      'nullif(k->>''card_created'', '''')::bigint card_created, k->>''serial'' serial');
  d := pg_temp.rep(d, 'where (k->>''template_id'')::int = 908119 and c.phone9 is not null',
                      'where (k->>''template_id'')::int = 908119 and c.phone9 is not null and k->>''serial'' is not null');
  d := pg_temp.rep(d, 'select n.id cust, n.full_name, n.card_id, n.card_created,', 'select n.id cust, n.full_name, n.card_id, n.serial, n.card_created,');
  d := pg_temp.rep(d, '''https://api.digitalwallet.cards/cards/'' || r.card_id || ''/add-point''',
                      '''https://api.digitalwallet.cards/api/v2/cards/'' || r.serial || ''/add-point''');
  d := pg_temp.rep(d, '''Authorization'', ''Bearer '' || tok', '''X-API-Key'', tok');
  d := pg_temp.rep(d, 'jsonb_build_object(''sourceType'', 1, ''points'', r.ld::int,', 'jsonb_build_object(''points'', r.ld::int,');
  -- «خلص» بس للي بطاقته عندها رقم تسلسلي (اللي تخطيناه فوق يستنى النسخة الجاية بدل ما يتعلّم خالص).
  d := pg_temp.rep(d, 'where exists (select 1 from jsonb_array_elements(c.cards) k where (k->>''template_id'')::int = 908119)',
                      'where exists (select 1 from jsonb_array_elements(c.cards) k where (k->>''template_id'')::int = 908119 and k->>''serial'' is not null)');
  execute d;
end $$;

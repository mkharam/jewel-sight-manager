-- عيار 21 موجود في حي الأندلس والجرابة بس، فما يدخلش في وزن المقارنة بين الفروع والموظفين
-- (المتصدرون، الجوايز، «قدام عادته»). ويبان بروحه: karat21_sales (المدير العام بس).
create or replace function public.is_karat21(it jsonb) returns boolean
language sql immutable set search_path to 'public'
as $$ select coalesce((it->>'purity')::numeric, 0) between 0.85 and 0.95 $$;

do $$
declare
  r record; d text; n text;
begin
  for r in select * from (values
    ('leaderboard_quality', 'coalesce((it->>''grams'')::numeric, 0) g,'),
    ('meeting_branch_trend', 'coalesce((it->>''grams'')::numeric, 0) g'),
    ('meeting_lent_pieces', 'coalesce((it->>''grams'')::numeric, 0),')
  ) v(fn, frag) loop
    select pg_get_functiondef(p.oid) into d from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = r.fn;
    if position('is_karat21' in d) > 0 then continue; end if;
    n := replace(d, r.frag, replace(r.frag, 'coalesce((it->>''grams'')::numeric, 0)',
      'case when public.is_karat21(it) then 0 else coalesce((it->>''grams'')::numeric, 0) end'));
    if n = d then raise exception 'fragment not found in %', r.fn; end if;
    execute n;
  end loop;
end $$;

-- فواتير فيها عيار 21: وزنه وقيمته وقيمة ذهبه، وهل الفاتورة كلها عيار 21.
create or replace function public.karat21_sales(p_start timestamptz, p_end timestamptz)
returns table(branch_code text, sman text, seller text, invoice_no text, invoice_date date, pieces numeric, grams numeric,
              amount_lyd numeric, gold_lyd numeric, only21 boolean, items text)
language plpgsql stable security definer set search_path to 'public'
as $$
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'admins only'; end if;
  return query
  select a.branch_code, coalesce(a.sman, ''), coalesce(nullif(pr.full_name, ''), s.name, nullif(a.sman, ''), 'بلا بائع'),
         a.invoice_no, a.invoice_date, x.pcs, round(x.g, 2), round(x.amt, 0),
         round(x.pg * public.gold_lyd_per_pure_gram((a.sold_at at time zone 'Africa/Tripoli')::date), 0), x.only21, x.names
  from amarsoft_invoices a
  cross join lateral (
    select sum((it->>'pcs')::numeric) filter (where public.is_karat21(it)) pcs,
           sum((it->>'grams')::numeric) filter (where public.is_karat21(it)) g,
           sum((it->>'pure_grams')::numeric) filter (where public.is_karat21(it)) pg,
           sum((it->>'amount_dirhams')::numeric) filter (where public.is_karat21(it)) / 1000 amt,
           bool_and(public.is_karat21(it)) only21,
           string_agg(it->>'desc', '، ') filter (where public.is_karat21(it)) names
    from jsonb_array_elements(a.items) it
  ) x
  left join amarsoft_salesmen s on s.branch_code = a.branch_code and s.sman = a.sman
  left join profiles pr on pr.id = s.profile_id
  where a.kind = 'sale' and not a.is_deleted and a.sold_at >= p_start and a.sold_at < p_end
    and not public.amarsoft_internal_customer(a.details->>'customer')
    and a.branch_code not in (select code from amarsoft_branch_map where separate)
    and x.g > 0
  order by a.invoice_date desc, a.invoice_no desc;
end $$;
revoke all on function public.karat21_sales(timestamptz, timestamptz) from public, anon;
grant execute on function public.karat21_sales(timestamptz, timestamptz) to authenticated;

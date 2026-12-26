-- كم من وزن وقيمة كل فرع عيار 21، شهر بشهر (المرتجع بالناقص) — باش الوزن الكلي ينفصل لعيار 18 و21 في المقارنات.
create or replace function public.karat21_monthly(p_start timestamptz, p_end timestamptz)
returns table(branch_code text, ym text, grams numeric, lyd numeric)
language plpgsql stable security definer set search_path to 'public'
as $$
#variable_conflict use_column
begin
  if not (public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'supervisor')) then raise exception 'admins only'; end if;
  return query
  select a.branch_code, to_char(a.sold_at at time zone 'Africa/Tripoli', 'YYYY-MM'),
         round(sum((case when a.kind = 'return' then -1 else 1 end) * coalesce((it->>'grams')::numeric, 0)), 2),
         round(sum((case when a.kind = 'return' then -1 else 1 end) * coalesce((it->>'amount_dirhams')::numeric, 0)) / 1000, 0)
  from amarsoft_invoices a cross join lateral jsonb_array_elements(a.items) it
  where not a.is_deleted and a.sold_at >= p_start and a.sold_at < p_end and public.is_karat21(it)
    and not public.amarsoft_internal_customer(a.details->>'customer')
  group by 1, 2 order by 1, 2;
end $$;
revoke all on function public.karat21_monthly(timestamptz, timestamptz) from public, anon;
grant execute on function public.karat21_monthly(timestamptz, timestamptz) to authenticated;

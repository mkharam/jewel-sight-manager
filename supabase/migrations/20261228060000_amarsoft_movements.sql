-- Every line of Amarsoft's movement log (trn_stockdB.DBF), deleted lines included, one row per file record.
-- Lets anyone working on the app trace a piece (tagging, transfers, sales, returns, deletions) with SQL,
-- without the shop server. Filled by scripts/amarsoft-sync.ps1 → amarsoft-sync edge function (kind "movements").
create table if not exists public.amarsoft_movements (
  branch_code  text    not null,
  year_folder  text    not null,
  recno        integer not null,            -- record number in the .dbf (0-based); stable until Amarsoft packs the file
  deleted      boolean not null,            -- FoxPro delete flag: the document was deleted (or the line replaced by an edit)
  trn_type     text,                        -- TSF tagging in · SRC received from branch · SRT sale return · RSL sale · STB sent to branch
  trn_no       text,
  trn_date     date,
  tag          text,                        -- ITEMSUB: the piece barcode (8 digits); bulk gold has none
  item_code    text,                        -- e.g. 18KB
  carat        text,
  pcs          numeric,                     -- +1 in / -1 out
  grams        numeric,                     -- GROSSQTY, signed
  pure_grams   numeric,
  making_rate  numeric,                     -- MD_RATE (LD per gram)
  amount       numeric,                     -- AMOUNT (LD)
  updated_at   timestamptz not null default now(),
  primary key (branch_code, year_folder, recno)
);
create index if not exists amarsoft_movements_tag_idx on public.amarsoft_movements (tag);
create index if not exists amarsoft_movements_doc_idx on public.amarsoft_movements (branch_code, trn_type, trn_no);

alter table public.amarsoft_movements enable row level security;
drop policy if exists "managers read amarsoft movements" on public.amarsoft_movements;
create policy "managers read amarsoft movements" on public.amarsoft_movements
  for select to authenticated using (public.is_manager_or_admin(auth.uid()));

-- FoxPro writes '*****' when a number overflows its field: treat anything that isn't a number as null.
create or replace function public.amarsoft_num(v text) returns numeric language sql immutable as $$
  select case when v ~ '^\s*-?[0-9]*\.?[0-9]+\s*$' then v::numeric end
$$;

-- p = {branch, year, count, reset, rows:[{r,d,t,n,dt,tag,ic,c,pcs,g,pg,mr,a}]}
-- count = records now in the file: rows past it are gone (file packed). reset = the sender lost its state, start over.
create or replace function public.amarsoft_ingest_movements(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare b text := p->>'branch'; y text := p->>'year'; n int; gone int := 0;
begin
  if b is null or y is null then raise exception 'branch and year required'; end if;
  if coalesce((p->>'reset')::boolean, false) then
    delete from amarsoft_movements where branch_code = b and year_folder = y;
  end if;
  if p ? 'count' then
    delete from amarsoft_movements where branch_code = b and year_folder = y and recno >= (p->>'count')::int;
    get diagnostics gone = row_count;
  end if;
  insert into amarsoft_movements as m (branch_code, year_folder, recno, deleted, trn_type, trn_no, trn_date, tag, item_code,
                                       carat, pcs, grams, pure_grams, making_rate, amount, updated_at)
  select b, y, (r->>'r')::int, (r->>'d')::boolean, nullif(r->>'t',''), nullif(r->>'n',''),
         case when r->>'dt' ~ '^\d{4}-\d{2}-\d{2}$' then (r->>'dt')::date end,
         nullif(r->>'tag',''), nullif(r->>'ic',''), nullif(r->>'c',''),
         amarsoft_num(r->>'pcs'), amarsoft_num(r->>'g'), amarsoft_num(r->>'pg'),
         amarsoft_num(r->>'mr'), amarsoft_num(r->>'a'), now()
  from jsonb_array_elements(coalesce(p->'rows', '[]'::jsonb)) r
  on conflict (branch_code, year_folder, recno) do update set
    deleted = excluded.deleted, trn_type = excluded.trn_type, trn_no = excluded.trn_no, trn_date = excluded.trn_date,
    tag = excluded.tag, item_code = excluded.item_code, carat = excluded.carat, pcs = excluded.pcs, grams = excluded.grams,
    pure_grams = excluded.pure_grams, making_rate = excluded.making_rate, amount = excluded.amount, updated_at = now();
  get diagnostics n = row_count;
  return jsonb_build_object('movements_upserted', n, 'movements_removed', gone);
end $$;
revoke all on function public.amarsoft_ingest_movements(jsonb) from public, anon, authenticated;
grant execute on function public.amarsoft_ingest_movements(jsonb) to service_role;

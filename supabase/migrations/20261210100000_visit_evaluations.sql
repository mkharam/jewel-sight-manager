-- تقييم الزيارات (سراج): يدور بين الفروع ويقيّم أي موظف في أي فرع — اليوم ولا أمس بس (لو فاته).
-- لحاله: ما يدخلش في درجة التقييم ولا الجوايز (جدول staff_evaluations ما يتلمسش). نفس الـ12 بند.
create table if not exists public.visit_evaluations (
  id uuid primary key default gen_random_uuid(),
  day date not null,
  evaluator uuid not null references auth.users(id) on delete cascade,
  subject_id uuid not null references public.eval_staff(id) on delete cascade,
  scores jsonb not null default '{}',
  overall numeric,
  strengths text,
  improvements text,
  notes text,
  absent boolean not null default false,
  absence_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (day, evaluator, subject_id)
);
create index if not exists visit_evaluations_day_idx on public.visit_evaluations (day);

alter table public.visit_evaluations enable row level security;
drop policy if exists visit_eval_read on public.visit_evaluations;
create policy visit_eval_read on public.visit_evaluations for select to authenticated
  using (public.is_eval_admin(auth.uid()));
-- الكتابة من الدالة بس.
revoke insert, update, delete on public.visit_evaluations from anon, authenticated;

-- p: { day, subject_id, scores: {key: 1..5}, strengths, improvements, notes, absent, absence_reason }
create or replace function public.visit_eval_submit(p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_today date := (now() at time zone 'Africa/Tripoli')::date;
  v_day date := (p->>'day')::date;
  v_subject uuid := (p->>'subject_id')::uuid;
  v_absent boolean := coalesce((p->>'absent')::boolean, false);
  v_avg numeric;
  v_id uuid;
begin
  if not public.is_eval_admin(auth.uid()) then
    raise exception 'هذي الصفحة للإدارة بس';
  end if;
  if v_day is null or v_day not in (v_today, v_today - 1) then
    raise exception 'التقييم لليوم ولا أمس بس';
  end if;
  if not exists (select 1 from eval_staff where id = v_subject and active and role <> 'gm') then
    raise exception 'اختار الموظف من القائمة';
  end if;
  if v_absent then
    if nullif(btrim(coalesce(p->>'absence_reason', '')), '') is null then
      raise exception 'اكتب سبب الغياب';
    end if;
  else
    select round(avg(v::numeric), 2) into v_avg
    from jsonb_each_text(coalesce(p->'scores', '{}')) as s(k, v) where v ~ '^[1-5]$';
    if v_avg is null then raise exception 'عبّي البنود'; end if;
  end if;
  insert into visit_evaluations (day, evaluator, subject_id, scores, overall, strengths, improvements, notes, absent, absence_reason)
  values (v_day, auth.uid(), v_subject,
          case when v_absent then '{}'::jsonb else p->'scores' end, v_avg,
          nullif(left(btrim(coalesce(p->>'strengths', '')), 1000), ''),
          nullif(left(btrim(coalesce(p->>'improvements', '')), 1000), ''),
          nullif(left(btrim(coalesce(p->>'notes', '')), 1000), ''),
          v_absent, case when v_absent then left(btrim(p->>'absence_reason'), 300) end)
  on conflict (day, evaluator, subject_id) do update
    set scores = excluded.scores, overall = excluded.overall, strengths = excluded.strengths,
        improvements = excluded.improvements, notes = excluded.notes, absent = excluded.absent,
        absence_reason = excluded.absence_reason, updated_at = now()
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.visit_eval_submit(jsonb) from public, anon;
grant execute on function public.visit_eval_submit(jsonb) to authenticated;

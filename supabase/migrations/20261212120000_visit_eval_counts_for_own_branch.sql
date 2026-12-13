-- تقييم سراج: لو اللي يقيّم مشرف الفرع اللي فيه الموظف (eval_staff بنفس حسابه، مشرف، نفس الفرع) — تقييمه من صفحة
-- «تقييم سراج» ينحسب برضو تقييم المشرف اليومي (by_manager) زي لو قيّم من الرابط. ديسمبر 2026: سراج مشرف القادسية
-- (غازي مريض). في الفروع الثانية يقعد لحاله زي ما كان (ما يدخلش في الدرجة).
create or replace function public.visit_eval_submit(p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_today date := (now() at time zone 'Africa/Tripoli')::date;
  v_day date := (p->>'day')::date;
  v_subject uuid := (p->>'subject_id')::uuid;
  v_absent boolean := coalesce((p->>'absent')::boolean, false);
  v_avg numeric;
  v_id uuid;
  v_mgr uuid;
begin
  if not public.has_role(auth.uid(), 'admin') then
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

  -- مشرف فرع الموظف (بنفس الحساب): ينحسب تقييم المشرف اليومي.
  select m.id into v_mgr from eval_staff m join eval_staff s on s.id = v_subject
  where m.profile_id = auth.uid() and m.active and m.role = 'manager' and m.branch_id = s.branch_id and m.id <> s.id
  limit 1;
  if v_mgr is not null then
    insert into staff_evaluations (period, month, kind, evaluator_id, subject_id, scores, overall, strengths, improvements, notes,
                                   absent, absence_reason, source, entered_by, device_id, whole_month)
    select v.day, date_trunc('month', v.day)::date, 'by_manager', v_mgr, v.subject_id, v.scores, v.overall,
           v.strengths, v.improvements, v.notes, v.absent, v.absence_reason, 'link', auth.uid(), null, false
    from visit_evaluations v where v.id = v_id
    on conflict (period, kind, evaluator_id, subject_id, whole_month) do update
      set scores = excluded.scores, overall = excluded.overall, strengths = excluded.strengths,
          improvements = excluded.improvements, notes = excluded.notes, absent = excluded.absent,
          absence_reason = excluded.absence_reason, source = excluded.source,
          entered_by = excluded.entered_by, updated_at = now();
  end if;
  return v_id;
end $$;
revoke all on function public.visit_eval_submit(jsonb) from public, anon;
grant execute on function public.visit_eval_submit(jsonb) to authenticated;

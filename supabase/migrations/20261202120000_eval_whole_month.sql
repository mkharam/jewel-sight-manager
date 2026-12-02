-- تقييم شهر كامل: لو فات شهر وما قيّموش فيه (نوفمبر 2026 — الرابط كان طايح من 25 نوفمبر)، الإدارة تفتح
-- «تقييم شهر كامل» لشهر معيّن لين تاريخ معيّن. كل واحد يقيّم مرة وحدة على الشهر كامل: المشرف كل موظف،
-- والموظف نفسه ومشرفه. التقييم الشهري يتسجّل بـ whole_month = true و period = أول الشهر، ويغطّي على
-- التقييمات اليومية/الأسبوعية/النص لنفس (اللي قيّم، النوع، اللي اتقيّم) في الشهر هذا في الحسبة.

alter table public.staff_evaluations add column if not exists whole_month boolean not null default false;
-- التقييم الشهري ما يتصادمش مع تقييم يومي في أول الشهر.
create unique index if not exists staff_evaluations_period_whole_key
  on public.staff_evaluations (period, kind, evaluator_id, subject_id, whole_month);

alter table public.eval_config add column if not exists catchup_month date;
alter table public.eval_config add column if not exists catchup_until date;
alter table public.eval_config drop constraint if exists eval_config_catchup_month_check;
alter table public.eval_config add constraint eval_config_catchup_month_check
  check (catchup_month is null or extract(day from catchup_month) = 1);
update public.eval_config set catchup_month = '2026-11-01', catchup_until = '2026-12-10';

/** الشهر المفتوح للتقييم الكامل لو لسه في وقته. */
create or replace function public.eval_catchup()
returns jsonb language sql stable security definer set search_path = public as $$
  select case when c.catchup_month is not null and c.catchup_until >= (now() at time zone 'Africa/Tripoli')::date
    then jsonb_build_object('month', c.catchup_month, 'until', c.catchup_until) end
  from eval_config c limit 1
$$;
revoke all on function public.eval_catchup() from public, anon, authenticated;

create or replace function public.eval_form(p_token text default null)
returns jsonb language sql stable security definer set search_path = public as $$
  select case
    when (p_token is not null and p_token = (select link_token from eval_config)) or public.is_eval_admin(auth.uid())
    then jsonb_build_object(
      'staff', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'role', s.role,
                                'branch_id', s.branch_id, 'branch_name', b.name) order by b.name nulls last, s.role desc, s.name), '[]')
                from eval_staff s left join branches b on b.id = s.branch_id where s.active and s.role <> 'gm'),
      'gm_id', case when public.is_eval_admin(auth.uid()) then (select id from eval_staff where role = 'gm' and active limit 1) end,
      'today', (now() at time zone 'Africa/Tripoli')::date,
      'catchup', public.eval_catchup())
    end
$$;
revoke all on function public.eval_form(text) from public;
grant execute on function public.eval_form(text) to anon, authenticated;

create or replace function public.eval_submit(p_token text, p jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare
  is_rec boolean := public.is_eval_admin(auth.uid());
  v_today date := (now() at time zone 'Africa/Tripoli')::date;
  v_whole boolean := coalesce((p->>'whole_month')::boolean, false);
  v_catch jsonb := public.eval_catchup();
  v_day date := coalesce((p->>'day')::date, (p->>'month')::date, (now() at time zone 'Africa/Tripoli')::date);
  v_month date := date_trunc('month', coalesce((p->>'month')::date, v_day))::date;
  v_half date;
  v_week date;
  v_period date;
  v_evaluator uuid := (p->>'evaluator_id')::uuid;
  e jsonb;
  v_avg numeric;
  v_absent boolean;
  v_device text := nullif(left(btrim(coalesce(p->>'device', '')), 64), '');
  n int := 0;
begin
  if not is_rec and (p_token is null or p_token <> (select link_token from eval_config)) then
    raise exception 'الرابط غير صالح — اطلب رابط جديد';
  end if;
  if not exists (select 1 from eval_staff where id = v_evaluator and active) then
    raise exception 'اختار اسمك من القائمة';
  end if;
  if v_whole then
    -- الشهر الكامل: بس الشهر اللي فتحته الإدارة وفي وقته (ومسؤول التقييم من التطبيق أي شهر خلص).
    if not ((v_catch is not null and v_month = (v_catch->>'month')::date)
            or (is_rec and p_token is null and v_month < date_trunc('month', v_today)::date)) then
      raise exception 'تقييم الشهر الكامل مقفول — اسأل الإدارة';
    end if;
  elsif v_day > v_today or v_day < v_today - (case when is_rec and p_token is null then 365 else 3 end) then
    raise exception 'التاريخ غير صالح — التقييم لليوم ولا آخر 3 أيام بس';
  end if;
  v_half := case when extract(day from v_day) <= 15 then date_trunc('month', v_day)::date
                 else (date_trunc('month', v_day) + interval '15 days')::date end;
  v_week := public.eval_week(v_day);
  for e in select * from jsonb_array_elements(coalesce(p->'entries', '[]')) loop
    if e->>'kind' = 'by_gm' and (v_whole or not is_rec or not exists (select 1 from eval_staff where id = v_evaluator and role = 'gm')) then
      raise exception 'تقييم المدير العام من لوحة التقييم بس';
    end if;
    v_absent := e->>'kind' = 'by_manager' and coalesce((e->>'absent')::boolean, false);
    if v_absent then
      if nullif(btrim(coalesce(e->>'absence_reason', '')), '') is null then
        raise exception 'اكتب سبب الغياب';
      end if;
      v_avg := null;
    else
      select round(avg(v::numeric), 2) into v_avg
      from jsonb_each_text(coalesce(e->'scores', '{}')) as s(k, v) where v ~ '^[1-5]$';
      if v_avg is null then continue; end if;
    end if;
    v_period := case when v_whole then v_month
                     else case e->>'kind' when 'by_manager' then v_day when 'by_gm' then date_trunc('month', v_day)::date
                                          when 'of_manager' then v_week else v_half end end;
    if e->>'kind' = 'of_manager' and not v_whole then
      delete from staff_evaluations where kind = 'of_manager' and evaluator_id = v_evaluator and not whole_month
        and subject_id = (e->>'subject_id')::uuid and period <> v_week and public.eval_week(period) = v_week;
    end if;
    insert into staff_evaluations (period, month, kind, evaluator_id, subject_id, scores, overall, strengths, improvements, notes,
                                   absent, absence_reason, source, entered_by, device_id, whole_month)
    values (v_period, date_trunc('month', v_period)::date, e->>'kind', v_evaluator,
            case when e->>'kind' = 'self' then v_evaluator else (e->>'subject_id')::uuid end,
            case when v_absent then '{}'::jsonb else e->'scores' end, v_avg,
            nullif(e->>'strengths', ''), nullif(e->>'improvements', ''), nullif(e->>'notes', ''),
            v_absent, case when v_absent then left(btrim(e->>'absence_reason'), 300) end,
            case when is_rec and p_token is null then 'recorder' else 'link' end, auth.uid(), v_device, v_whole)
    on conflict (period, kind, evaluator_id, subject_id, whole_month) do update
      set scores = excluded.scores, overall = excluded.overall, strengths = excluded.strengths,
          improvements = excluded.improvements, notes = excluded.notes, absent = excluded.absent,
          absence_reason = excluded.absence_reason, source = excluded.source,
          entered_by = excluded.entered_by, device_id = excluded.device_id, updated_at = now();
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.eval_submit(text, jsonb) from public;
grant execute on function public.eval_submit(text, jsonb) to anon, authenticated;

-- اليومي/الأسبوعي/النص ما يشوفش التقييم الشهري (whole_month) كأنه تقييم يوم 1.
create or replace function public.eval_status(p_token text, p_evaluator uuid, p_day date)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when (p_token is not null and p_token = (select link_token from eval_config)) or public.is_eval_admin(auth.uid()) then
    jsonb_build_object(
      'rated_day', coalesce((select jsonb_agg(subject_id) from staff_evaluations
                             where kind = 'by_manager' and evaluator_id = p_evaluator and period = p_day and not whole_month), '[]'::jsonb),
      'absent_day', coalesce((select jsonb_agg(subject_id) from staff_evaluations
                             where kind = 'by_manager' and evaluator_id = p_evaluator and period = p_day and absent and not whole_month), '[]'::jsonb),
      'half_done', coalesce((select jsonb_agg(jsonb_build_object('kind', kind, 'subject', subject_id)) from staff_evaluations
                             where evaluator_id = p_evaluator and not whole_month and (
                               (kind = 'self' and period = case when extract(day from p_day) <= 15 then date_trunc('month', p_day)::date
                                                                else (date_trunc('month', p_day) + interval '15 days')::date end)
                               or (kind = 'of_manager' and public.eval_week(period) = public.eval_week(p_day)))), '[]'::jsonb))
  end
$$;
revoke all on function public.eval_status(text, uuid, date) from public;
grant execute on function public.eval_status(text, uuid, date) to anon, authenticated;

/** شن سلّم في تقييم الشهر الكامل: [{kind, subject, absent}]. */
create or replace function public.eval_month_status(p_token text, p_evaluator uuid, p_month date)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when (p_token is not null and p_token = (select link_token from eval_config)) or public.is_eval_admin(auth.uid()) then
    coalesce((select jsonb_agg(jsonb_build_object('kind', kind, 'subject', subject_id, 'absent', absent)) from staff_evaluations
              where evaluator_id = p_evaluator and whole_month and period = date_trunc('month', p_month)::date), '[]'::jsonb)
  end
$$;
revoke all on function public.eval_month_status(text, uuid, date) from public;
grant execute on function public.eval_month_status(text, uuid, date) to anon, authenticated;

-- الفهرس القديم (بلا whole_month) يمنع تقييم شهري لنفس الثنائي لو قيّمه يوم 1 — نشيلوه بعد ما الدالة تبدّلت.
drop index if exists public.staff_evaluations_period_key;

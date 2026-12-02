-- العمود اللي في 20261123100000_eval_device ما اتطبّقش على القاعدة، بينما eval_submit (20261125) يكتب فيه —
-- فكل إرسال تقييم كان يفشل بـ «column device_id does not exist». نزيد العمود بس (الدالة الحالية هي الأحدث).
alter table public.staff_evaluations add column if not exists device_id text;

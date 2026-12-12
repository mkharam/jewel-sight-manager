-- «برا الجوايز» لبياع عنده حساب في أمارسوفت (sman): بيعه يقعد للفرع، لكن ما يدخلش في تقسيم جايزة الفرع ولا في
-- جوايز الموظفين/المشرفين — ياخذ نصيب بياع من برا الميزانية لما فرعه يربح (زي المحاسب).
-- ديسمبر 2026: غازي (القادسية، مريض) زي «عبدو» في نوفمبر، وسراج مكانه مشرف مؤقت.
alter table public.award_extras add column if not exists sman text;

insert into public.award_extras (name, branch_code, mode, amount, sman)
select 'غازي (مريض — مكانه سراج)', '02', 'branch_win', null, '01'
where not exists (select 1 from public.award_extras where branch_code = '02' and sman = '01' and active);

-- غازي رجع للخدمة (ديسمبر 2026): يرجع مشرف القادسية في كل مكان، وسراج يطلع منها.
--  * التقييم: غازي المشرف (الموظفين يقيّموه هو، وتقييمه اليومي ليهم)، وصف سراج مشرف القادسية يتوقّف
--    (تقييم سراج في الزيارات يرجع لحاله — ما يتحسبش تقييم مشرف).
--  * «برا الجوايز»: صف غازي يتوقّف — يرجع في فريق الفرع وجوايز المشرفين عادي.
--  * المتصدرين: GAZI مشرف، SIRAG لا (الاجتماع يحافظ عليها وحده من التقييم).
update eval_staff set active = true where id = '9a915e63-a238-468f-a639-1c4987b09a69';
update eval_staff set active = false where id = 'fe494c63-5f82-4fb3-b678-d48b7e4ea973';
update award_extras set active = false where id = '5a5b4124-e744-4b7b-970b-e6a1507c66d8';
update amarsoft_salesmen set is_manager = (sman = '01') where branch_code = '02' and sman in ('00', '01');

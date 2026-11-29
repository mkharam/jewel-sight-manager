-- حسابات أمارسوفت المشتركة (بيعة مشتركة، المحل/SHOP، اسمين مع بعض): ما تدخلش في ترتيب البائعين ولا تقييمهم.
-- مبيعاتها تبقى في مجموع الفرع.
alter table public.amarsoft_salesmen add column if not exists shared boolean not null default false;
update public.amarsoft_salesmen set shared = true
where (branch_code, sman) in (('01','04'),('02','04'),('03','04'),('05','04'),('05','05'),('05','06'),('05','07'))
   or name ~ '(مشترك|^SHOP$|^محل$| و ?[^ ])';

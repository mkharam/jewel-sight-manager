-- «بيع من التلفون»: الباركود ينكتب زي أمارسوفت — البياع يكتب بداية الرقم وتطلعله اقتراحات من القطع
-- الموجودة في مخزون فرعه. الصفحة تجيب القائمة مرة وحدة (حوالي 2000 قطعة للفرع) وتفلتر في التلفون، فالاقتراح
-- يطلع مع كل رقم بلا ما يستنى الشبكة. مخزون أمارسوفت مقفول على المدراء، فهذي دالة: البياع يجيب فرعه بس،
-- والإدارة أي فرع. ما فيهاش تكلفة ولا مورد — الرقم والنوع والعيار والوزن بس.
create or replace function public.phone_sale_stock(p_branch text)
returns table(tag text, type_name text, karat text, grams numeric)
language sql stable security definer set search_path = public as $$
  select s.tag, s.type_name, s.karat, coalesce(nullif(s.grams, 0), s.grams_in)
  from amarsoft_stock s
  where s.branch_code = p_branch and s.in_stock
    and auth.uid() is not null
    and (p_branch = public.my_branch_code() or public.is_admin_or_supervisor(auth.uid()))
  order by s.tag
$$;
revoke execute on function public.phone_sale_stock(text) from public, anon;
grant execute on function public.phone_sale_stock(text) to authenticated;

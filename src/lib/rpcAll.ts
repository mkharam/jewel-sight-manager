// السيرفر (PostgREST) يرجّع 1000 صف بالكثير لكل طلب، بلا ما يقول إن فيه باقي — فأي قائمة أطول (مخزون فرع ~2000 قطعة،
// الزباين) تطيح منها الصفوف الأخيرة. هذي تجيبها صفحات لين تكمل. order لازم عمود ما يتعاودش (tag، phone9) باش الصفحات ما تتخلطش.
import { sb } from "@/lib/amarsoft";

const PAGE = 1000;
export async function rpcAll<T>(fn: string, args: Record<string, unknown>, order: string): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await sb.rpc(fn, args).order(order).range(from, from + PAGE - 1);
    if (error) throw error;
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < PAGE) return out;
  }
}

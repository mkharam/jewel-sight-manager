// عروض الولاء المؤقتة (جدول loyalty_promos): نسبة زيادة على خصم البطاقة لكل اللي عندهم بطاقة، على كل الفواتير،
// بين وقتين. usePromos() تقراها مرة وتحفظها هنا، والدوال promoPctAt / activePromo يقراو منها — باش حسبة الخصم
// في كل مكان (لوحة الولاء، فواتير الفرع، البيع من التلفون) تزيد العرض بلا ما نمرّروه في كل دالة.
import { useQuery } from "@tanstack/react-query";
import { sb } from "@/lib/amarsoft";

export type Promo = { id: number; label: string; extra_pct: number; starts_at: string; ends_at: string };

let PROMOS: Promo[] = [];
/** للاختبارات. */
export const setPromos = (p: Promo[]) => { PROMOS = p; };

const inside = (p: Promo, t: number) => Date.parse(p.starts_at) <= t && t < Date.parse(p.ends_at);

/** الزيادة (٪) على خصم البطاقة في وقت معيّن (وقت الفاتورة)؛ بلاه = توا. */
export function promoPctAt(iso?: string | null): number {
  const t = iso ? Date.parse(iso) : Date.now();
  if (Number.isNaN(t)) return 0;
  return PROMOS.filter((p) => inside(p, t)).reduce((a, p) => a + Number(p.extra_pct), 0);
}

export const activePromos = (): Promo[] => PROMOS.filter((p) => inside(p, Date.now()));

/** «لين الخميس 24/12 آخر اليوم» بتوقيت طرابلس. */
export function untilText(iso: string): string {
  const end = new Date(Date.parse(iso) - 60_000);
  const day = end.toLocaleDateString("ar-LY-u-nu-latn", { timeZone: "Africa/Tripoli", weekday: "long" });
  const dm = end.toLocaleDateString("en-GB", { timeZone: "Africa/Tripoli", day: "2-digit", month: "2-digit" });
  return `لين ${day} ${dm} آخر اليوم`;
}

export function usePromos() {
  const q = useQuery({
    queryKey: ["loyalty-promos"],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await sb.from("loyalty_promos").select("id, label, extra_pct, starts_at, ends_at")
        .gt("ends_at", new Date(Date.now() - 45 * 86400_000).toISOString()).order("starts_at");
      // الجدول مش موجود ولا ما فيش صلاحية: بلا عروض، والخصم يقعد خصم البطاقة بس.
      if (error) return [] as Promo[];
      return (data ?? []) as Promo[];
    },
  });
  if (q.data) PROMOS = q.data;
  return { promos: q.data ?? [], active: q.data ? activePromos() : [], ready: !!q.data };
}

// «الفواتير في وقتها»: قداش من فواتير الفرع تسجّلت في أمارسوفت وقت البيع (مش بعدين من الورق).
// «في وقتها» = تسجّلت في أمارسوفت نفس يوم البيع (من ديسمبر 2026 الطباعة مش شرط — الطابعة توقف مرات في الفروع؛
// قبل ديسمبر كانت لازم تنطبع في 10 دقايق، والفرق يطلع «نفس اليوم بعد ما مشى الزبون»). القاعدة في SQL: public.entry_on_time.
// يدخل في مقارنة الفروع، وصفحة الفرع، وتقييم المشرف — لأن المشرف مسؤول إن فرعه يسجّل في وقته.
// المصدر: amarsoft_entry_lag (المدير العام والمشرف العام: كل الفروع؛ مشرف الفرع: فرعه بس).
import { useQuery } from "@tanstack/react-query";
import { sb, tripoliToday } from "@/lib/amarsoft";

export type EntryLevel = "ok" | "amber" | "red";
export type EntryStat = {
  code: string; invoices: number; onTime: number; late: number; sameDay: number;
  avgLate: number | null; maxLate: number | null; pct: number; level: EntryLevel; short: string; text: string;
};
type Row = { branch_code: string; invoices: number; on_time: number; same_day_late: number; late: number; avg_late_days: number | null; max_late_days: number | null };

/** أقل من هذا العدد من الفواتير ما نحكموش. */
export const ENTRY_MIN = 5;
export const entryLevel = (pct: number): EntryLevel => (pct >= 80 ? "ok" : pct >= 50 ? "amber" : "red");

export function toEntryStat(r: Row): EntryStat | null {
  const invoices = Number(r.invoices), onTime = Number(r.on_time), late = Number(r.late), sameDay = Number(r.same_day_late);
  if (invoices < ENTRY_MIN) return null;
  const pct = Math.round((onTime / invoices) * 100);
  const avgLate = r.avg_late_days == null ? null : Number(r.avg_late_days);
  const maxLate = r.max_late_days == null ? null : Number(r.max_late_days);
  return {
    code: r.branch_code, invoices, onTime, late, sameDay, avgLate, maxLate, pct, level: entryLevel(pct),
    short: `الفواتير في وقتها ${pct}%`,
    text: `من ${invoices} فاتورة، ${onTime} تسجّلت في أمارسوفت نفس يوم البيع`
      + (sameDay ? `، ${sameDay} نفس اليوم بعد ما مشى الزبون (ما انطبعتش)` : "")
      + (late ? `، و${late} في يوم بعده (متوسط ${avgLate} يوم، أكبر تأخير ${maxLate} يوم)` : "") + ".",
  };
}

export async function fetchEntryLag(from: string, to: string): Promise<Map<string, EntryStat>> {
  const { data, error } = await sb.rpc("amarsoft_entry_lag", { p_start: from, p_end: to });
  const out = new Map<string, EntryStat>();
  if (error) return out; // ما عندهش صلاحية ولا خطأ: نخبّوها بس.
  for (const r of (data ?? []) as Row[]) { const s = toEntryStat(r); if (s) out.set(r.branch_code, s); }
  return out;
}

/** بكود الفرع (01، 02…) لفترة. */
export function useEntryLag(from: string, to: string, enabled = true) {
  return useQuery({ queryKey: ["entry-lag-map", from, to], enabled, staleTime: 5 * 60_000, queryFn: () => fetchEntryLag(from, to) });
}

/** بـ branch_id (للتقييم): شهر التقييم من أوله لآخره (ولا لليوم لو الشهر الحالي). */
export function useEntryLagByBranchId(month: string) {
  const ym = month.slice(0, 7);
  const last = new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0)).toISOString().slice(0, 10);
  const today = tripoliToday();
  const to = last < today ? last : today;
  return useQuery({
    queryKey: ["entry-lag-by-branch-id", ym, to],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const [stats, map] = await Promise.all([fetchEntryLag(`${ym}-01`, to), sb.from("amarsoft_branch_map").select("code, branch_id")]);
      const out = new Map<string, EntryStat>();
      for (const m of (map.data ?? []) as { code: string; branch_id: string | null }[]) {
        const s = stats.get(m.code);
        if (s && m.branch_id) out.set(m.branch_id, s);
      }
      return out;
    },
  });
}

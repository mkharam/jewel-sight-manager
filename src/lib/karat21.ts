// عيار 21 موجود في حي الأندلس والجرابة بس: ما يدخلش في وزن المقارنة بين الفروع والموظفين، ويتقارن بروحه بينهم.
import { sb } from "@/lib/amarsoft";

export type K21Row = {
  branch_code: string; sman: string; seller: string; invoice_no: string; invoice_date: string; pieces: number; grams: number;
  amount_lyd: number; gold_lyd: number | null; only21: boolean; items: string | null;
};
/** الفروع اللي عندها عيار 21. */
export const K21_BRANCHES = ["01", "03"];

const N = (v: unknown) => Number(v ?? 0);
const sum = (rs: K21Row[], k: "grams" | "amount_lyd" | "gold_lyd" | "pieces") => rs.reduce((a, r) => a + N(r[k]), 0);

/** مقاييس النقاط بعد ما ينطرح عيار 21: الوزن، وزن الفاتورة، والربح فوق الذهب. */
export function without21(x: { grams: number; grams21: number; invoices: number; amount: number; gold: number }, rows: K21Row[]) {
  const grams = Math.max(0, x.grams - x.grams21);
  const inv = x.invoices - rows.filter((r) => r.only21).length;
  // فاتورة ما عرفناش سعر ذهبها يوم البيع مش داخلة في amount/gold أصلاً.
  const valued = rows.filter((r) => r.gold_lyd != null);
  const gold = x.gold - sum(valued, "gold_lyd"), amount = x.amount - sum(valued, "amount_lyd");
  return { grams, avgInv: inv > 0 ? grams / inv : 0, abovePct: gold > 0 ? (amount / gold - 1) * 100 : null };
}

export type K21Sum = { grams: number; invoices: number; pieces: number; amount: number; perGram: number | null };
export const sum21 = (rs: K21Row[]): K21Sum => {
  const grams = sum(rs, "grams"), amount = sum(rs, "amount_lyd");
  return { grams, invoices: rs.length, pieces: sum(rs, "pieces"), amount, perGram: grams > 0 ? amount / grams : null };
};

/** كل فرع: الفترة المختارة وآخر 12 شهر، وبائعينه من الأكثر وزن. الفرعين يبانوا دايماً حتى لو صفر. */
export function board21(rows: K21Row[], from: string) {
  const codes = [...new Set([...K21_BRANCHES, ...rows.map((r) => r.branch_code)])];
  return codes.map((code) => {
    const rs = rows.filter((r) => r.branch_code === code);
    const sellers = [...new Set(rs.map((r) => r.sman))].map((sman) => {
      const xs = rs.filter((r) => r.sman === sman);
      return { sman, name: xs[0].seller, now: sum21(xs.filter((r) => r.invoice_date >= from)), year: sum21(xs), rows: xs };
    }).sort((a, b) => b.now.grams - a.now.grams || b.year.grams - a.year.grams);
    return { code, now: sum21(rs.filter((r) => r.invoice_date >= from)), year: sum21(rs), sellers };
  }).sort((a, b) => b.now.grams - a.now.grams || b.year.grams - a.year.grams);
}

/** وزن وقيمة عيار 21 لكل فرع، شهر بشهر (karat21_monthly). */
export type K21Month = { branch_code: string; ym: string; grams: number; lyd: number };
export async function fetch21(start: string, end: string): Promise<K21Month[]> {
  const { data, error } = await sb.rpc("karat21_monthly", { p_start: start, p_end: end });
  if (error) throw error;
  return ((data ?? []) as K21Month[]).map((x) => ({ ...x, grams: N(x.grams), lyd: N(x.lyd) }));
}
/** عيار 21 لفرع: الوزن والقيمة بالدينار. */
export function of21(rows: K21Month[], code: string) {
  const rs = rows.filter((r) => r.branch_code === code);
  return { g21: rs.reduce((a, r) => a + r.grams, 0), s21: rs.reduce((a, r) => a + r.lyd, 0) };
}
/** «عيار 18: 300 · عيار 21: 50 جم» — تحت الوزن الكلي. فاضي لو ما فيش عيار 21. */
export function split21(total: number, g21: number): string | null {
  if (!(Math.abs(g21) > 0.005)) return null;
  const t = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: Math.abs(v) >= 100 ? 0 : 1 });
  return `عيار 18: ${t(total - g21)} · عيار 21: ${t(g21)} جم`;
}

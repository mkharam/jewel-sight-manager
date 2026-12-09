// نقاط «المتصدرون»: نفس «الجودة» في الاجتماع (quality) — من 100، متوسط 4 حاجات يتحكم فيهم البائع نفسه:
// سجّل الزبون (الاسم والرقم)، بطاقة الولاء، زباين رجعوله (لو عنده 5 زباين وفوق)، والفاتورة في وقتها.
// لكل حاجة العدد («13 من 24») باش كل واحد يعرف شن اللي منزّله. بلا وزن ولا فلوس (leaderboard_quality في القاعدة).
import { MIN_INV } from "@/lib/awards";
import { quality } from "@/lib/meetingPaper";

export type QualityRow = {
  branch_code: string; sman: string; salesman_name: string | null;
  invoices: number; rec: number; cards: number; customers: number; returners: number; on_time: number; entry_known: number;
};
export type PointKey = "rec" | "cards" | "returners" | "onTime";
export type PointPart = { key: PointKey; label: string; a: number; b: number; unit: string; v: number };
export type Points = { score: number | null; parts: PointPart[]; weakest: PointPart | null };

export const POINT_LABEL: Record<PointKey, string> = {
  rec: "📝 سجّل الزبون (اسم ورقم)", cards: "💳 بطاقة الولاء", returners: "🔁 زباين رجعوله", onTime: "⏱️ الفاتورة في وقتها",
};

/** الأرقام من القاعدة توصل نصوص أحياناً (bigint). */
export function toQualityRow(x: Record<string, unknown>): QualityRow {
  const n = (k: string) => Number(x[k] ?? 0);
  return {
    branch_code: String(x.branch_code), sman: String(x.sman), salesman_name: (x.salesman_name as string | null) ?? null,
    invoices: n("invoices"), rec: n("rec"), cards: n("cards"), customers: n("customers"), returners: n("returners"),
    on_time: n("on_time"), entry_known: n("entry_known"),
  };
}

export function pointsOf(r: QualityRow): Points {
  // «في وقتها» نسبة مقرّبة — نفس اللي يوصل للاجتماع من «أرقام البائعين».
  const onTime = r.entry_known > 0 ? Math.round((r.on_time / r.entry_known) * 100) : null;
  const { score } = quality({ invoices: r.invoices, rec: r.rec, cards: r.cards, customers: r.customers, returners: r.returners, onTime });
  const parts: PointPart[] = [];
  if (r.invoices > 0) {
    parts.push({ key: "rec", label: POINT_LABEL.rec, a: r.rec, b: r.invoices, unit: "فاتورة", v: r.rec / r.invoices });
    parts.push({ key: "cards", label: POINT_LABEL.cards, a: r.cards, b: r.invoices, unit: "فاتورة", v: r.cards / r.invoices });
    if (r.customers >= MIN_INV) parts.push({ key: "returners", label: POINT_LABEL.returners, a: r.returners, b: r.customers, unit: "زبون", v: r.returners / r.customers });
  }
  if (r.entry_known > 0) parts.push({ key: "onTime", label: POINT_LABEL.onTime, a: r.on_time, b: r.entry_known, unit: "فاتورة", v: r.on_time / r.entry_known });
  // اللي منزّله: الأقل بين الحاجات (لو مش كامل) — المتعادلين: الترتيب فوق.
  const low = score == null ? null : parts.reduce<PointPart | null>((m, p) => (!m || p.v < m.v ? p : m), null);
  return { score, parts, weakest: low && low.v < 1 ? low : null };
}

/** الأعلى نقاط فوق؛ اللي ما عندهش نقاط (أقل من 5 فواتير) تحت. المتعادلين: الأكثر فواتير قدام. */
export function rankByPoints<T extends { pts: Points; invoices: number }>(xs: T[]): T[] {
  return [...xs].sort((a, b) => (b.pts.score ?? -1) - (a.pts.score ?? -1) || b.invoices - a.invoices);
}

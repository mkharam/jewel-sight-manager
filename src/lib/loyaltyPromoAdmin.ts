// قواعد شاشة «عروض الولاء» (الإدارة): أيام طرابلس ← وقتين في الجدول (آخر يوم داخل في العرض)، حالة العرض،
// شن يتقبل وشن لا، وتداخل العروض (البرنامج يجمع نسبهم — promoPctAt). بلا واجهة، تنجرّب لوحدها.
import { addDays, daysToRange, tripoliToday } from "@/lib/amarsoft";
import { isYmd } from "@/lib/evaluation";
import type { Promo } from "@/lib/loyaltyPromo";
import { TIERS, type Tier } from "@/lib/loyalty";

/** نفس حد القاعدة: check (extra_pct <= 20). */
export const MAX_EXTRA_PCT = 20;
export const MAX_LABEL = 60;

export type PromoState = "active" | "upcoming" | "past";
/** اللي يتكتب في الفورم: أيام طرابلس YYYY-MM-DD، و«to» آخر يوم في العرض (داخل). */
export type PromoDraft = { label: string; pct: string; from: string; to: string };
export type PromoRange = Pick<Promo, "starts_at" | "ends_at">;
export type PromoRow = PromoRange & Pick<Promo, "label" | "extra_pct">;

export function promoState(p: PromoRange, now = Date.now()): PromoState {
  if (now >= Date.parse(p.ends_at)) return "past";
  return now < Date.parse(p.starts_at) ? "upcoming" : "active";
}

export const firstDay = (p: PromoRange) => tripoliToday(new Date(p.starts_at));
/** آخر يوم داخل في العرض (ends_at نفسه برا العرض). */
export const lastDay = (p: PromoRange) => tripoliToday(new Date(Date.parse(p.ends_at) - 1));
/** العرض وقف وسط النهار (إنهاء مبكر)، مش آخر اليوم. */
export const endedMidDay = (p: PromoRange) => Date.parse(p.ends_at) !== Date.parse(daysToRange(lastDay(p), lastDay(p)).end);

/** «2.5» من لوحة مفاتيح عربية ولا إنجليزية (٢٫٥ / 2,5 / 2%). غلط = NaN. */
export function parsePct(v: string): number {
  const s = v.replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) & 0xf)).replace(/[٫,]/g, ".").replace(/[%٪\s]/g, "");
  return /^\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
}

export const toDraft = (p: PromoRow): PromoDraft =>
  ({ label: p.label, pct: String(Number(p.extra_pct)), from: firstDay(p), to: lastDay(p) });

/** أول غلط في الفورم بالكلام، ولا null. original = العرض اللي يتعدّل. */
export function draftError(d: PromoDraft, original: PromoRange | null, now = Date.now()): string | null {
  const today = tripoliToday(new Date(now));
  const state = original ? promoState(original, now) : null;
  if (state === "past") return "العرض هذا وفى — ما يتعدّلش، لأن الفواتير القديمة تنحسب بيه";
  if (!d.label.trim()) return "اكتب اسم العرض";
  if (d.label.trim().length > MAX_LABEL) return `اسم العرض طويل — ${MAX_LABEL} حرف بالكثير`;
  const pct = parsePct(d.pct);
  if (Number.isNaN(pct) || pct <= 0) return "اكتب نسبة الزيادة رقم أكبر من صفر";
  if (pct > MAX_EXTRA_PCT) return `النسبة ${MAX_EXTRA_PCT}% بالكثير`;
  if (!isYmd(d.from)) return "اختار أول يوم في العرض";
  if (!isYmd(d.to)) return "اختار آخر يوم في العرض";
  if (state === "active" && d.from !== firstDay(original!)) return "العرض بدا خلاص — أول يوم ما يتبدّلش";
  if (state !== "active" && d.from < today) return "أول يوم فات — اختار اليوم ولا يوم جاي";
  if (d.to < d.from) return "آخر يوم لازم يكون بعد أول يوم ولا نفسه";
  if (d.to < today) return "آخر يوم فات — باش توقّف العرض توا استعمل «وقّف العرض توا»";
  return null;
}

/** الفورم (بعد draftError) ← سطر الجدول. اليوم اللي ما تبدّلش يقعد بوقته الأصلي بالضبط. */
export function draftToRow(d: PromoDraft, original: PromoRange | null): PromoRow {
  const { start, end } = daysToRange(d.from, d.to);
  return {
    label: d.label.trim(), extra_pct: parsePct(d.pct),
    starts_at: original && firstDay(original) === d.from ? original.starts_at : start,
    ends_at: original && lastDay(original) === d.to ? original.ends_at : end,
  };
}

/** العروض اللي شغالة مع هذا في نفس الوقت. اللي يوفى وقت ما يبدا الثاني مش تداخل. */
export function overlapping<T extends PromoRange>(p: PromoRange, others: T[]): T[] {
  const s = Date.parse(p.starts_at), e = Date.parse(p.ends_at);
  return others.filter((o) => Date.parse(o.starts_at) < e && s < Date.parse(o.ends_at));
}

/** أكبر زيادة توصلها الفاتورة وقت العرض هذا، مع اللي يتداخلو معاه (مش كل المتداخلين يتلاقو في نفس الوقت). */
export function peakExtra(p: PromoRow, others: PromoRow[]): number {
  const hit = overlapping(p, others);
  const starts = [p, ...hit].map((x) => Math.max(Date.parse(x.starts_at), Date.parse(p.starts_at)));
  return Math.max(...starts.map((t) => [p, ...hit]
    .filter((x) => Date.parse(x.starts_at) <= t && t < Date.parse(x.ends_at))
    .reduce((a, x) => a + Number(x.extra_pct), 0)));
}

export type CardDiscounts = { bronze_discount: number; silver_discount: number; gold_discount: number };
/** خصم كل مستوى مع العرض. مستوى بلا خصم ما ياخذش العرض — زي حسبة لوحة الولاء و«البيع من التلفون». */
export function levelPreview(s: CardDiscounts, extra: number): { tier: Tier; label: string; base: number; total: number }[] {
  return (["bronze", "silver", "gold"] as Tier[]).map((tier) => {
    const base = Number(s[`${tier}_discount`] ?? 0);
    return { tier, label: TIERS[tier].label, base, total: base > 0 ? base + extra : 0 };
  });
}

/** عدد أيام العرض (الأول والأخير داخلين). */
export function dayCount(from: string, to: string): number {
  let n = 1;
  for (let d = from; d < to && n < 1000; d = addDays(d, 1)) n++;
  return n;
}

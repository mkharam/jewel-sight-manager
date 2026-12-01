// أدوات صفحات أمارسوفت: المال بالدرهم (1 د.ل = 1000 درهم) والتوقيت بتوقيت طرابلس (UTC+2 بدون توقيت صيفي).
import { supabase } from "@/integrations/supabase/client";

// جداول أمارسوفت قد لا تظهر في الأنواع المولّدة؛ نستخدم عميلاً غير مُنمّط لها فقط.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const sb = supabase as any;

export const TZ = "Africa/Tripoli";
const OFFSET = "+02:00";

export function formatLD(dirhams: number | null | undefined) {
  const v = Math.round(Number(dirhams ?? 0) / 1000);
  return `${v.toLocaleString("en-US")} د.ل`;
}

/** تاريخ اليوم بتوقيت طرابلس بصيغة YYYY-MM-DD */
export function tripoliToday(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(now);
}

export function addDays(ymd: string, n: number) {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  // تاريخ فاضي/غلط (قبل ما توصل البيانات): نرجّعه زي ما هو بدل ما toISOString يطيّح الصفحة.
  return Number.isFinite(d.getTime()) ? d.toISOString().slice(0, 10) : ymd;
}

/** «m:2026-10» = شهر بعينه (أكتوبر 2026) — باش كل صفحة تقدر تشوف أي شهر وتقارنه باللي قبله. */
export type MonthPeriod = `m:${string}`;
/** «y:2025» = سنة كاملة بعينها (السنة الحالية: لين اليوم). */
export type YearPeriod = `y:${string}`;
export type Period = "today" | "yesterday" | "week" | "month" | "year" | MonthPeriod | YearPeriod;
export const isMonthPeriod = (p: string): p is MonthPeriod => p.startsWith("m:");
export const isYearPeriod = (p: string): p is YearPeriod => p.startsWith("y:");
/** أول شهر فيه فواتير من أمارسوفت. */
export const DATA_START_MONTH = "2025-01";
const lastOfMonth = (ym: string) => `${ym}-${String(new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0)).getUTCDate()).padStart(2, "0")}`;
/** الشهر اللي قبل الشهر هذا (YYYY-MM). */
export const prevMonth = (ym: string) => {
  const d = new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7) - 2, 1));
  return Number.isFinite(d.getTime()) ? d.toISOString().slice(0, 7) : ym;
};
const AR_MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
export const monthName = (ym: string) => `${AR_MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;
/** آخر n شهور (الحالي أول) كـ YYYY-MM. */
export function recentMonths(n = 12, now = new Date()) {
  const cur = tripoliToday(now).slice(0, 7);
  return Array.from({ length: n }, (_, i) => new Date(Date.UTC(+cur.slice(0, 4), +cur.slice(5, 7) - 1 - i, 1)).toISOString().slice(0, 7));
}
/** الفترة اللي قبلها للمقارنة: للشهر = الشهر اللي قبله كامل؛ لغيره = نفس عدد الأيام قبلها. */
export function previousDays(p: Period, now = new Date()): { from: string; to: string } {
  if (isMonthPeriod(p)) { const m = prevMonth(p.slice(2)); return { from: `${m}-01`, to: lastOfMonth(m) }; }
  if (isYearPeriod(p)) {
    // نفس الأيام من السنة اللي قبلها (السنة الحالية لين اليوم ↔ نفس الفترة السنة اللي فاتت).
    const { to } = periodDays(p, now); const y = Number(p.slice(2)) - 1;
    return { from: `${y}-01-01`, to: `${y}${to.slice(4)}` };
  }
  const { from, to } = periodDays(p, now);
  const len = Math.round((new Date(to).getTime() - new Date(from).getTime()) / 86_400_000) + 1;
  return { from: addDays(from, -len), to: addDays(from, -1) };
}
export function periodLabel(p: Period) {
  if (isMonthPeriod(p)) return monthName(p.slice(2));
  if (isYearPeriod(p)) return `سنة ${p.slice(2)}`;
  return { today: "اليوم", yesterday: "أمس", week: "الأسبوع", month: "الشهر", year: "السنة" }[p];
}

/** نطاق تاريخي [from, to] بالأيام (شامل) — الأسبوع يبدأ السبت */
export function periodDays(p: Period, now = new Date()): { from: string; to: string } {
  const today = tripoliToday(now);
  if (isMonthPeriod(p)) { const ym = p.slice(2); const last = lastOfMonth(ym); return { from: `${ym}-01`, to: last < today ? last : today }; }
  if (isYearPeriod(p)) { const y = p.slice(2); const last = `${y}-12-31`; return { from: `${y}-01-01`, to: last < today ? last : today }; }
  if (p === "today") return { from: today, to: today };
  if (p === "yesterday") { const y = addDays(today, -1); return { from: y, to: y }; }
  if (p === "week") {
    const dow = new Date(`${today}T12:00:00Z`).getUTCDay(); // 0=أحد .. 6=سبت
    const back = (dow + 1) % 7;
    return { from: addDays(today, -back), to: today };
  }
  if (p === "year") return { from: today.slice(0, 5) + "01-01", to: today };
  return { from: today.slice(0, 8) + "01", to: today };
}

export function formatGrams(v: number | null | undefined) {
  return `${Number(v ?? 0).toLocaleString("en-US", { maximumFractionDigits: 2 })} جم`;
}

/** تحويل نطاق أيام إلى حدود timestamptz: [start, end) */
export function daysToRange(from: string, to: string) {
  return { start: `${from}T00:00:00${OFFSET}`, end: `${addDays(to, 1)}T00:00:00${OFFSET}` };
}

export function formatTripoli(iso: string | null | undefined) {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("ar-LY", {
    timeZone: TZ, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
  }).format(new Date(iso));
}

/** الحسابات المشتركة في أمارسوفت («بيعة مشتركة»، «المحل»، اسمين مع بعض): ما تدخلش في ترتيب البائعين —
 *  الترتيب للبيعات اللي باسم موظف واحد بس. مبيعاتها تبقى محسوبة في مجموع الفرع. المفتاح «فرع|رقم البائع». */
let sharedP: Promise<Set<string>> | null = null;
export function sharedSalesmen(): Promise<Set<string>> {
  sharedP ??= (async () => {
    const { data, error } = await sb.from("amarsoft_salesmen").select("branch_code, sman").eq("shared", true);
    if (error) { sharedP = null; return new Set<string>(); }
    return new Set((data ?? []).map((r: { branch_code: string; sman: string }) => `${r.branch_code}|${r.sman}`));
  })();
  return sharedP;
}
/** بائع واحد حقيقي؟ (مش حساب مشترك، ومش فاتورة بلا بائع.) */
export const isSoloSeller = (shared: Set<string>, r: { branch_code: string; sman: string | null }) =>
  !!r.sman && !shared.has(`${r.branch_code}|${r.sman}`);

/** أسماء الفروع بالرقم (للقوائم الصغيرة) — «النوفلين (05)». */
export const BRANCH_NAMES: Record<string, string> = { "01": "حي الأندلس", "02": "القادسية", "03": "الجرابة", "04": "بن عاشور", "05": "النوفلين" };
export const branchLabel = (code: string | null | undefined) => (code ? `${BRANCH_NAMES[code] ?? "فرع"} (${code})` : "—");

// تقييم البائعين والفروع (للمدير العام فقط) — مصمّم ليكون واضحاً لأي أحد يقراه:
// أقسام منفصلة، كل قسم جدول يقارن الكل جنب بعض، وتحت كل جدول شرح بسيط لكل عمود.
// النقاط: كل مقياس يُقيَّم بترتيب البائع بين زملائه (الأحسن 100، الأضعف 0، الوسط 50)،
// ثم مجموع موزون حسب أهمية كل مقياس. هكي النقاط عادلة ولا تتأثر بحجم الأرقام.
import { split21, without21, type K21Row } from "@/lib/karat21";
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Loader2, ClipboardList, SlidersHorizontal, Info } from "lucide-react";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { sb, periodDays, daysToRange, addDays, previousDays, type Period, sharedSalesmen, isSoloSeller } from "@/lib/amarsoft";
import MarketRatesCard from "@/components/MarketRatesCard";
import SalesHours from "@/components/staff/SalesHours";
import MonthPicker from "@/components/MonthPicker";
import { usePeriodParam } from "@/hooks/usePeriodParam";
import { useTeamBlocks } from "@/components/team/teamBlocks";

type Raw = {
  branch_code: string; branch_name: string; sman: string; salesman_name: string;
  invoices: number; returns: number; return_grams: number; lines: number; pieces: number; grams: number; pure_grams: number;
  light_inv: number; mid_inv: number; heavy_inv: number; max_inv_grams: number;
  amount: number; making: number; discount: number; grams_21: number; untagged_lines: number; low_price_lines: number; active_days: number;
};
type Extra = {
  branch_code: string; sman: string; price_index: number | null; typed_grams: number;
  phone_invoices: number; new_customers: number; repeat_customers: number;
  avg_age_days: number | null; old_pieces: number; aged_lines: number;
};

type Gold = { branch_code: string; sman: string; valued_grams: number; amount_lyd: number; gold_lyd: number; old_grams: number; old_amount_lyd: number; old_gold_lyd: number };
/** تسجيل الزبون في فواتير البيع: اسم حقيقي، ورقم موبايل صحيح (amarsoft_customer_capture). */
type Capture = { branch_code: string; sman: string; invoices: number; with_name: number; with_phone: number; with_both: number };
/** استعمال بطاقة الولاء (loyalty_staff_report): فواتير لزبائن عندهم البطاقة. */
type Loyal = { branch_code: string; sman: string; sales: number; with_phone: number; member_sales: number };
/** تفاصيل زيادة لكل بائع (amarsoft_staff_detail): سعر الجرام الحقيقي لكل عيار، الآجل، الممسوح والمعدّل، والتسجيل في وقته. */
type Detail = {
  branch_code: string; sman: string; g18: number; lyd18: number; g21: number; lyd21: number;
  credit_inv: number; credit_lyd: number; cash_lyd: number; bank_lyd: number; card_lyd: number;
  deleted_inv: number; deleted_printed: number; edited_inv: number;
  on_time: number; same_day_late: number; late_entry: number; entry_known: number; biggest_lyd: number;
};

/** كل المقاييس لشخص أو فرع — محسوبة من المجاميع بنفس الطريقة للجميع. */
export type M = {
  /** بلا عيار 21 (فرعين بس عندهم منه): هذي اللي تدخل في النقاط والمقارنة. */
  grams21: number; fair: { grams: number; avgInv: number; abovePct: number | null };
  grams: number; invoices: number; pieces: number; avgInv: number; light: number; mid: number; heavy: number; lightPct: number; heavyPct: number;
  pricePerGram: number; priceIndex: number | null; discountPct: number; lowPricePct: number; lowLines: number;
  phonePct: number; newCust: number; repeatCust: number; oldPieces: number; avgAge: number | null;
  /** % فواتير فيها اسم الزبون، وفيها الاسم والرقم مع بعض (null لو ملف التحديث ما تشغّلش). */
  namePct: number | null; custPct: number | null;
  /** % فواتير لزبائن عندهم بطاقة الولاء (null لو ملف التحديث ما تشغّلش). */
  cardPct: number | null; cardSales: number;
  untaggedPct: number; returns: number; returnPct: number; days: number;
  /** فوق سعر الذهب يوم البيع: د.ل لكل جرام، ونسبة مئوية — وللقطع القديمة (أكثر من 6 شهور) نسبة لحالها. */
  abovePerGram: number | null; abovePct: number | null; oldAbovePct: number | null;
  /** الربح فوق قيمة الذهب الخام بالدينار (للجرامات اللي عرفنا سعر ذهبها يوم البيع)، وقداش منها انحسب %. */
  profitLyd: number | null; valuedPct: number | null;
  /** بكم يبيع الجرام فعلاً (د.ل) لكل عيار، ومتوسط فرعه لنفس العيار. */
  g18: number; g21: number; p18: number | null; p21: number | null; b18: number | null; b21: number | null;
  creditInv: number; creditLyd: number; cashLyd: number; bankLyd: number;
  deleted: number; deletedPrinted: number; edited: number;
  /** % فواتيره اللي تسجّلت في أمارسوفت وقت البيع وانطبعت للزبون، وكم وحدة تسجّلت بعدين. */
  entryPct: number | null; entryLater: number;
  biggest: number;
  /** % من وزن فرعه. */
  share: number | null;
};

const n = (v: unknown) => Number(v ?? 0);
const pct = (a: number, b: number) => (b > 0 ? (a / b) * 100 : 0);

function measure(rs: Raw[], xs: Extra[], gs: Gold[] = [], cs: Capture[] = [], ls: Loyal[] | null = null, ds: Detail[] = [], k21: K21Row[] = []): M {
  const t = (k: keyof Raw) => rs.reduce((a, r) => a + n(r[k]), 0);
  const tx = (k: keyof Extra) => xs.reduce((a, r) => a + n(r[k]), 0);
  const g = t("grams"), inv = t("invoices"), lines = t("lines");
  const tg = tx("typed_grams"), al = tx("aged_lines");
  return {
    grams21: t("grams_21"),
    fair: without21({
      grams: g, grams21: t("grams_21"), invoices: inv,
      amount: gs.reduce((a, x) => a + n(x.amount_lyd), 0), gold: gs.reduce((a, x) => a + n(x.gold_lyd), 0),
    }, k21),
    grams: g, invoices: inv, pieces: t("pieces"), avgInv: inv ? g / inv : 0,
    light: t("light_inv"), mid: t("mid_inv"), heavy: t("heavy_inv"),
    lightPct: pct(t("light_inv"), inv), heavyPct: pct(t("heavy_inv"), inv),
    pricePerGram: g ? t("amount") / 1000 / g : 0,
    priceIndex: tg ? xs.reduce((a, x) => a + n(x.price_index) * n(x.typed_grams), 0) / tg : null,
    discountPct: pct(t("discount"), t("amount") + t("discount")),
    lowLines: t("low_price_lines"), lowPricePct: pct(t("low_price_lines"), lines),
    newCust: tx("new_customers"), repeatCust: tx("repeat_customers"),
    ...(() => {
      const ci = cs.reduce((a, c) => a + n(c.invoices), 0);
      if (!ci) return { phonePct: pct(tx("phone_invoices"), inv), namePct: null, custPct: null };
      const c = (k: keyof Capture) => cs.reduce((a, x) => a + n(x[k]), 0);
      return { phonePct: pct(c("with_phone"), ci), namePct: pct(c("with_name"), ci), custPct: pct(c("with_both"), ci) };
    })(),
    oldPieces: tx("old_pieces"), avgAge: al ? xs.reduce((a, x) => a + n(x.avg_age_days) * n(x.aged_lines), 0) / al : null,
    untaggedPct: pct(t("untagged_lines"), lines), returns: t("returns"), returnPct: pct(t("returns"), inv + t("returns")),
    days: t("active_days"),
    ...(() => {
      const ts = (ls ?? []).reduce((a, x) => a + n(x.sales), 0);
      const ms = (ls ?? []).reduce((a, x) => a + n(x.member_sales), 0);
      return { cardSales: ms, cardPct: ls === null || !ts ? null : pct(ms, ts) };
    })(),
    ...(() => {
      const vg = gs.reduce((a, x) => a + n(x.valued_grams), 0);
      const amt = gs.reduce((a, x) => a + n(x.amount_lyd), 0);
      const gold = gs.reduce((a, x) => a + n(x.gold_lyd), 0);
      const oa = gs.reduce((a, x) => a + n(x.old_amount_lyd), 0);
      const og = gs.reduce((a, x) => a + n(x.old_gold_lyd), 0);
      return {
        abovePerGram: vg > 0 && gold > 0 ? (amt - gold) / vg : null,
        profitLyd: gold > 0 ? amt - gold : null,
        valuedPct: vg > 0 ? pct(vg, rs.reduce((a, r) => a + n(r.grams), 0)) : null,
        abovePct: gold > 0 ? (amt / gold - 1) * 100 : null,
        oldAbovePct: og > 0 ? (oa / og - 1) * 100 : null,
      };
    })(),
    ...(() => {
      const d = (k: keyof Detail) => ds.reduce((a, x) => a + n(x[k]), 0);
      const g18 = d("g18"), g21 = d("g21"), known = d("entry_known");
      return {
        g18, g21, p18: g18 >= 1 ? d("lyd18") / g18 : null, p21: g21 >= 1 ? d("lyd21") / g21 : null, b18: null, b21: null,
        creditInv: d("credit_inv"), creditLyd: d("credit_lyd"), cashLyd: d("cash_lyd"), bankLyd: d("bank_lyd") + d("card_lyd"),
        deleted: d("deleted_inv"), deletedPrinted: d("deleted_printed"), edited: d("edited_inv"),
        entryPct: known ? pct(d("on_time"), known) : null, entryLater: d("same_day_late") + d("late_entry"),
        biggest: ds.reduce((a, x) => Math.max(a, n(x.biggest_lyd)), 0), share: null,
      };
    })(),
  };
}

// ===== النقاط =====
export type ScoreKey = "grams" | "invoices" | "abovePct" | "priceIndex" | "avgInv" | "discountPct" | "lowPricePct" | "custPct" | "cardPct" | "returnPct" | "untaggedPct" | "entryPct";
const SCORE_PARTS: { key: ScoreKey; label: string; lowerBetter?: boolean; def: number }[] = [
  { key: "grams", label: "الوزن المباع", def: 30 },
  { key: "invoices", label: "عدد الفواتير", def: 10 },
  { key: "abovePct", label: "الربح فوق سعر الذهب", def: 10 },
  { key: "priceIndex", label: "سعر البيع", def: 15 },
  { key: "avgInv", label: "وزن الفاتورة", def: 10 },
  { key: "lowPricePct", label: "قلة البيع تحت السعر", lowerBetter: true, def: 10 },
  { key: "discountPct", label: "قلة الخصم", lowerBetter: true, def: 10 },
  { key: "custPct", label: "تسجيل اسم ورقم الزبون", def: 5 },
  { key: "cardPct", label: "استعمال بطاقة الولاء", def: 5 },
  { key: "returnPct", label: "قلة المرتجعات", lowerBetter: true, def: 5 },
  { key: "untaggedPct", label: "قلة البيع بلا باركود", lowerBetter: true, def: 5 },
  // مقفول افتراضياً: في فروع اللي يسجّل هو راجل المنظومة مش البائع. حطّله وزن لو تبيه يدخل.
  { key: "entryPct", label: "التسجيل في وقته", def: 0 },
];
const WEIGHTS_KEY = "staffEval.weights.v2";
const defaults = () => Object.fromEntries(SCORE_PARTS.map((p) => [p.key, p.def])) as Record<ScoreKey, number>;
export const loadWeights = (): Record<ScoreKey, number> => {
  try {
    const saved = JSON.parse(localStorage.getItem(WEIGHTS_KEY) ?? "{}");
    // «رقم الزبون» صار «اسم ورقم الزبون» — نفس الوزن اللي حطيته.
    if (saved.phonePct !== undefined && saved.custPct === undefined) saved.custPct = saved.phonePct;
    delete saved.phonePct;
    return { ...defaults(), ...saved };
  } catch { return defaults(); }
};

/** نقاط كل واحد من 100: ترتيبه بين زملائه في كل مقياس (الأحسن 100، الأضعف 0)، مجموع موزون. */
function scoreAll(list: M[], w: Record<ScoreKey, number>): number[] {
  const out = list.map(() => 0);
  if (list.length <= 1) return list.map(() => 50);
  let wsum = 0;
  for (const p of SCORE_PARTS) {
    const wt = w[p.key] ?? 0;
    if (!wt) continue;
    wsum += wt;
    // «اسم ورقم الزبون» قبل ما يتشغّل ملف التحديث: نحسبو بالرقم بس زي قبل.
    // الوزن ووزن الفاتورة والربح بلا عيار 21 — فرعين بس عندهم منه.
    const vals = list.map((m) => (p.key === "custPct" ? m.custPct ?? m.phonePct
      : p.key === "grams" || p.key === "avgInv" || p.key === "abovePct" ? m.fair[p.key] : m[p.key]));
    list.forEach((m, i) => {
      const v = vals[i];
      if (v === null || v === undefined) { out[i] += 50 * wt; return; }
      const valid = vals.filter((x): x is number => x !== null && x !== undefined);
      // كم واحد هو أحسن منهم (والتعادل نص)
      let better = 0;
      for (const o of valid) {
        if (o === v) better += 0.5;
        else if (p.lowerBetter ? v < o : v > o) better += 1;
      }
      better -= 0.5; // نفسه
      out[i] += (valid.length > 1 ? (better / (valid.length - 1)) * 100 : 50) * wt;
    });
  }
  return out.map((x) => (wsum ? Math.round(x / wsum) : 50));
}

export const f = (v: number | null | undefined, d = 0) => (v === null || v === undefined ? "—" : v.toLocaleString("en-US", { maximumFractionDigits: d }));

// ===== أعمدة الجداول وشرحها =====
// الجدول لازم يساع عرض التلفون: القيمة في الخلية قصيرة (بلا وحدة)، الوحدة تحت اسم العمود (unit)،
// والعدد الصغير «(3)» سطر ثاني تحت النسبة (sub).
type Col = {
  key: string; label: string; explain: string; get: (m: M) => number | null; fmt: (m: M) => string;
  unit?: string; sub?: (m: M) => string | null; lowerBetter?: boolean; neutral?: boolean;
  /** اللون مقارنة بهذا (مثلاً متوسط فرعه لنفس العيار) بدل متوسط الجدول. tol نسبة، absTol فرق مطلق. */
  vs?: (m: M) => number | null; tol?: number; absTol?: number;
};
const SECTIONS: { key: string; label: string; intro: string; cols: Col[] }[] = [
  {
    key: "sales", label: "المبيعات", intro: "قدّاش باع كل واحد، وهل يبيع قطع ثقيلة ولا خفيفة.",
    cols: [
      { key: "grams", label: "الوزن", unit: "جم", explain: "جرامات عيار 18 اللي باعها — هذا اللي نقارنوا بيه، لأن عيار 21 في الأندلس والجرابة بس. لو باع عيار 21 يبان تحته بروحه (+).", get: (m) => m.fair.grams, fmt: (m) => f(m.fair.grams, m.fair.grams >= 100 ? 0 : 1), sub: (m) => (m.grams21 ? `+${f(m.grams21)} ع21` : null) },
      { key: "invoices", label: "الفواتير", explain: "عدد الفواتير — يعني كم زبون خدم.", get: (m) => m.invoices, fmt: (m) => f(m.invoices) },
      { key: "avgInv", label: "وزن الفاتورة", unit: "جم", explain: "معدل الجرامات في الفاتورة الوحدة. الأعلى يعني يقنع الزبون بقطع أثقل.", get: (m) => m.avgInv, fmt: (m) => f(m.avgInv, 1) },
      { key: "heavyPct", label: "فواتير ثقيلة", explain: "نسبة الفواتير اللي وزنها 20 جرام أو أكثر.", get: (m) => m.heavyPct, fmt: (m) => `${f(m.heavyPct)}%`, sub: (m) => `(${m.heavy})` },
      { key: "lightPct", label: "فواتير خفيفة", explain: "نسبة الفواتير اللي وزنها أقل من 5 جرام (حلق، خواتم صغار…). مش عيب، لكن الكثير منها يعني ربح أقل.", get: (m) => m.lightPct, fmt: (m) => `${f(m.lightPct)}%`, sub: (m) => `(${m.light})`, lowerBetter: true },
    ],
  },
  {
    key: "price", label: "الأسعار", intro: "بكم يبيع الجرام فعلاً — مقارنة بمتوسط فرعه لنفس العيار. الأخضر أغلى من فرعه، والأحمر أرخص.",
    cols: [
      { key: "p18", label: "الجرام 18", unit: "د.ل", explain: "قيمة كل اللي باعه من عيار 18 ÷ وزنه — يعني بكم باع الجرام فعلاً (بالمصنعية). تحته متوسط فرعه لنفس العيار. أخضر = أغلى من فرعه، أحمر = أرخص.", get: (m) => m.p18, fmt: (m) => f(m.p18), sub: (m) => (m.b18 ? `فرعه ${f(m.b18)}` : null), vs: (m) => m.b18, tol: 0.02 },
      { key: "p21", label: "الجرام 21", unit: "د.ل", explain: "نفس الشي لعيار 21.", get: (m) => m.p21, fmt: (m) => f(m.p21), sub: (m) => (m.b21 ? `فرعه ${f(m.b21)}` : null), vs: (m) => m.b21, tol: 0.02 },
      { key: "priceIndex", label: "مقارنة بفرعه", explain: "يقارن سعره بسعر نفس نوع القطعة في فرعه (خاتم بخاتم، طقم بطقم) — أعدل من سعر الجرام لأن الأنواع تختلف. +5% = أغلى من فرعه بـ5%، −5% = أرخص.", get: (m) => (m.priceIndex === null ? null : m.priceIndex - 100), fmt: (m) => (m.priceIndex === null ? "—" : `${m.priceIndex >= 100 ? "+" : ""}${f(m.priceIndex - 100)}%`), vs: () => 0, absTol: 3 },
      { key: "abovePerGram", label: "فوق الذهب للجرام", unit: "د.ل", explain: "كم دينار ربح على كل جرام فوق قيمة الذهب الخام يوم البيع (الأونصة العالمية × دولار السوق). هذا الربح الحقيقي: المصنعية + هامش المحل.", get: (m) => m.abovePerGram, fmt: (m) => f(m.abovePerGram) },
      { key: "lowPricePct", label: "تحت السعر", explain: "نسبة القطع اللي باعها بسعر جرام أقل من المعتاد في فرعه لنفس العيار (أقل من 95%). الأقل أحسن.", get: (m) => m.lowPricePct, fmt: (m) => `${f(m.lowPricePct)}%`, sub: (m) => `(${m.lowLines})`, lowerBetter: true },
      { key: "discountPct", label: "الخصم", explain: "نسبة الخصم المكتوب في الفواتير من قيمة البيع. الأقل أحسن.", get: (m) => m.discountPct, fmt: (m) => `${f(m.discountPct, 1)}%`, lowerBetter: true },
    ],
  },
  {
    key: "customers", label: "الزبائن", intro: "يسجّل اسم ورقم الزبون؟ وكم زبون جديد، وكم زبون رجع يشري.",
    cols: [
      { key: "custPct", label: "اسم ورقم الزبون", explain: "نسبة الفواتير اللي فيها اسم الزبون الحقيقي ورقم تلفونه مع بعض. هذا اللي يدخل في النقاط — باش نتواصلوا مع الزبون ونعرفوا مين يرجع.", get: (m) => m.custPct ?? m.phonePct, fmt: (m) => `${f(m.custPct ?? m.phonePct)}%` },
      { key: "cardPct", label: "بطاقة الولاء", explain: "نسبة فواتيره اللي كانت لزبون عنده بطاقة الولاء (رقم الزبون في الفاتورة = رقم بطاقة). يعني يطلب البطاقة من الزبون ولا يطلّعله وحدة.", get: (m) => m.cardPct, fmt: (m) => (m.cardPct === null ? "—" : `${f(m.cardPct)}%`), sub: (m) => `(${m.cardSales})` },
      { key: "namePct", label: "اسم الزبون", explain: "نسبة الفواتير اللي فيها اسم الزبون (مش «ذهب مسبوك» ولا حرف واحد).", get: (m) => m.namePct, fmt: (m) => (m.namePct === null ? "—" : `${f(m.namePct)}%`) },
      { key: "phonePct", label: "رقم الزبون", explain: "نسبة الفواتير اللي فيها رقم موبايل صحيح للزبون.", get: (m) => m.phonePct, fmt: (m) => `${f(m.phonePct)}%` },
      { key: "newCust", label: "زبائن جدد", explain: "زبائن أول مرة يشروا من المحل (حسب رقم التلفون).", get: (m) => m.newCust, fmt: (m) => f(m.newCust) },
      { key: "repeatCust", label: "زبائن رجعوا", explain: "زبائن شروا قبل ورجعوا يشروا.", get: (m) => m.repeatCust, fmt: (m) => f(m.repeatCust) },
    ],
  },
  {
    key: "discipline", label: "الانضباط", intro: "يسجّل الفاتورة وقت البيع؟ يبيع بالباركود؟ والمرتجعات والآجل.",
    cols: [
      { key: "entryPct", label: "في وقتها", explain: "نسبة فواتيره اللي تسجّلت في أمارسوفت يوم البيع (من ديسمبر 2026 الطباعة مش شرط؛ قبلها كانت لازم تنطبع في دقايق). اللي تسجّلت في يوم بعده = من الورق. تحته كم وحدة تسجّلت بعدين.", get: (m) => m.entryPct, fmt: (m) => (m.entryPct === null ? "—" : `${f(m.entryPct)}%`), sub: (m) => (m.entryLater ? `(${m.entryLater} بعدين)` : null) },
      { key: "untaggedPct", label: "بلا باركود", explain: "نسبة البيع بالكود العام (18K GEN) بدل باركود القطعة. الأقل أحسن، لأن البيع بلا باركود يخرب الجرد.", get: (m) => m.untaggedPct, fmt: (m) => `${f(m.untaggedPct)}%`, lowerBetter: true },
      { key: "returnPct", label: "المرتجعات", explain: "نسبة الفواتير اللي رجعت. الأقل أحسن.", get: (m) => m.returnPct, fmt: (m) => `${f(m.returnPct)}%`, sub: (m) => `(${m.returns})`, lowerBetter: true },
      { key: "creditInv", label: "آجل", explain: "فواتير بالآجل (الزبون ما دفعش كامل). تحتها القيمة بالدينار. للمعلومة — تتابعها في «الديون».", get: (m) => m.creditInv, fmt: (m) => f(m.creditInv), sub: (m) => (m.creditLyd ? f(m.creditLyd) : null), neutral: true },
    ],
  },
  {
    key: "goods", label: "البضاعة", intro: "تصريف البضاعة القديمة: يبيعها ولا لا، وبكم.",
    cols: [
      { key: "oldPieces", label: "قطع قديمة باعها", explain: "قطع قعدت في المخزون أكثر من 6 شهور وهو باعها — شطارة في تصريف البضاعة.", get: (m) => m.oldPieces, fmt: (m) => f(m.oldPieces) },
      { key: "oldAbovePct", label: "القديمة فوق الذهب", explain: "القطع اللي قعدت أكثر من 6 شهور: باعها بكم فوق قيمة الذهب يوم البيع. لو أقل بكثير من العادي يعني باعها بسعرها القديم وما حسبش غلاء الذهب.", get: (m) => m.oldAbovePct, fmt: (m) => (m.oldAbovePct === null ? "—" : `${f(m.oldAbovePct)}%`) },
      { key: "abovePct", label: "كل القطع فوق الذهب", explain: "للمقارنة: كل اللي باعه، بكم فوق قيمة الذهب.", get: (m) => m.abovePct, fmt: (m) => (m.abovePct === null ? "—" : `${f(m.abovePct)}%`) },
    ],
  },
];

const PERIODS: { key: Period; label: string }[] = [
  { key: "week", label: "الأسبوع" }, { key: "month", label: "الشهر" }, { key: "year", label: "السنة" },
];

/** تقييم زملائه (لوحة التقييم) لو البائع مربوط بموظف في التطبيق. */
type Ev = { final: number | null; absences: number };
export type Who = { id: string; name: string; sub: string; m: M; prev?: M; score: number; prevScore?: number; ev?: Ev | null };

const GOOD = "text-green-700 bg-green-50 dark:text-green-400 dark:bg-green-950/40";
const BAD = "text-red-700 bg-red-50 dark:text-red-400 dark:bg-red-950/40";
/** لون الخلية مقارنة بمتوسط الجدول (ولا بمرجع ثاني زي متوسط فرعه): أخضر أحسن بـ10%+، أحمر أسوأ بـ10%+. */
function tone(v: number | null, base: number | null, lowerBetter?: boolean, neutral?: boolean, tol = 0.1, absTol?: number) {
  if (neutral || v === null || base === null) return "";
  let d: number;
  if (absTol !== undefined) { d = v - base; if (Math.abs(d) < absTol) return ""; }
  else { if (!base) return ""; d = (v - base) / Math.abs(base); if (Math.abs(d) < tol) return ""; }
  return (lowerBetter ? d < 0 : d > 0) ? GOOD : BAD;
}

function Explain({ items }: { items: { label: string; text: string }[] }) {
  return (
    <Card className="p-3 bg-muted/30">
      <p className="mb-2 flex items-center gap-1.5 text-sm font-bold"><Info className="size-4 text-primary" /> شن معنى كل عمود</p>
      <dl className="grid gap-2 sm:grid-cols-2 text-sm">
        {items.map((i) => (
          <div key={i.label}>
            <dt className="font-semibold">{i.label}</dt>
            <dd className="text-muted-foreground leading-relaxed">{i.text}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-xs text-muted-foreground">🟩 أخضر = أحسن من المتوسط بـ10% أو أكثر (سعر الجرام: أغلى من فرعه). 🟥 أحمر = أضعف (سعر الجرام: أرخص من فرعه). اضغط على اسم العمود لترتيب الجدول بيه.</p>
    </Card>
  );
}

function Table({ rows, cols, showScore }: { rows: Who[]; cols: Col[]; showScore?: boolean }) {
  const [sort, setSort] = useState<string>(showScore ? "score" : cols[0].key);
  const avg = (c: Col) => {
    const v = rows.map((r) => c.get(r.m)).filter((x): x is number => x !== null);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  };
  const avgs = Object.fromEntries(cols.map((c) => [c.key, avg(c)]));
  const sorted = [...rows].sort((a, b) => {
    if (sort === "score") return b.score - a.score;
    const c = cols.find((x) => x.key === sort)!;
    const va = c.get(a.m) ?? -Infinity, vb = c.get(b.m) ?? -Infinity;
    return c.lowerBetter ? va - vb : vb - va;
  });
  // يساع عرض التلفون: خط صغير، حشوة قليلة، واسم العمود يلتف على سطرين بدل ما يعرّض الجدول.
  const th = "px-0.5 py-1.5 align-bottom text-[10px] sm:text-xs font-semibold leading-tight cursor-pointer select-none";
  /** «01 - حي الأندلس» ← «الأندلس» (اسم الفرع تحت اسم البائع). */
  const shortSub = (t: string) => t.replace(/^\d+\s*-\s*/, "").replace(/^حي\s+/, "");
  return (
    <div className="overflow-x-auto rounded-xl border bg-card">
      <table className="w-full text-[11px] sm:text-sm">
        <thead className="bg-muted/50">
          <tr>
            <th className="sticky right-0 z-10 bg-muted px-1.5 py-1.5 align-bottom text-right text-[10px] sm:text-xs font-semibold">الاسم</th>
            {showScore && <th className={`${th} ${sort === "score" ? "text-primary" : ""}`} onClick={() => setSort("score")}>النقاط{sort === "score" && " ▼"}</th>}
            {cols.map((c) => (
              <th key={c.key} className={`${th} ${sort === c.key ? "text-primary" : ""}`} onClick={() => setSort(c.key)}>
                {c.label}{sort === c.key && " ▼"}
                {c.unit && <span className="block text-[9px] font-normal text-muted-foreground">{c.unit}</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r, i) => (
            <tr key={r.id} className="border-t">
              <td className="sticky right-0 z-10 bg-card px-1.5 py-1.5 sm:min-w-[120px]">
                <div className="font-semibold leading-tight">{i < 3 ? ["🥇", "🥈", "🥉"][i] : `${i + 1}.`} {r.name}</div>
                <div className="text-[10px] sm:text-[11px] text-muted-foreground leading-tight">{shortSub(r.sub)}</div>
              </td>
              {showScore && (
                <td className="px-0.5 py-1.5 text-center">
                  <div className={`text-base sm:text-lg font-black tabular-nums leading-none ${r.score >= 65 ? "text-green-700" : r.score < 35 ? "text-red-700" : ""}`}>{r.score}</div>
                  {r.prevScore !== undefined && (
                    <div className={`mt-0.5 text-[9px] sm:text-[10px] tabular-nums ${r.score > r.prevScore ? "text-green-700" : r.score < r.prevScore ? "text-red-700" : "text-muted-foreground"}`}>
                      {r.score === r.prevScore ? "نفس" : `${r.score > r.prevScore ? "▲" : "▼"}${Math.abs(r.score - r.prevScore)}`}
                    </div>
                  )}
                </td>
              )}
              {cols.map((c) => {
                const sub = c.sub?.(r.m);
                return (
                  <td key={c.key} className={`px-0.5 py-1.5 text-center tabular-nums whitespace-nowrap ${tone(c.get(r.m), c.vs ? c.vs(r.m) : avgs[c.key], c.lowerBetter, c.neutral, c.tol, c.absTol)}`}>
                    {c.fmt(r.m)}
                    {sub && <span className="block text-[9px] opacity-70">{sub}</span>}
                  </td>
                );
              })}
            </tr>
          ))}
          <tr className="border-t bg-muted/30 text-[10px] sm:text-xs text-muted-foreground">
            <td className="sticky right-0 bg-muted px-1.5 py-1.5 font-semibold">المتوسط</td>
            {showScore && <td className="text-center">50</td>}
            {cols.map((c) => <td key={c.key} className="px-0.5 py-1.5 text-center tabular-nums">{f(avgs[c.key], 1)}</td>)}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

// ===== «الكل»: كل موظف في كرت واحد — كل أرقامه، وشن يدير مزيان وشن لا =====
type NoteTone = "good" | "bad" | "info";
export type Note = { tone: NoteTone; text: string };

/** المقارنة بالوزن كلها بعيار 18 (avgGrams كذلك) — عيار 21 عند فرعين بس. ملاحظات تلقائية لكل واحد: اللي يحسب له (أخضر)، اللي ينتبهله (أحمر)، ومعلومة (رمادي). */
export function notesFor(r: Who, avgGrams: number): Note[] {
  const m = r.m, out: Note[] = [];
  const add = (tone: NoteTone, text: string) => out.push({ tone, text });
  const enough = m.invoices >= 5;
  // البيع
  if (m.fair.grams > avgGrams * 1.2) add("good", "يبيع وزن أكثر من زملائه");
  else if (m.fair.grams < avgGrams * 0.5) add("bad", "وزنه المباع قليل مقارنة بزملائه");
  if (r.prev && r.prev.fair.grams > 0) {
    const ch = ((m.fair.grams - r.prev.fair.grams) / r.prev.fair.grams) * 100;
    if (ch >= 15) add("good", `زاد عن الفترة اللي قبلها (+${f(ch)}%)`);
    if (ch <= -15) add("bad", `نقص عن الفترة اللي قبلها (${f(ch)}%)`);
  }
  // السعر: بكم يبيع الجرام مقارنة بفرعه لنفس العيار
  for (const [k, p, b, g] of [["18", m.p18, m.b18, m.g18], ["21", m.p21, m.b21, m.g21]] as const) {
    if (p === null || !b || g < 20) continue;
    const d = p - b;
    if (d <= -b * 0.03) add("bad", `يبيع الجرام ${k} أرخص من فرعه بـ${f(-d)} د.ل (${f(p)} مقابل ${f(b)})`);
    else if (d >= b * 0.03) add("good", `يبيع الجرام ${k} أغلى من فرعه بـ${f(d)} د.ل`);
  }
  if (m.lowPricePct > 25) add("bad", `يكسر السعر: ${f(m.lowPricePct)}% من قطعه تحت سعر الفرع`);
  if (m.discountPct > 3) add("bad", `يعطي خصومات (${f(m.discountPct, 1)}%)`);
  // الزبائن
  const cust = m.custPct ?? m.phonePct;
  if (enough && cust < 30) add("bad", `ما يسجّلش اسم ورقم الزبون (${f(cust)}%)`);
  else if (enough && cust >= 70) add("good", `يسجّل اسم ورقم الزبون (${f(cust)}%)`);
  if (enough && m.cardPct !== null) {
    if (m.cardPct === 0) add("bad", "ما يستعملش بطاقة الولاء");
    else if (m.cardPct >= 20) add("good", `يستعمل بطاقة الولاء (${f(m.cardPct)}%)`);
  }
  if (m.repeatCust >= 3) add("good", `${m.repeatCust} زبائن رجعوله`);
  if (m.newCust >= 5) add("good", `${m.newCust} زبائن جدد`);
  // الانضباط
  if (enough && m.entryPct !== null && m.entryPct < 50) add("bad", `فواتيره تتسجّل بعد ما يمشي الزبون (${f(m.entryPct)}% بس في وقتها)`);
  if (m.deletedPrinted > 0) add("bad", `مسح ${m.deletedPrinted} فاتورة بعد ما انطبعت (لازم رجوع مش مسح)`);
  if (m.edited >= 2) add("bad", `عدّل ${m.edited} فواتير بعد تسجيلها`);
  if (m.untaggedPct > 10) add("bad", `يبيع بلا باركود (${f(m.untaggedPct)}%)`);
  if (m.returnPct > 10) add("bad", `مرتجعات كثيرة (${f(m.returnPct)}%)`);
  if (m.oldPieces >= 5) add("good", `صرّف ${m.oldPieces} قطع قديمة`);
  if (m.creditInv > 0) add("info", `باع بالآجل ${m.creditInv} فاتورة (${f(m.creditLyd)} د.ل)`);
  // التقييم
  if (r.ev) {
    if (r.ev.final !== null && r.ev.final < 3) add("bad", `تقييم زملائه ضعيف (${r.ev.final.toFixed(1)})`);
    else if (r.ev.final !== null && r.ev.final >= 4) add("good", `تقييم زملائه عالي (${r.ev.final.toFixed(1)})`);
    if (r.ev.absences >= 3) add("bad", `غاب ${r.ev.absences} يوم`);
  }
  return out;
}

const NOTE_CLS: Record<NoteTone, string> = {
  good: "bg-green-100 text-green-800 dark:bg-green-950/50 dark:text-green-300",
  bad: "bg-red-100 text-red-800 dark:bg-red-950/50 dark:text-red-300",
  info: "bg-muted text-muted-foreground",
};

export type Stat = { label: string; value: string; sub?: string | null; tone?: "" | "good" | "bad" };
export function StatGrid({ title, items }: { title: string; items: Stat[] }) {
  return (
    <div>
      <p className="mb-1 text-[11px] font-bold text-muted-foreground">{title}</p>
      <div className="grid grid-cols-3 gap-1">
        {items.map((x) => (
          <div key={x.label} className={`rounded-md px-1 py-1 text-center ${x.tone === "good" ? GOOD : x.tone === "bad" ? BAD : "bg-muted/40"}`}>
            <div className="text-[10px] leading-tight text-muted-foreground">{x.label}</div>
            <div className="text-sm font-bold leading-tight tabular-nums">{x.value}</div>
            {x.sub && <div className="text-[9px] leading-tight opacity-75">{x.sub}</div>}
          </div>
        ))}
      </div>
    </div>
  );
}
const pctS = (v: number | null, d = 0) => (v === null ? "—" : `${f(v, d)}%`);
const vsBranch = (p: number | null, b: number | null): Stat["tone"] => (p === null || !b ? "" : p < b * 0.98 ? "bad" : p > b * 1.02 ? "good" : "");

export function PersonCard({ r, rank, notes, showEval }: { r: Who; rank: number; notes: Note[]; showEval: boolean }) {
  const m = r.m;
  const cust = m.custPct ?? m.phonePct;
  const ch = r.prev && r.prev.fair.grams > 0 ? ((m.fair.grams - r.prev.fair.grams) / r.prev.fair.grams) * 100 : null;
  return (
    <Card className="space-y-2.5 p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-bold">{rank < 3 ? ["🥇", "🥈", "🥉"][rank] : `${rank + 1}.`} {r.name}</div>
          <div className="text-xs text-muted-foreground">{r.sub}</div>
        </div>
        <div className="shrink-0 text-center">
          <div className={`text-3xl font-black leading-none tabular-nums ${r.score >= 65 ? "text-green-700 dark:text-green-400" : r.score < 35 ? "text-red-700 dark:text-red-400" : ""}`}>{r.score}</div>
          <div className="text-[10px] text-muted-foreground">
            من 100{r.prevScore !== undefined && r.prevScore !== r.score && <span className={r.score > r.prevScore ? " text-green-700" : " text-red-700"}> {r.score > r.prevScore ? "▲" : "▼"}{Math.abs(r.score - r.prevScore)}</span>}
          </div>
        </div>
      </div>
      {!!notes.length && (
        <div className="flex flex-wrap gap-1">
          {notes.map((x) => <span key={x.text} className={`rounded-full px-2 py-0.5 text-[11px] font-semibold leading-tight ${NOTE_CLS[x.tone]}`}>{x.text}</span>)}
        </div>
      )}
      <StatGrid title="البيع" items={[
        { label: "الوزن", value: `${f(m.grams, m.grams >= 100 ? 0 : 1)} جم`, sub: [split21(m.grams, m.grams21), ch === null ? null : `${ch >= 0 ? "▲" : "▼"}${f(Math.abs(ch))}% عن قبل`].filter(Boolean).join(" — ") || null, tone: ch === null ? "" : ch >= 15 ? "good" : ch <= -15 ? "bad" : "" },
        { label: "الفواتير", value: f(m.invoices), sub: `${f(m.avgInv, 1)} جم للفاتورة` },
        { label: "من وزن فرعه", value: pctS(m.share) },
        { label: "أكبر فاتورة", value: f(m.biggest), sub: "د.ل" },
        { label: "فواتير ثقيلة", value: f(m.heavy), sub: "20 جم وأكثر" },
        { label: "أيام بيع", value: f(m.days) },
      ]} />
      <StatGrid title="السعر — بكم يبيع الجرام فعلاً" items={[
        { label: "الجرام 18", value: f(m.p18), sub: m.b18 ? `فرعه ${f(m.b18)}` : null, tone: vsBranch(m.p18, m.b18) },
        { label: "الجرام 21", value: f(m.p21), sub: m.b21 ? `فرعه ${f(m.b21)}` : null, tone: vsBranch(m.p21, m.b21) },
        { label: "فوق الذهب للجرام", value: f(m.abovePerGram), sub: "د.ل ربح" },
        { label: "تحت السعر", value: pctS(m.lowPricePct), sub: `${m.lowLines} قطعة`, tone: m.lowPricePct > 25 ? "bad" : "" },
        { label: "الخصم", value: pctS(m.discountPct, 1), tone: m.discountPct > 3 ? "bad" : "" },
        { label: "قطع قديمة باعها", value: f(m.oldPieces), sub: "أكثر من 6 شهور", tone: m.oldPieces >= 5 ? "good" : "" },
      ]} />
      <StatGrid title="الزبائن" items={[
        { label: "اسم ورقم", value: pctS(cust), tone: m.invoices < 5 ? "" : cust >= 70 ? "good" : cust < 30 ? "bad" : "" },
        { label: "بطاقة الولاء", value: pctS(m.cardPct), sub: m.cardSales ? `${m.cardSales} فاتورة` : null, tone: m.cardPct === null || m.invoices < 5 ? "" : m.cardPct >= 20 ? "good" : m.cardPct === 0 ? "bad" : "" },
        { label: "جدد", value: f(m.newCust) },
        { label: "رجعوله", value: f(m.repeatCust), tone: m.repeatCust >= 3 ? "good" : "" },
        { label: "كاش", value: f(m.cashLyd), sub: "د.ل" },
        { label: "حوالة وبطاقة", value: f(m.bankLyd), sub: "د.ل" },
      ]} />
      <StatGrid title="الانضباط" items={[
        { label: "في وقتها", value: pctS(m.entryPct), sub: m.entryLater ? `${m.entryLater} بعدين` : null, tone: m.entryPct === null || m.invoices < 5 ? "" : m.entryPct >= 80 ? "good" : m.entryPct < 50 ? "bad" : "" },
        { label: "بلا باركود", value: pctS(m.untaggedPct), tone: m.untaggedPct > 10 ? "bad" : "" },
        { label: "مرتجعات", value: f(m.returns), sub: pctS(m.returnPct), tone: m.returnPct > 10 ? "bad" : "" },
        { label: "آجل", value: f(m.creditInv), sub: m.creditLyd ? `${f(m.creditLyd)} د.ل` : null },
      ]} />
      {showEval && (
        r.ev ? (
          <StatGrid title="التقييم (من زملائه ومشرفه)" items={[
            { label: "الدرجة", value: r.ev.final === null ? "—" : r.ev.final.toFixed(1), sub: "من 5", tone: r.ev.final === null ? "" : r.ev.final >= 4 ? "good" : r.ev.final < 3 ? "bad" : "" },
            { label: "غياب", value: f(r.ev.absences), sub: "يوم", tone: r.ev.absences >= 3 ? "bad" : "" },
          ]} />
        ) : <p className="text-[11px] text-muted-foreground">مش مربوط بموظف في التطبيق — تقييمه وغيابه ما يبانوش هنا (اربطه من «الحسابات»).</p>
      )}
    </Card>
  );
}

type SortKey = "score" | "grams" | "price" | "cust" | "card" | "issues";
const SORTS: { key: SortKey; label: string }[] = [
  { key: "score", label: "النقاط" }, { key: "grams", label: "الوزن" }, { key: "price", label: "السعر" },
  { key: "cust", label: "تسجيل الزبون" }, { key: "card", label: "الولاء" }, { key: "issues", label: "الملاحظات" },
];

/** «الكل»: كل واحد في كرت — كل أرقامه، وملاحظات تلقائية، والترتيب اللي تبيه. */
export function FullList({ rows, unsold, showEval }: { rows: Who[]; unsold: { name: string; branch: string }[]; showEval: boolean }) {
  const [sort, setSort] = useState<SortKey>("score");
  const [onlyBad, setOnlyBad] = useState(false);
  const avgGrams = rows.reduce((a, r) => a + r.m.fair.grams, 0) / (rows.length || 1);
  // السعر: كم أغلى ولا أرخص من فرعه (موزون بالعيارين).
  const priceVs = (m: M) => {
    const parts = [[m.p18, m.b18, m.g18], [m.p21, m.b21, m.g21]].filter(([p, b]) => p !== null && b) as number[][];
    const g = parts.reduce((a, x) => a + x[2], 0);
    return g ? parts.reduce((a, [p, b, w]) => a + ((p - b) / b) * w, 0) / g : -Infinity;
  };
  const list = rows.map((r) => ({ r, notes: notesFor(r, avgGrams) }))
    .filter((x) => !onlyBad || x.notes.some((n) => n.tone === "bad"));
  const bad = (x: { notes: Note[] }) => x.notes.filter((n) => n.tone === "bad").length;
  const key: Record<SortKey, (x: (typeof list)[number]) => number> = {
    score: (x) => x.r.score, grams: (x) => x.r.m.fair.grams, price: (x) => priceVs(x.r.m),
    cust: (x) => x.r.m.custPct ?? x.r.m.phonePct, card: (x) => x.r.m.cardPct ?? -1, issues: (x) => bad(x),
  };
  list.sort((a, b) => key[sort](b) - key[sort](a));
  const withBad = rows.filter((r) => notesFor(r, avgGrams).some((n) => n.tone === "bad")).length;
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
        <span className="shrink-0 text-xs text-muted-foreground">رتّب بـ:</span>
        {SORTS.map((x) => (
          <Button key={x.key} size="sm" className="h-7 shrink-0 px-2.5 text-xs" variant={sort === x.key ? "default" : "outline"} onClick={() => setSort(x.key)}>{x.label}</Button>
        ))}
      </div>
      <Button size="sm" variant={onlyBad ? "destructive" : "outline"} className="h-8 w-full text-xs" onClick={() => setOnlyBad(!onlyBad)}>
        {onlyBad ? `يعرض ${withBad} اللي عندهم حاجة تنتبهلها — اضغط تشوف الكل` : `اللي عندهم حاجة تنتبهلها بس (${withBad} من ${rows.length})`}
      </Button>
      <div className="grid gap-2 lg:grid-cols-2 2xl:grid-cols-3">
        {list.map((x, i) => <PersonCard key={x.r.id} r={x.r} rank={i} notes={x.notes} showEval={showEval} />)}
      </div>
      {!!unsold.length && (
        <Card className="p-3 text-sm">
          <p className="font-bold">موظفين ما عندهمش بيع باسمهم في أمارسوفت الفترة هذي</p>
          <p className="text-xs text-muted-foreground">يا ما باعوش، يا يبيعوا باسم غيرهم ولا باسم «المحل»، يا حسابهم مش مربوط برقم البائع.</p>
          <p className="mt-1">{unsold.map((u) => `${u.name} (${u.branch})`).join("، ")}</p>
        </Card>
      )}
    </div>
  );
}

type View = "overview" | "sales" | "price" | "customers" | "discipline" | "goods" | "hours" | "guide";
const VIEWS: { key: View; label: string }[] = [
  { key: "overview", label: "الكل" }, { key: "sales", label: "المبيعات" }, { key: "price", label: "الأسعار" },
  { key: "customers", label: "الزبائن" }, { key: "discipline", label: "الانضباط" }, { key: "goods", label: "البضاعة" },
  { key: "hours", label: "أوقات البيع" }, { key: "guide", label: "كيف تنحسب النقاط" },
];

/**
 * كل أرقام البائعين (ولا الفروع) لفترة، مع الفترة اللي قبلها والنقاط وتقييم زملائهم — نفس الحساب في «أرقام البائعين»
 * و«تقرير الشهر».
 */
export function useStaffNumbers(period: Period, level: "staff" | "branches", branch: string, weights: Record<ScoreKey, number>) {
  const ranges = useMemo(() => {
    const { from, to } = periodDays(period);
    const p = previousDays(period);
    return { cur: daysToRange(from, to), prev: daysToRange(p.from, p.to) };
  }, [period]);
  const fetchAll = async (r: { start: string; end: string }) => {
    const [a, b, c, d, e, shared, det, k] = await Promise.all([
      sb.rpc("amarsoft_staff_eval", { p_start: r.start, p_end: r.end, p_branch: null }),
      sb.rpc("amarsoft_staff_eval_extra", { p_start: r.start, p_end: r.end, p_branch: null }),
      sb.rpc("amarsoft_staff_eval_gold", { p_start: r.start, p_end: r.end, p_branch: null }),
      sb.rpc("amarsoft_customer_capture", { p_start: r.start, p_end: r.end }),
      sb.rpc("loyalty_staff_report", { p_start: r.start, p_end: r.end }),
      sharedSalesmen(),
      sb.rpc("amarsoft_staff_detail", { p_start: r.start, p_end: r.end }),
      sb.rpc("karat21_sales", { p_start: r.start, p_end: r.end }),
    ]);
    if (a.error) throw a.error;
    if (k.error) throw k.error;
    return { rows: (a.data ?? []) as Raw[], extra: (b.data ?? []) as Extra[], gold: (c.data ?? []) as Gold[], capture: (d.data ?? []) as Capture[], loyal: e.error ? null : ((e.data ?? []) as Loyal[]), shared, detail: det.error ? [] : ((det.data ?? []) as Detail[]), k21: (k.data ?? []) as K21Row[] };
  };
  const q = useQuery({ queryKey: ["staff-eval", period], queryFn: () => fetchAll(ranges.cur) });
  const qPrev = useQuery({ queryKey: ["staff-eval-prev", period], queryFn: () => fetchAll(ranges.prev) });
  // تقييم كل بائع من زملائه وغيابه (لو مربوط بموظف)، واللي ما عندهمش بيع باسمهم.
  const { from: pFrom, to: pTo } = periodDays(period);
  const team = useTeamBlocks(pFrom, pTo);
  const evBySeller = useMemo(() => {
    const m = new Map<string, Ev>();
    for (const b of team.blocks) for (const l of b.lines) if (l.seller && l.person) m.set(l.seller, { final: l.person.final, absences: l.person.absences.length });
    return m;
  }, [team.blocks]);
  const unsold = useMemo(() => team.blocks
    .filter((b) => branch === "all" || b.code === branch)
    .flatMap((b) => b.lines.filter((l) => l.person && l.role !== "seller" && (!l.seller || !l.sales?.invoices)).map((l) => ({ name: l.name, branch: b.short }))),
  [team.blocks, branch]);

  const branchList = useMemo(() => {
    const m = new Map<string, string>();
    (q.data?.rows ?? []).forEach((r) => m.set(r.branch_code, r.branch_name));
    return [...m.entries()].sort();
  }, [q.data]);

  // الأشخاص أو الفروع، مع الفترة اللي قبلها، والنقاط محسوبة بين نفس المجموعة.
  const build = (data: { rows: Raw[]; extra: Extra[]; gold: Gold[]; capture: Capture[]; loyal: Loyal[] | null; shared: Set<string>; detail: Detail[]; k21: K21Row[] } | undefined): { id: string; name: string; sub: string; m: M }[] => {
    if (!data) return [];
    const key = (r: { branch_code: string; sman: string }) => `${r.branch_code}|${r.sman}`;
    // متوسط الفرع لكل عيار (بائعينه بأسمائهم بس — الحساب المشترك فيه بيعات جملة رخيصة تنزّل المتوسط)، ووزن الفرع.
    const bPrice = (code: string, k: "18" | "21") => {
      const ds = data.detail.filter((x) => x.branch_code === code && !data.shared.has(key(x)));
      const g = ds.reduce((a, x) => a + n(k === "18" ? x.g18 : x.g21), 0);
      return g >= 1 ? ds.reduce((a, x) => a + n(k === "18" ? x.lyd18 : x.lyd21), 0) / g : null;
    };
    const bGrams = (code: string) => data.rows.filter((r) => r.branch_code === code).reduce((a, r) => a + n(r.grams), 0);
    const withBranch = (m: M, code: string) => { const tot = bGrams(code); return { ...m, b18: bPrice(code, "18"), b21: bPrice(code, "21"), share: tot ? pct(m.grams, tot) : null }; };
    if (level === "branches") {
      return [...new Set(data.rows.map((r) => r.branch_code))].map((code) => {
        const rs = data.rows.filter((r) => r.branch_code === code);
        const keys = new Set(rs.map(key));
        const m = measure(rs, data.extra.filter((x) => x.branch_code === code), data.gold.filter((x) => x.branch_code === code), data.capture.filter((x) => keys.has(key(x))), data.loyal && data.loyal.filter((x) => x.branch_code === code), data.detail.filter((x) => x.branch_code === code), data.k21.filter((x) => x.branch_code === code));
        return { id: code, name: rs[0].branch_name, sub: `${rs.filter((r) => r.sman).length} بائع`, m: { ...m, b18: m.p18, b21: m.p21, share: null } };
      });
    }
    // البائعين: اللي باسم موظف واحد بس — البيعات المشتركة تبقى في مجموع الفرع (فوق).
    return data.rows.filter((r) => (branch === "all" || r.branch_code === branch) && isSoloSeller(data.shared, r)).map((r) => ({
      id: key(r), name: r.salesman_name, sub: r.branch_name,
      m: withBranch(measure([r], data.extra.filter((x) => key(x) === key(r)), data.gold.filter((x) => key(x) === key(r)), data.capture.filter((x) => key(x) === key(r)), data.loyal && data.loyal.filter((x) => key(x) === key(r)), data.detail.filter((x) => key(x) === key(r)), data.k21.filter((x) => key(x) === key(r))), r.branch_code),
    }));
  };
  const who: Who[] = useMemo(() => {
    const cur = build(q.data).filter((x) => x.m.invoices > 0);
    const prev = build(qPrev.data).filter((x) => x.m.invoices > 0);
    const sc = scoreAll(cur.map((x) => x.m), weights);
    const psc = scoreAll(prev.map((x) => x.m), weights);
    return cur.map((x, i) => {
      const pi = prev.findIndex((p) => p.id === x.id);
      return { ...x, score: sc[i], prev: pi >= 0 ? prev[pi].m : undefined, prevScore: pi >= 0 ? psc[pi] : undefined, ev: level === "staff" ? evBySeller.get(x.id) ?? null : undefined };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.data, qPrev.data, level, branch, weights, evBySeller]);

  return { q, qPrev, who, unsold, branchList, team };
}

export default function StaffEval() {
  const [period, setPeriod] = usePeriodParam<Period>("month", { allowYear: true });
  const [level, setLevel] = useState<"staff" | "branches">("staff");
  const [branch, setBranch] = useState<string>("all");
  const [params, setParams] = useSearchParams();
  const view: View = VIEWS.some((v) => v.key === params.get("view")) ? (params.get("view") as View) : "overview";
  const setView = (v: View) => setParams((p) => { const n = new URLSearchParams(p); if (v === "overview") n.delete("view"); else n.set("view", v); return n; }, { replace: true });
  const [weights, setWeights] = useState<Record<ScoreKey, number>>(loadWeights);
  const saveWeights = (w: Record<ScoreKey, number>) => { setWeights(w); try { localStorage.setItem(WEIGHTS_KEY, JSON.stringify(w)); } catch { /* ignore */ } };

  // أيام العروض (بلاك فرايدي…) في الفترة: الأسعار فيها أقل من العادي، فـ«تحت السعر» و«الخصم» يتأثروا.
  const promos = useQuery({
    queryKey: ["price-promos", period],
    queryFn: async () => {
      const { from, to } = periodDays(period);
      const { data } = await sb.from("price_promos").select("title, starts_on, ends_on").lte("starts_on", to).gte("ends_on", from);
      return (data ?? []) as { title: string; starts_on: string; ends_on: string }[];
    },
  });
  const { q, who, unsold, branchList } = useStaffNumbers(period, level, branch, weights);
  const section = SECTIONS.find((x) => x.key === view);

  return (
    <div className="mx-auto max-w-6xl space-y-4" dir="rtl">
      <div className="hub-title flex items-center gap-2">
        <ClipboardList className="size-6 text-primary" />
        <h1 className="text-xl sm:text-2xl font-bold">تقييم البائعين والفروع</h1>
      </div>

      {/* الفترة + بائعين/فروع + الفرع */}
      {/* grid-cols-1 + min-w-0: صف الشهور يتمرّر جوّا مكانه بدل ما يعرّض الصفحة كلها. */}
      <div className="grid min-w-0 grid-cols-1 gap-2 lg:grid-cols-[1fr_auto]">
        <Tabs value={period} onValueChange={(v) => setPeriod(v as Period)}>
          <TabsList className="grid w-full grid-cols-3">{PERIODS.map((p) => <TabsTrigger key={p.key} value={p.key}>{p.label}</TabsTrigger>)}</TabsList>
        </Tabs>
        {view !== "hours" && <div className="min-w-0 lg:col-span-2"><MonthPicker value={period} onChange={setPeriod} allowYear /></div>}
        <div className="flex gap-1">
          <Button size="sm" className="flex-1" variant={level === "staff" ? "default" : "outline"} onClick={() => setLevel("staff")}>البائعين</Button>
          <Button size="sm" className="flex-1" variant={level === "branches" ? "default" : "outline"} onClick={() => setLevel("branches")}>الفروع</Button>
        </div>
      </div>
      {(level === "staff" || view === "hours") && (
        <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
          <Button size="sm" variant={branch === "all" ? "default" : "outline"} className="shrink-0" onClick={() => setBranch("all")}>كل الفروع</Button>
          {branchList.map(([code, name]) => (
            <Button key={code} size="sm" variant={branch === code ? "default" : "outline"} className="shrink-0" onClick={() => setBranch(code)}>{name}</Button>
          ))}
        </div>
      )}

      {!!promos.data?.length && view !== "hours" && (
        <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          الفترة فيها أيام عرض: {promos.data.map((x) => `${x.title} (${Number(x.starts_on.slice(8, 10))}–${Number(x.ends_on.slice(8, 10))}/${Number(x.ends_on.slice(5, 7))})`).join("، ")}.
          البيع في الأيام هذي كان بسعر العرض، فـ«تحت السعر» و«الخصم» و«فوق الذهب» يبانوا أضعف من العادي — ما تحاسبش عليهم البائع.
        </p>
      )}
      {/* الأقسام */}
      <div className="flex gap-1.5 overflow-x-auto border-b pb-2 [scrollbar-width:none]">
        {VIEWS.map((v) => (
          <button key={v.key} onClick={() => setView(v.key)}
            className={`shrink-0 rounded-full px-3 py-1.5 text-sm transition ${view === v.key ? "bg-primary text-primary-foreground font-semibold" : "bg-muted/60 text-muted-foreground"}`}>
            {v.label}
          </button>
        ))}
      </div>

      {q.isLoading ? (
        <div className="flex justify-center py-16"><Loader2 className="size-6 animate-spin text-primary" /></div>
      ) : q.error ? (
        <Card className="p-6 text-center text-sm text-destructive">تعذّر التحميل: {(q.error as Error).message}</Card>
      ) : view === "hours" ? (
        <SalesHours branch={branch === "all" ? null : branch} />
      ) : view === "guide" ? (
        <Guide weights={weights} onChange={saveWeights} />
      ) : !who.length ? (
        <Card className="p-6 text-center text-sm text-muted-foreground">لا توجد فواتير بأسماء البائعين في هذه الفترة.</Card>
      ) : view === "overview" ? (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            كل {level === "staff" ? "موظف" : "فرع"} في كرت: كل أرقامه، وتحتها ملاحظات تلقائية — 🟩 اللي يحسب له، 🟥 اللي تنتبهله.
            النقاط من 100 تجمع كل شي مقارنة بزملائه (٥٠ = في النص). الشرح في «كيف تنحسب النقاط».
          </p>
          <FullList rows={who} unsold={level === "staff" ? unsold : []} showEval={level === "staff"} />
        </div>
      ) : section ? (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">{section.intro}</p>
          {section.key === "price" && <MarketRatesCard />}
          <Table key={section.key} rows={who} cols={section.cols} showScore={section.key === "sales"} />
          <Explain items={section.cols.map((c) => ({ label: c.label, text: c.explain }))} />
        </div>
      ) : null}
    </div>
  );
}

function Guide({ weights, onChange }: { weights: Record<ScoreKey, number>; onChange: (w: Record<ScoreKey, number>) => void }) {
  const total = SCORE_PARTS.reduce((a, p) => a + (weights[p.key] ?? 0), 0) || 1;
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <Card className="p-4 space-y-2 text-sm leading-relaxed">
        <p className="font-bold text-base">كيف تنحسب النقاط؟</p>
        <p>١. في كل مقياس (مثلاً الوزن) نرتّب البائعين من الأحسن للأضعف.</p>
        <p>٢. الأول ياخذ <b>100</b>، الأخير ياخذ <b>0</b>، واللي في النص ياخذ <b>50</b>.</p>
        <p>٣. نجمع نقاط كل المقاييس حسب أهميتها (النسب على اليسار)، ويطلع رقم واحد من 100.</p>
        <p>٤. المقاييس اللي «الأقل أحسن» (الخصم، المرتجعات، البيع تحت السعر…) الأقل فيها ياخذ 100.</p>
        <p className="text-muted-foreground">مثال: لو الوزن 35% من النقاط، وأحمد الأول في الوزن (100) وفي النص في الباقي (50)، نقاطه تقريباً 68.</p>
        <p className="text-muted-foreground">البائع يتقارن مع زملائه في نفس الفترة — الفروع تتقارن مع بعضها. الأسبوع فيه فواتير قليلة، فالشهر أعدل للتقييم.</p>
        <p className="text-muted-foreground">الرقم الصغير تحت النقاط (▲ أو ▼) = الفرق عن الفترة اللي قبلها.</p>
      </Card>
      <Card className="p-4 space-y-3">
        <p className="flex items-center gap-1.5 font-bold"><SlidersHorizontal className="size-4" /> أهمية كل مقياس</p>
        {SCORE_PARTS.map((p) => (
          <label key={p.key} className="flex items-center gap-2 text-sm">
            <span className="w-36 shrink-0">{p.label}</span>
            <input type="range" min={0} max={50} step={5} value={weights[p.key] ?? 0} className="flex-1 accent-primary"
              onChange={(e) => onChange({ ...weights, [p.key]: Number(e.target.value) })} />
            <span className="w-10 text-left tabular-nums">{Math.round(((weights[p.key] ?? 0) / total) * 100)}%</span>
          </label>
        ))}
        <Button size="sm" variant="outline" onClick={() => onChange(defaults())}>رجّع الافتراضي</Button>
      </Card>
    </div>
  );
}


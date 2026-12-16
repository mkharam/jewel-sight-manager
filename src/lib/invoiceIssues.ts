// فواتير موظف واحد بالتفصيل في «المتصدرون» (الإدارة بس، RPC leaderboard_invoice_issues): كل فاتورة شن ناقصها
// بنفس حسبة النقاط — في وقتها (دخلت المنظومة يومها؛ قبل ديسمبر 2026 كمان لازم تنطبع في 10 دقايق — public.entry_on_time)، بطاقة الولاء، اسم ورقم الزبون —
// وزيادة للمعلومة: زبون راجع ولا جديد، والقطع القديمة. الفاتورة اللي ما لقيناش وقت دخولها، ولا يومها «المنظومة طاحت»
// (موافق عليه)، ما تنحسبش في «في وقتها» لا له لا عليه.

export type InvoiceIssueRow = {
  invoice_no: string; invoice_date: string; sold_at: string; grams: number; customer: string | null; phone: string | null;
  has_card: boolean; added_at: string | null; printed_at: string | null; machine: string | null; late_days: number | null;
  printed_ok: boolean | null; on_time: boolean | null; outage: boolean; repeat_customer: boolean | null; pcs: number; old_pcs: number;
};

export type IssueKey = "late" | "card" | "rec" | "old" | "skip";
export type Issue = { key: IssueKey; text: string; bad: boolean };

const TZ = "Africa/Tripoli";
/** «الأربعاء 3/12 · 14:05» بوقت طرابلس. */
export function fmtWhen(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  const day = d.toLocaleDateString("ar-LY-u-nu-latn", { timeZone: TZ, weekday: "long" });
  const dm = d.toLocaleDateString("en-GB", { timeZone: TZ, day: "numeric", month: "numeric" });
  const hm = d.toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false });
  return `${day} ${dm} · ${hm}`;
}

/** وقت البيع: أمارسوفت ياخذ التاريخ من الورقة لكن الساعة من وقت التسجيل — فالفاتورة اللي تسجّلت بعد يومها
 *  ساعتها مش ساعة البيع: نكتبوا اليوم بس. */
export function fmtSale(r: Pick<InvoiceIssueRow, "sold_at" | "late_days">): string {
  if (!r.late_days) return fmtWhen(r.sold_at);
  const d = new Date(r.sold_at);
  const day = d.toLocaleDateString("ar-LY-u-nu-latn", { timeZone: TZ, weekday: "long" });
  const dm = d.toLocaleDateString("en-GB", { timeZone: TZ, day: "numeric", month: "numeric" });
  return `${day} ${dm} · الساعة مش معروفة (تكتبت في الورق)`;
}

/** المدة بالكلام: «25 دقيقة»، «3 ساعات و10 دقايق»، «يومين». */
export function fmtGap(min: number): string {
  const m = Math.round(Math.abs(min));
  if (m < 60) return `${m} دقيقة`;
  if (m < 24 * 60) {
    const h = Math.floor(m / 60), r = m % 60;
    return `${h === 1 ? "ساعة" : h === 2 ? "ساعتين" : `${h} ساعات`}${r ? ` و${r} دقيقة` : ""}`;
  }
  const dd = Math.round(m / (24 * 60));
  return dd === 1 ? "يوم" : dd === 2 ? "يومين" : `${dd} أيام`;
}

const minutes = (a: string, b: string) => (new Date(b).getTime() - new Date(a).getTime()) / 60000;

/** ليش الفاتورة مش في وقتها (فارغة لو في وقتها ولا ما تنحسبش). */
export function lateReasons(r: InvoiceIssueRow): string[] {
  if (r.outage || !r.added_at || r.on_time !== false) return [];
  const out: string[] = [];
  if ((r.late_days ?? 0) > 0) out.push(`دخلت المنظومة بعد يومها بـ${r.late_days === 1 ? "يوم" : r.late_days === 2 ? "يومين" : `${r.late_days} أيام`}`);
  if (!r.printed_at) out.push("ما انطبعتش");
  else if (!r.printed_ok) {
    const g = minutes(r.added_at, r.printed_at);
    out.push(g > 0 ? `انطبعت بعد ${fmtGap(g)} من ما دخلت (لازم في 10 دقايق)` : `انطبعت قبل ما تدخل بـ${fmtGap(g)}`);
  }
  return out.length ? out : ["ما دخلتش وقت البيع"];
}

/** كل شي يخص المتصدرين في الفاتورة: النواقص (bad) والمعلومة (راجع/جديد مش نقص). */
export function issuesOf(r: InvoiceIssueRow): Issue[] {
  const out: Issue[] = [];
  if (r.outage) out.push({ key: "skip", text: "🛑 يومها «المنظومة طاحت» (موافق عليه) — ما تنحسبش في «في وقتها»", bad: false });
  else if (!r.added_at) out.push({ key: "skip", text: "❔ ما لقيناش وقت دخولها للمنظومة — ما تنحسبش في «في وقتها»", bad: false });
  else if (r.on_time === false) out.push({ key: "late", text: `⏱️ مش في وقتها: ${lateReasons(r).join("، ")}`, bad: true });
  const name = !!r.customer, phone = !!r.phone;
  if (!name || !phone) {
    out.push({ key: "rec", bad: true,
      text: name ? "📝 الاسم بس — ناقص رقم الزبون" : phone ? "📝 الرقم بس — ناقص اسم الزبون" : "📝 لا اسم ولا رقم للزبون" });
  }
  if (!r.has_card) out.push({ key: "card", bad: true, text: phone ? "💳 الزبون ما عندهش بطاقة الولاء" : "💳 بلا رقم — ما نعرفوش بطاقة الولاء" });
  if (r.old_pcs > 0) out.push({ key: "old", bad: false, text: `🕰️ ${r.old_pcs === 1 ? "قطعة قديمة" : `${r.old_pcs} قطع قديمة`} (أكثر من سنة في المخزون) — تحسبله` });
  return out;
}

export const hasProblem = (r: InvoiceIssueRow) => issuesOf(r).some((x) => x.bad);

export type IssueFilter = "bad" | IssueKey | "all";
export const FILTERS: { key: IssueFilter; label: string }[] = [
  { key: "bad", label: "فيها نقص" },
  { key: "late", label: "⏱️ مش في وقتها" },
  { key: "card", label: "💳 بلا ولاء" },
  { key: "rec", label: "📝 ناقص اسم/رقم" },
  { key: "old", label: "🕰️ قديمة" },
  { key: "skip", label: "ما تنحسبش" },
  { key: "all", label: "الكل" },
];

export function matches(r: InvoiceIssueRow, f: IssueFilter): boolean {
  if (f === "all") return true;
  if (f === "bad") return hasProblem(r);
  return issuesOf(r).some((x) => x.key === f);
}

/** سطر فوق: «من 45 فاتورة: 6 مش في وقتها (من 40 عرفنا وقتها) · 12 بلا ولاء · 9 ناقصة اسم أو رقم». */
export function summaryOf(rows: InvoiceIssueRow[]) {
  const c = (f: IssueFilter) => rows.filter((r) => matches(r, f)).length;
  const known = rows.filter((r) => r.added_at && !r.outage).length;
  return {
    total: rows.length, known, late: c("late"), card: c("card"), rec: c("rec"), old: c("old"), skip: c("skip"), bad: c("bad"),
    repeat: rows.filter((r) => r.repeat_customer === true).length, fresh: rows.filter((r) => r.repeat_customer === false).length,
  };
}

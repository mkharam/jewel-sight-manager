// «بيع من التلفون»: البياع يوثّق البيعة من تلفونه (باركود كل قطعة وصورتها، رقم الزبون، الدفع)، ويدخّل
// الفاتورة في أمارسوفت بسطح المكتب البعيد. قاعدة البيانات تربط التسجيل بالفاتورة وحدها (phone_sales_match)
// وتطلّع الفروقات. هنا: الأنواع، وصياغة الحالة والفروقات بالليبي.
import { BRANCH_NAMES, formatLD } from "@/lib/amarsoft";

export type PhonePayment = "cash" | "transfer" | "card" | "credit" | "split";
export const PAYMENTS: { key: PhonePayment; label: string }[] = [
  { key: "cash", label: "كاش" },
  { key: "transfer", label: "حوالة" },
  { key: "card", label: "بطاقة" },
  { key: "credit", label: "آجل" },
  { key: "split", label: "مقسوم" },
];

/** حسابات الدفع في أمارسوفت (قائمة «المدفوعات»). */
export type AmarsoftAccount = "CASH" | "BANK" | "C" | "SELL";
export const ACCOUNTS: { key: AmarsoftAccount; label: string }[] = [
  { key: "CASH", label: "نقداً" },
  { key: "BANK", label: "حوالة مصرفية" },
  { key: "C", label: "بطاقة مصرفية" },
  { key: "SELL", label: "بيع بالآجل" },
];
export type PayRow = { account: AmarsoftAccount; dirhams: number };

/** الحد الأدنى متاع أمارسوفت للقطعة بالدرهم: الوزن × (سعر الذهب × العيار + أجور الصنع للبيع).
 *  نفس اللي يطلّع «Rate should be more than …» في شاشة الفاتورة. أي معلومة ناقصة = ما نعرفوش (null). */
export function floorDirhams(grams: number | null | undefined, purity: number | null | undefined,
  makingRate: number | null | undefined, goldRate: number | null | undefined): number | null {
  if (!(Number(grams) > 0) || !(Number(purity) > 0) || !(Number(goldRate) > 0)) return null;
  const perGram = Number(goldRate) * Number(purity) + Number(makingRate ?? 0);
  return Math.ceil(Number(grams) * perGram * 1000);
}

/** فلوس الفاتورة من أسعار القطع: المجموع قبل الخصم، وخصم الولاء، والصافي (بالدرهم). */
export function piecesMoney(pricesLd: (number | null)[], pct: number) {
  if (!pricesLd.length || pricesLd.some((p) => p == null || !(p > 0))) return null;
  return invoiceMoney(pricesLd.reduce<number>((a, p) => a + (p as number), 0), pct);
}

/** الدفع المقسوم: كل سطر حساب ومبلغ موجب، والمجموع = الصافي بالضبط. يرجع المشكلة ولا null. */
export function splitProblem(rows: { account: string; ld: number | null }[], netDirhams: number | null): string | null {
  if (rows.length < 2) return "الدفع المقسوم لازم سطرين على الأقل";
  if (rows.some((r) => !r.account)) return "اختار الحساب في كل سطر دفع";
  if (rows.some((r) => r.ld == null || !(r.ld > 0))) return "اكتب مبلغ كل سطر دفع";
  if (netDirhams == null) return null;
  const sum = rows.reduce((a, r) => a + Math.round((r.ld as number) * 1000), 0);
  if (sum !== netDirhams) return `مجموع الدفع ${formatLD(sum)} لازم يساوي الصافي ${formatLD(netDirhams)}`;
  return null;
}
export const paymentLabel = (p: string | null | undefined) => PAYMENTS.find((x) => x.key === p)?.label ?? "—";
/** اسم طريقة الدفع كيف تبان في شاشة الدفع في أمارسوفت (CASH · BANK · C · SELL). */
export const AMARSOFT_PAYMENT: Record<PhonePayment, string> = {
  cash: "نقداً", transfer: "حوالة مصرفية", card: "بطاقة مصرفية", credit: "بيع بالآجل", split: "مقسوم",
};

/** فلوس الفاتورة بالدرهم (1 د.ل = 1000): القيمة قبل الخصم، خصم الولاء (بالدينار الكامل، زي «خصم الزبون»)، والصافي. */
export function invoiceMoney(valueLd: number | null, pct: number) {
  if (valueLd == null || !(valueLd > 0)) return null;
  const gross = Math.round(valueLd * 1000);
  const discount = pct > 0 ? Math.round((valueLd * pct) / 100) * 1000 : 0;
  return { gross, discount, net: gross - discount };
}

/** كيف وصلنا للباركود: مكتوب (ولا مختار من الاقتراحات)، بالقارئ، ولا قطعة بلا باركود.
 *  «photo» = انقرا من صورة القطعة (التسجيلات الأولى قبل ما الصورة والباركود يتفرّقوا). */
export type TagRead = "photo" | "scan" | "typed" | "none";
export const READ_LABEL: Record<TagRead, string> = { photo: "انقرا من الصورة", scan: "بالقارئ", typed: "مكتوب", none: "بلا باركود" };

/** قطعة من مخزون الفرع في أمارسوفت (للاقتراحات وأنت تكتب الباركود). */
export type StockTag = {
  tag: string; type_name: string | null; karat: string | null; grams: number | null;
  /** للحد الأدنى: العيار (0.75 للـ18) وأجور الصنع للبيع بالجرام. */
  purity?: number | null; making_sale_rate?: number | null;
};

/** زي أمارسوفت: تكتب بداية الرقم وتطلعلك القطع اللي تبدا بيه. لو كتبت وسط الرقم (3 أرقام فما فوق)
 *  تطلع زادة القطع اللي فيها الأرقام هذي — بعد اللي تبدا بيها. القطع اللي في البيعة ما تتعاودش. */
export function suggestTags<T extends { tag: string }>(stock: T[], q: string, skip: Iterable<string> = [], limit = 8): T[] {
  const d = q.replace(/\D/g, "");
  if (!d) return [];
  const taken = new Set(skip);
  const out: T[] = [];
  for (const s of stock) {
    if (out.length >= limit) return out;
    if (s.tag.startsWith(d) && !taken.has(s.tag)) out.push(s);
  }
  if (d.length >= 3) {
    for (const s of stock) {
      if (out.length >= limit) break;
      if (!s.tag.startsWith(d) && s.tag.includes(d) && !taken.has(s.tag)) out.push(s);
    }
  }
  return out;
}
export type PhoneItem = {
  tag: string | null; photo: string; read: TagRead;
  /** القطعة اللي بلا باركود: الكود اللي يتكتب في أمارسوفت بداله (زي «18K GEN»). */
  code?: string | null;
  type_name?: string | null; karat?: string | null; grams?: number | null; in_stock?: boolean | null; stock_branch?: string | null;
  /** سعر القطعة اللي اتفق عليه البياع، والحد الأدنى متاع أمارسوفت وقتها (بالدرهم). */
  price_dirhams?: number | null; floor_dirhams?: number | null;
};

export type PhoneIssue =
  | { kind: "not_in_invoice"; tags: string[] }
  | { kind: "undocumented"; tags: string[] }
  | { kind: "untagged"; app: number; invoice: number }
  | { kind: "phone"; app: string; invoice: string }
  | { kind: "phone_missing"; app: string }
  | { kind: "price"; app: number; invoice: number }
  | { kind: "discount"; pct: number; app: number; invoice: number }
  | { kind: "credit"; app: boolean; invoice: boolean };

export type PhoneSaleRow = {
  id: string; branch_code: string; created_at: string; created_by: string; seller: string | null;
  customer_name: string | null; customer_phone: string | null; payment: PhonePayment; agreed_dirhams: number | null; note: string | null;
  items: PhoneItem[]; status: "waiting" | "matched" | "mismatch" | "cancelled"; issues: PhoneIssue[]; matched_at: string | null;
  invoice_id: number | null; invoice_no: string | null; invoice_net: number | null; invoice_sman: string | null;
  invoice_customer: string | null; invoice_seen_at: string | null;
  /** قيمة الفاتورة قبل خصم الولاء، ونسبته (agreed_dirhams = بعد الخصم). */
  gross_dirhams?: number | null; loyalty_pct?: number | null;
  /** البيع بالآجل: المدفوع توا (والباقي دين). */
  paid_dirhams?: number | null;
  /** كمبيوتر المحل كتبها في شاشة أمارسوفت («كاتب الفواتير») — تستنى الموظف يحفظها. */
  typed_at?: string | null;
  /** الدفع المقسوم، والبياع المختار، ونتيجة الكمبيوتر (انحفظت ولا وقف ويستنى الموظف). */
  payments?: PayRow[] | null; sman?: string | null;
  typer_state?: "saved" | "needs_employee" | null; typer_message?: string | null; typer_invoice_no?: string | null; typer_at?: string | null;
};

/** تسجيل ما انربطش بعد الوقت هذا = الفاتورة غالباً لسه ما دخلتش أمارسوفت. الفاتورة توصل عادة في دقيقة لـ6 دقايق
 *  (نص الفواتير يوصل في دقيقة بالمراقب الحي، والباقي مع المزامنة كل 5 دقايق؛ ساعة السيرفر ورا بـ7 دقايق تقريباً). */
export const LATE_MINUTES = 15;

export function issueText(i: PhoneIssue): string {
  switch (i.kind) {
    case "not_in_invoice":
      return `قطعة مصوّرة مش في الفاتورة: ${i.tags.join("، ")}`;
    case "undocumented":
      return `قطعة في الفاتورة بلا صورة: ${i.tags.join("، ")}`;
    case "untagged":
      return `قطع بلا باركود: ${i.app} مصوّرة، و${i.invoice} في الفاتورة`;
    case "phone":
      return `رقم الزبون مختلف: ${i.app} في التلفون، و${i.invoice} في الفاتورة`;
    case "phone_missing":
      return `رقم الزبون (${i.app}) ما تكتبش في الفاتورة`;
    case "price":
      return `السعر مختلف: ${formatLD(i.app)} في التلفون، و${formatLD(i.invoice)} في الفاتورة`;
    case "discount":
      return `خصم الولاء ${i.pct}% (${formatLD(i.app)}) ما تكتبش في الفاتورة`;
    case "credit":
      return i.app ? "في التلفون آجل، والفاتورة مش آجل" : "الفاتورة آجل، وفي التلفون مش آجل";
  }
}

export type StatusView = { label: string; tone: string };
export function statusView(r: Pick<PhoneSaleRow, "status" | "created_at" | "invoice_no" | "typed_at"> & Partial<Pick<PhoneSaleRow, "typer_state" | "typer_message" | "typer_invoice_no">>, now = Date.now()): StatusView {
  if (r.status === "cancelled") return { label: "ملغي", tone: "bg-muted text-muted-foreground" };
  if (r.status === "matched") return { label: `✅ فاتورة ${r.invoice_no}`, tone: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" };
  if (r.status === "mismatch") return { label: `⚠️ فاتورة ${r.invoice_no} — فيها فرق`, tone: "bg-amber-500/15 text-amber-700 dark:text-amber-400" };
  // الكمبيوتر وقف: الموظف لازم يكمّلها بيده.
  if (r.typer_state === "needs_employee") {
    return { label: `⚠️ الكمبيوتر وقف: ${r.typer_message ?? "لازم الموظف"}`, tone: "bg-amber-500/15 text-amber-700 dark:text-amber-400" };
  }
  // الكمبيوتر حفظها وطبعها: تستنى المزامنة باش تتطابق.
  if (r.typer_state === "saved") {
    return { label: `🖨️ انحفظت وانطبعت في أمارسوفت${r.typer_invoice_no ? ` (فاتورة ${r.typer_invoice_no})` : ""}`, tone: "bg-sky-500/15 text-sky-700 dark:text-sky-400" };
  }
  // كمبيوتر المحل كتبها في أمارسوفت: تستنى الحفظ. لو فاتت 15 دقيقة ولسه ما وصلتش، غالباً ما انحفظتش.
  if (r.typed_at) {
    return now - new Date(r.typed_at).getTime() > LATE_MINUTES * 60_000
      ? { label: "⚠️ انكتبت في أمارسوفت ولسه ما انحفظتش", tone: "bg-amber-500/15 text-amber-700 dark:text-amber-400" }
      : { label: "⌨️ انكتبت في أمارسوفت — تستنى الحفظ", tone: "bg-sky-500/15 text-sky-700 dark:text-sky-400" };
  }
  const late = now - new Date(r.created_at).getTime() > LATE_MINUTES * 60_000;
  return late
    ? { label: "❌ لسه ما دخلتش أمارسوفت", tone: "bg-red-500/15 text-red-700 dark:text-red-400" }
    : { label: "⏳ يستنى فاتورة أمارسوفت", tone: "bg-sky-500/15 text-sky-700 dark:text-sky-400" };
}

/** رقم ليبي: 09xxxxxxxx (ولا 2189xxxxxxxx). فاضي مقبول. */
export function phoneOk(p: string) {
  const d = p.replace(/\D/g, "");
  return d === "" || /^0?9\d{8}$/.test(d) || /^2189\d{8}$/.test(d);
}

/** الفرق بين مكان القطعة في أمارسوفت وفرع البيع. */
export function itemWarning(it: Pick<PhoneItem, "tag" | "read" | "in_stock" | "stock_branch">, branchCode: string, found: boolean | null): string | null {
  if (it.read === "none" || !it.tag) return null;
  if (found === false) return "الباركود هذا مش في مخزون أمارسوفت — تأكد منه";
  if (it.in_stock === false) return "أمارسوفت يقول القطعة هذي مش في المخزون (مبيوعة؟)";
  if (it.stock_branch && it.stock_branch !== branchCode) return `القطعة في مخزون ${BRANCH_NAMES[it.stock_branch] ?? it.stock_branch} مش هذا الفرع`;
  return null;
}

/** كود أمارسوفت للقطعة اللي بلا باركود («18k gen» ← «18K GEN»): حروف وأرقام ومسافة وحدة، 20 حرف كحد أقصى. */
export const itemCode = (v: string) => v.toUpperCase().replace(/[^A-Z0-9\s]/g, "").replace(/\s+/g, " ").trimStart().slice(0, 20);
/** الكود المجرّب في أمارسوفت: «ذهب مشكل عيار 18» (العيار 0.75، أجور الصنع للبيع 0). */
export const GEN_CODE = "18K GEN";
/** باركود أمارسوفت = أرقام بس. غير هكي كود يتلصق في خانة الكود («18K GEN»). */
export const isBarcode = (v: string | null | undefined) => /^\d+$/.test((v ?? "").trim());
/** العيار من الكود: «18K GEN» ← "18". */
export function codeKarat(code: string | null | undefined): string | null {
  return /^(\d{2})\s*K/.exec((code ?? "").trim().toUpperCase())?.[1] ?? null;
}
/** نقاوة العيار زي أمارسوفت (18 = 0.75، 21 = 0.875). */
export const KARAT_PURITY: Record<string, number> = { "18": 0.75, "21": 0.875 };
/** الحد الأدنى لقطعة بالكود (بلا باركود): الوزن × سعر الذهب × العيار — أجور الصنع في «18K GEN» صفر
 *  (354 فاتورة: أقل سعر للجرام = سعر الذهب × 0.75). */
export function codeFloorDirhams(code: string | null | undefined, grams: number | null | undefined, goldRate: number | null | undefined): number | null {
  const k = codeKarat(code);
  return floorDirhams(grams, k ? KARAT_PURITY[k] : null, 0, goldRate);
}
/** فيه حروف؟ يعني مش باركود (الباركود أرقام بس). */
export const hasLetters = (v: string) => /[A-Za-z]/.test(v);

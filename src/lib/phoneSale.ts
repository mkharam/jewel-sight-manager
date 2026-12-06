// «بيع من التلفون»: البياع يوثّق البيعة من تلفونه (صورة كل قطعة والليبل باين، رقم الزبون، الدفع)، ويدخّل
// الفاتورة في أمارسوفت بسطح المكتب البعيد. قاعدة البيانات تربط التسجيل بالفاتورة وحدها (phone_sales_match)
// وتطلّع الفروقات. هنا: الأنواع، وصياغة الحالة والفروقات بالليبي.
import { BRANCH_NAMES, formatLD } from "@/lib/amarsoft";

export type PhonePayment = "cash" | "transfer" | "card" | "credit";
export const PAYMENTS: { key: PhonePayment; label: string }[] = [
  { key: "cash", label: "كاش" },
  { key: "transfer", label: "حوالة" },
  { key: "card", label: "بطاقة" },
  { key: "credit", label: "آجل" },
];
export const paymentLabel = (p: string | null | undefined) => PAYMENTS.find((x) => x.key === p)?.label ?? "—";

/** كيف وصلنا للباركود: من الصورة نفسها (أقوى إثبات)، بالمسح الحي، مكتوب باليد، ولا قطعة بلا باركود. */
export type TagRead = "photo" | "scan" | "typed" | "none";
export type PhoneItem = {
  tag: string | null; photo: string; read: TagRead;
  type_name?: string | null; karat?: string | null; grams?: number | null; in_stock?: boolean | null; stock_branch?: string | null;
};

export type PhoneIssue =
  | { kind: "not_in_invoice"; tags: string[] }
  | { kind: "undocumented"; tags: string[] }
  | { kind: "untagged"; app: number; invoice: number }
  | { kind: "phone"; app: string; invoice: string }
  | { kind: "phone_missing"; app: string }
  | { kind: "price"; app: number; invoice: number }
  | { kind: "credit"; app: boolean; invoice: boolean };

export type PhoneSaleRow = {
  id: string; branch_code: string; created_at: string; created_by: string; seller: string | null;
  customer_name: string | null; customer_phone: string | null; payment: PhonePayment; agreed_dirhams: number | null; note: string | null;
  items: PhoneItem[]; status: "waiting" | "matched" | "mismatch" | "cancelled"; issues: PhoneIssue[]; matched_at: string | null;
  invoice_id: number | null; invoice_no: string | null; invoice_net: number | null; invoice_sman: string | null;
  invoice_customer: string | null; invoice_seen_at: string | null;
};

/** تسجيل ما انربطش بعد الوقت هذا = الفاتورة غالباً ما دخلتش أمارسوفت (المزامنة تاخد دقايق). */
export const LATE_MINUTES = 45;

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
    case "credit":
      return i.app ? "في التلفون آجل، والفاتورة مش آجل" : "الفاتورة آجل، وفي التلفون مش آجل";
  }
}

export type StatusView = { label: string; tone: string };
export function statusView(r: Pick<PhoneSaleRow, "status" | "created_at" | "invoice_no">, now = Date.now()): StatusView {
  if (r.status === "cancelled") return { label: "ملغي", tone: "bg-muted text-muted-foreground" };
  if (r.status === "matched") return { label: `✅ فاتورة ${r.invoice_no}`, tone: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" };
  if (r.status === "mismatch") return { label: `⚠️ فاتورة ${r.invoice_no} — فيها فرق`, tone: "bg-amber-500/15 text-amber-700 dark:text-amber-400" };
  const late = now - new Date(r.created_at).getTime() > LATE_MINUTES * 60_000;
  return late
    ? { label: "❌ ما دخلتش أمارسوفت", tone: "bg-red-500/15 text-red-700 dark:text-red-400" }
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

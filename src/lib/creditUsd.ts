// الديون بالدولار: من 6 ديسمبر 2026 أي بيع بالآجل يتحسب دينه بالدولار بسعر الدولار الموازي يوم البيع.
// الزبون اللي يرجع بعد سنة يدفع بالدولار، ولا بالدينار بسعر الدولار يوم الدفع — فقيمة الدين ما تطيحش مع الدينار.
// هنا: صياغة المبالغ ورسالة الواتساب اللي تبلّغ الزبون. الحساب نفسه في قاعدة البيانات (credit_usd).
import { BRANCH_NAMES } from "@/lib/amarsoft";

export const USD_DEBTS_FROM = "2026-12-06";

export function formatUSD(v: number | null | undefined) {
  return `$${Number(v ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const ld = (v: number) => `${Math.round(v).toLocaleString("en-US")} د.ل`;

export type UsdInvoice = { invoice_no: string; sold_at: string; credit_usd: number; left_usd: number };

/** رسالة جاهزة للزبون: كل فاتورة بالدولار، والباقي عليه، وقدّاش يساوي بالدينار بسعر اليوم. */
export function debtMessage(p: { name: string | null; branchCode: string; invoices: UsdInvoice[]; rate: number | null }) {
  const day = (iso: string) => new Intl.DateTimeFormat("ar-LY", { timeZone: "Africa/Tripoli", day: "numeric", month: "long", year: "numeric" }).format(new Date(iso));
  const left = p.invoices.reduce((t, i) => t + i.left_usd, 0);
  const branch = BRANCH_NAMES[p.branchCode];
  const lines = [
    p.name ? `السلام عليكم ${p.name}،` : "السلام عليكم،",
    `معاكم مخرّم${branch ? ` — فرع ${branch}` : ""}.`,
    "نبلّغوك إن دين البيع بالآجل اللي عليك محسوب بالدولار:",
    ...p.invoices.map((i) => `• فاتورة ${i.invoice_no} (${day(i.sold_at)}): ${formatUSD(i.credit_usd)}`),
    `الباقي عليك: ${formatUSD(left)}`,
  ];
  if (p.rate) lines.push(`بسعر الدولار اليوم (${p.rate} د.ل) يساوي ${ld(left * p.rate)}.`);
  lines.push("تقدر تدفع بالدولار، ولا بالدينار بسعر الدولار يوم الدفع.", "شكراً لثقتك.");
  return lines.join("\n");
}

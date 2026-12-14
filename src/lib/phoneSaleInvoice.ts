// شكل فاتورة البيعة للطباعة: من فاتورة أمارسوفت الرسمية لو انربطت، ولا من تسجيل التلفون (نسخة مبدئية).
import type { PayRow, PhoneSaleRow } from "@/lib/phoneSale";

export type AmarsoftInvoice = {
  invoice_no: string; invoice_date: string | null; invoice_time: string | null; net_dirhams: number | null;
  items: { tag?: string | null; desc?: string | null; grams?: number | null; purity?: number | null; amount_dirhams?: number | null }[] | null;
  details: { gross_dirhams?: number | null; discount_dirhams?: number | null; payments?: { account: string; amount_dirhams: number }[] | null } | null;
};

export type InvoiceLine = { tag: string | null; desc: string | null; karat: string | null; grams: number | null; amount: number | null };
export type InvoiceView = {
  official: boolean; invoiceNo: string | null; date: string | null;
  lines: InvoiceLine[]; gross: number | null; discount: number; net: number | null; payments: PayRow[]; credit: number;
};

const karatOf = (purity: number | null | undefined) => (purity ? String(Math.round(Number(purity) * 24)) : null);

/** الدفع من التسجيل: مقسوم كيف هو، آجل = مقدّم نقداً + الباقي آجل، وغير هكي سطر واحد. */
export function salePayments(s: Pick<PhoneSaleRow, "payment" | "agreed_dirhams" | "paid_dirhams"> & { payments?: PayRow[] | null }): PayRow[] {
  if (s.payments?.length) return s.payments;
  if (s.agreed_dirhams == null) return [];
  const acc = { cash: "CASH", transfer: "BANK", card: "C", credit: "SELL", split: "CASH" }[s.payment] as PayRow["account"];
  if (s.payment === "credit" && (s.paid_dirhams ?? 0) > 0) {
    return [{ account: "CASH", dirhams: s.paid_dirhams as number }, { account: "SELL", dirhams: s.agreed_dirhams - (s.paid_dirhams as number) }];
  }
  return [{ account: acc, dirhams: s.agreed_dirhams }];
}

export function invoiceView(sale: PhoneSaleRow & { payments?: PayRow[] | null }, inv: AmarsoftInvoice | null): InvoiceView {
  if (inv) {
    const pays = (inv.details?.payments ?? []).map((p) => ({ account: p.account as PayRow["account"], dirhams: Number(p.amount_dirhams) }));
    const credit = pays.filter((p) => ["SELL", "CRE", "CREDIT"].includes(String(p.account).toUpperCase())).reduce((a, p) => a + p.dirhams, 0);
    return {
      official: true, invoiceNo: inv.invoice_no, date: [inv.invoice_date, inv.invoice_time?.slice(0, 5)].filter(Boolean).join(" "),
      lines: (inv.items ?? []).map((it) => ({
        tag: it.tag ?? null, desc: it.desc ?? null, karat: karatOf(it.purity), grams: it.grams ?? null, amount: it.amount_dirhams ?? null,
      })),
      gross: inv.details?.gross_dirhams ?? inv.net_dirhams, discount: Number(inv.details?.discount_dirhams ?? 0), net: inv.net_dirhams,
      payments: pays, credit,
    };
  }
  const pays = salePayments(sale);
  return {
    official: false, invoiceNo: null, date: null,
    lines: sale.items.map((it) => ({ tag: it.tag ?? (it.code || null), desc: it.type_name ?? (it.karat && !/^\d+$/.test(it.tag ?? it.code ?? "") ? `ذهب مشكل عيار ${it.karat}` : null), karat: it.karat ?? null, grams: it.grams ?? null, amount: it.price_dirhams ?? null })),
    gross: sale.gross_dirhams ?? sale.agreed_dirhams, discount: Math.max(0, (sale.gross_dirhams ?? 0) - (sale.agreed_dirhams ?? 0)),
    net: sale.agreed_dirhams, payments: pays, credit: pays.filter((p) => p.account === "SELL").reduce((a, p) => a + p.dirhams, 0),
  };
}

/** رابط واتساب للزبون (رقم ليبي → 2189xxxxxxxx) برسالة قصيرة ورابط الفاتورة. بلا رقم: null. */
export function whatsappLink(phone: string | null | undefined, v: InvoiceView, branch: string, url: string): string | null {
  const d = (phone ?? "").replace(/\D/g, "");
  const nine = d.length >= 9 ? d.slice(-9) : null;
  if (!nine || !nine.startsWith("9")) return null;
  const net = v.net == null ? "" : `${Math.round(v.net / 1000).toLocaleString("en-US")} د.ل`;
  const head = v.official ? `فاتورتك رقم ${v.invoiceNo}` : "فاتورتك (نسخة مبدئية)";
  const text = `مجوهرات مخرّم — ${branch}\n${head}\nالصافي: ${net}\n${url}`;
  return `https://wa.me/218${nine}?text=${encodeURIComponent(text)}`;
}

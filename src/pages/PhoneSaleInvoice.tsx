// فاتورة البيعة للطباعة من التلفون ولا تنبعت للزبون واتساب.
// لو البيعة انربطت بفاتورة أمارسوفت: الأرقام من الفاتورة الرسمية (رقمها وتاريخها وسطورها ودفعها).
// لو لسه: من تسجيل التلفون، ومكتوب عليها «نسخة مبدئية — مش فاتورة رسمية».
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { ArrowRight, Loader2, MessageCircle, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { sb, BRANCH_NAMES, formatTripoli } from "@/lib/amarsoft";
import { ACCOUNTS, type PayRow, type PhoneSaleRow } from "@/lib/phoneSale";
import { invoiceView, whatsappLink, type AmarsoftInvoice } from "@/lib/phoneSaleInvoice";

type Payload = { sale: PhoneSaleRow & { payments: PayRow[] | null }; seller: string | null; sman_name: string | null; invoice: AmarsoftInvoice | null };

const ld = (d: number | null | undefined) =>
  d == null ? "—" : `${(Number(d) / 1000).toLocaleString("en-US", { minimumFractionDigits: 3, maximumFractionDigits: 3 })} د.ل`;
const accountLabel = (a: string) => ACCOUNTS.find((x) => x.key === a)?.label ?? a;

export default function PhoneSaleInvoice() {
  const { id } = useParams<{ id: string }>();
  const q = useQuery({
    queryKey: ["phone-sale-invoice", id],
    enabled: !!id,
    refetchInterval: (s) => ((s.state.data as Payload | null | undefined)?.invoice ? false : 20_000),
    queryFn: async () => {
      const { data, error } = await sb.rpc("phone_sale_invoice", { p_id: id });
      if (error) throw error;
      return (data ?? null) as Payload | null;
    },
  });
  if (q.isLoading) return <Loader2 className="mx-auto mt-10 size-6 animate-spin text-muted-foreground" />;
  if (q.isError || !q.data) return <Card className="mx-auto max-w-md p-4 text-sm">ما لقيتش البيعة هذي، ولا ما عندكش صلاحية تشوفها.</Card>;

  const v = invoiceView(q.data.sale, q.data.invoice);
  const branch = BRANCH_NAMES[q.data.sale.branch_code] ?? q.data.sale.branch_code;
  const wa = whatsappLink(q.data.sale.customer_phone, v, branch, window.location.href);
  return (
    <div className="mx-auto max-w-xl space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Button asChild variant="ghost" size="sm"><Link to="/phone-sale"><ArrowRight className="ml-1 size-4" /> بيع من التلفون</Link></Button>
        <div className="flex gap-2">
          {wa && <Button asChild variant="outline"><a href={wa} target="_blank" rel="noreferrer"><MessageCircle className="ml-2 size-4" /> ابعت للزبون واتساب</a></Button>}
          <Button onClick={() => window.print()}><Printer className="ml-2 size-4" /> اطبع</Button>
        </div>
      </div>

      <div id="invoice-print" dir="rtl" className="space-y-3 rounded-lg border bg-white p-4 text-black print:border-0 print:p-0" data-testid="invoice">
        <div className="text-center">
          <p className="text-lg font-bold">مجوهرات مخرّم — {branch}</p>
          {v.official
            ? <p className="text-sm">فاتورة بيع رقم <b>{v.invoiceNo}</b> · {v.date}</p>
            : <p className="rounded bg-amber-100 px-2 py-1 text-sm font-bold text-amber-900">نسخة مبدئية — مش فاتورة رسمية (الفاتورة لسه ما وصلتش من أمارسوفت)</p>}
        </div>
        <div className="grid grid-cols-2 gap-x-3 text-sm">
          <p>الزبون: <b>{q.data.sale.customer_name ?? "—"}</b></p>
          <p dir="ltr" className="text-left">{q.data.sale.customer_phone ?? ""}</p>
          <p>البياع: <b>{q.data.sman_name ?? q.data.seller ?? "—"}</b></p>
          <p className="text-left text-xs text-gray-600">{formatTripoli(q.data.sale.created_at)}</p>
        </div>
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-y text-xs text-gray-600">
              <th className="py-1 text-start">الباركود</th><th className="text-start">الصنف</th><th>جم</th><th className="text-end">السعر</th>
            </tr>
          </thead>
          <tbody>
            {v.lines.map((l, i) => (
              <tr key={i} className="border-b">
                <td className="py-1 font-mono" dir="ltr">{l.tag ?? "—"}</td>
                <td>{[l.desc, l.karat ? `${l.karat}K` : null].filter(Boolean).join(" · ")}</td>
                <td className="text-center tabular-nums">{l.grams ?? "—"}</td>
                <td className="text-end tabular-nums">{ld(l.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="space-y-0.5 text-sm">
          <p className="flex justify-between"><span>المجموع</span><span className="tabular-nums">{ld(v.gross)}</span></p>
          {v.discount > 0 && <p className="flex justify-between"><span>الخصم</span><span className="tabular-nums">− {ld(v.discount)}</span></p>}
          <p className="flex justify-between border-t pt-1 text-base font-bold"><span>الصافي</span><span className="tabular-nums">{ld(v.net)}</span></p>
          {v.payments.map((p, i) => (
            <p key={i} className="flex justify-between text-xs"><span>{accountLabel(p.account)}</span><span className="tabular-nums">{ld(p.dirhams)}</span></p>
          ))}
          {v.credit > 0 && <p className="flex justify-between text-xs font-bold"><span>الباقي دين على الزبون</span><span className="tabular-nums">{ld(v.credit)}</span></p>}
        </div>
        <p className="text-center text-xs text-gray-600">شكراً لثقتكم</p>
      </div>
      <style>{`@media print {
        @page { size: auto; margin: 6mm; }
        body * { visibility: hidden; }
        #invoice-print, #invoice-print * { visibility: visible; }
        #invoice-print { position: absolute; inset: 0; max-width: 148mm; margin: 0 auto; font-size: 12px; }
      }`}</style>
    </div>
  );
}

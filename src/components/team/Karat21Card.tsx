// عيار 21 لحاله: حي الأندلس والجرابة بس عندهم منه، فيتقارنوا ببعض هنا، وبرا نقاط الفروع والموظفين والجوايز.
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { addMonths, format, parseISO } from "date-fns";
import { daysToRange, sb } from "@/lib/amarsoft";
import { board21, type K21Row, type K21Sum } from "@/lib/karat21";

const f = (v: number, d = 0) => v.toLocaleString("en-US", { maximumFractionDigits: d });
const line = (s: K21Sum) => (s.invoices ? `${f(s.grams, 1)} جم · ${s.invoices} فاتورة · ${f(s.amount)} د.ل · الجرام ${f(s.perGram ?? 0)}` : "ما باعش");

export default function Karat21Card({ from, to, branchName }: { from: string; to: string; branchName: (code: string) => string }) {
  const q = useQuery({
    queryKey: ["karat21", from, to],
    queryFn: async () => {
      const r = daysToRange(format(addMonths(parseISO(from), -12), "yyyy-MM-dd"), to);
      const { data, error } = await sb.rpc("karat21_sales", { p_start: r.start, p_end: r.end });
      if (error) throw error;
      return ((data ?? []) as K21Row[]).map((x) => ({ ...x, grams: Number(x.grams), pieces: Number(x.pieces), amount_lyd: Number(x.amount_lyd) }));
    },
  });
  return (
    <Card className="min-w-0 space-y-2 p-3 print:break-inside-avoid print:shadow-none">
      <h3 className="font-bold">عيار 21 — لحاله</h3>
      <p className="text-xs text-muted-foreground">
        موجود في حي الأندلس والجرابة بس، فوزنه ما يدخلش في النقاط ولا الجوايز ولا ترتيب الفروع والموظفين. هنا يتقارنوا ببعض. اضغط على الفرع تشوف البائعين وفواتيرهم.
      </p>
      {q.isLoading ? <Loader2 className="mx-auto size-5 animate-spin text-primary" />
        : q.isError ? <p className="text-sm text-red-600">ما قدرناش نجيبوا أرقام عيار 21. حدّث الصفحة.</p>
        : board21(q.data ?? [], from).map((b) => (
          <details key={b.code} className="rounded-lg border px-3 py-2">
            <summary className="cursor-pointer text-sm">
              <b>{branchName(b.code)}</b>
              <span className="block text-xs">الفترة هذي: {line(b.now)}</span>
              <span className="block text-xs text-muted-foreground">مع 12 شهر قبلها: {line(b.year)}</span>
            </summary>
            <div className="mt-2 space-y-2">
              {!b.sellers.length && <p className="text-xs text-muted-foreground">ما فيش فواتير عيار 21.</p>}
              {b.sellers.map((s) => (
                <details key={s.sman} className="rounded-md bg-muted/40 px-2 py-1.5 text-xs">
                  <summary className="cursor-pointer">
                    <b>{s.name}</b> — {line(s.now)}
                    <span className="block text-muted-foreground">مع 12 شهر قبلها: {line(s.year)}</span>
                  </summary>
                  <ul className="mt-1 divide-y">
                    {s.rows.map((r) => (
                      <li key={`${r.invoice_no}|${r.invoice_date}`} className="py-1">
                        <b>فاتورة {r.invoice_no}</b> · {r.invoice_date} · {f(r.grams, 1)} جم · {f(r.amount_lyd)} د.ل
                        {r.items && <span className="block text-muted-foreground">{r.items}</span>}
                      </li>
                    ))}
                  </ul>
                </details>
              ))}
            </div>
          </details>
        ))}
    </Card>
  );
}

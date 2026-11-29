// خانة «البطاقات الجديدة»: كل بطاقة انصنعت، فيها فاتورة بيع لنفس الرقم ولا لا، ومين صنعها.
// البطاقة لازم تنصنع للزبون وهو يشري — بطاقة بلا فاتورة يعني ما فيش شراء (ولا الرقم غلط في الفاتورة).
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Loader2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import MonthPicker from "@/components/MonthPicker";
import { sb, branchLabel, daysToRange, periodDays, tripoliToday, addDays, type Period } from "@/lib/amarsoft";

type Row = {
  customer_id: string; full_name: string; phone9: string | null; created_at: string; branch_code: string | null;
  via_app: boolean; issued_by_name: string | null; installed: boolean;
  invoice_no: string | null; invoice_at: string | null; invoice_branch: string | null; invoice_seller: string | null; similar_cards: number;
};
const when = (iso: string) => new Intl.DateTimeFormat("ar-LY", { timeZone: "Africa/Tripoli", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(iso));
const tripoliHour = (iso: string) => Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Tripoli", hour: "2-digit", hour12: false }).format(new Date(iso)));
/** برّا وقت الدوام: قبل 9 الصبح ولا بعد 10 الليل — غالباً انصنعت من برّا المحل. */
const afterHours = (iso: string) => { const h = tripoliHour(iso); return h < 9 || h >= 22; };

export default function LoyaltyCardsAudit() {
  const [period, setPeriod] = useState<Period | "30">("30");
  const [only, setOnly] = useState<"none" | "all">("none");
  const range = useMemo(() => {
    const r = period === "30" ? { from: addDays(tripoliToday(), -29), to: tripoliToday() } : periodDays(period);
    return daysToRange(r.from, r.to);
  }, [period]);
  const { data, isLoading, error } = useQuery({
    queryKey: ["loyalty-cards-audit", range.start],
    queryFn: async () => {
      const { data, error } = await sb.rpc("loyalty_cards_audit", { p_start: range.start, p_end: range.end });
      if (error) throw error;
      return (data ?? []) as Row[];
    },
  });
  const all = data ?? [];
  const noInv = all.filter((r) => !r.invoice_no);
  const list = only === "none" ? noInv : all;
  const byCreator = useMemo(() => {
    const m = new Map<string, { made: number; noInv: number }>();
    for (const r of all) {
      const k = r.via_app ? `من التطبيق: ${r.issued_by_name ?? "؟"}` : "من MSTRMND مباشرة";
      const x = m.get(k) ?? { made: 0, noInv: 0 }; x.made++; if (!r.invoice_no) x.noInv++; m.set(k, x);
    }
    return [...m.entries()].sort((a, b) => b[1].made - a[1].made);
  }, [all]);

  return (
    <div className="space-y-3">
      <div className="flex gap-1.5">
        <Button size="sm" variant={period === "30" ? "default" : "outline"} onClick={() => setPeriod("30")}>آخر 30 يوم</Button>
      </div>
      <MonthPicker value={period} onChange={setPeriod} />

      {isLoading ? <div className="flex justify-center py-12"><Loader2 className="size-6 animate-spin text-primary" /></div>
        : error ? <Card className="p-4 text-sm text-destructive">ما قدرناش نجيبو البطاقات.</Card> : (
        <>
          <Card className="p-3 space-y-1 text-sm">
            <p>انصنعت <b>{all.length}</b> بطاقة — <b className="text-red-600">{noInv.length}</b> منهم ما فيش فاتورة بيع لنفس الرقم.</p>
            {byCreator.map(([k, v]) => <p key={k} className="text-xs text-muted-foreground">{k}: {v.made} بطاقة، {v.noInv} بلا فاتورة</p>)}
            <p className="text-[11px] text-muted-foreground">
              البطاقات اللي انصنعت من MSTRMND مباشرة ما يتسجّلش مين صنعها. باش نعرفوا كل مرة مين صنع البطاقة: الموظفين يصنعوها من التطبيق
              («بطاقة جديدة»)، وكل واحد بحسابه — مش بحساب مشترك زي «Staff».
            </p>
          </Card>
          <div className="grid grid-cols-2 gap-1.5">
            <Button size="sm" variant={only === "none" ? "default" : "outline"} onClick={() => setOnly("none")}>بلا فاتورة ({noInv.length})</Button>
            <Button size="sm" variant={only === "all" ? "default" : "outline"} onClick={() => setOnly("all")}>كل البطاقات ({all.length})</Button>
          </div>
          <Card className="divide-y">
            {!list.length && <p className="p-4 text-center text-sm text-muted-foreground">ما فيش.</p>}
            {list.map((r) => {
              const flags = [
                !r.invoice_no && "ما فيش فاتورة",
                afterHours(r.created_at) && "انصنعت برّا وقت الدوام",
                r.similar_cards > 0 && `فيه ${r.similar_cards} بطاقة ثانية بنفس الاسم`,
                r.via_app && /^staff$/i.test(r.issued_by_name ?? "") && "بحساب مشترك",
              ].filter(Boolean) as string[];
              return (
                <div key={r.customer_id} className="p-2 text-sm space-y-0.5">
                  <div className="flex justify-between gap-2">
                    <p className="font-semibold truncate">{r.full_name}</p>
                    <span className="shrink-0 text-xs text-muted-foreground">{when(r.created_at)}</span>
                  </div>
                  <p className="text-xs text-muted-foreground" dir="ltr">{r.phone9 ? `0${r.phone9}` : "بلا رقم"}</p>
                  <p className="text-xs">
                    صنعها: <b>{r.via_app ? `${r.issued_by_name ?? "؟"} (من التطبيق)` : "من MSTRMND مباشرة — ما نعرفوش مين"}</b> · {branchLabel(r.branch_code)}
                    {!r.installed && <span className="text-muted-foreground"> · مش مركّبة</span>}
                  </p>
                  {r.invoice_no
                    ? <p className="text-xs text-emerald-700">فاتورة {r.invoice_no} · {branchLabel(r.invoice_branch)} · {r.invoice_seller ?? "—"} · {when(r.invoice_at!)}</p>
                    : null}
                  {!!flags.length && (
                    <p className="flex flex-wrap items-center gap-1 text-[11px] text-red-600"><AlertTriangle className="size-3.5" />{flags.join(" · ")}</p>
                  )}
                </div>
              );
            })}
          </Card>
        </>
      )}
    </div>
  );
}

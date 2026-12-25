// «الفايدة من البطاقة» في الولاء ← المتابعة: مين رجع يشري بعد ما خذا البطاقة، لأنهي فرع، بكم، وكم كلّفنا الخصم.
// «رجع» = شرى في يوم بعد يوم البطاقة (شرية يوم البطاقة ما تنحسبش، لأنه كان شاري أصلاً). كل فرع ينفتح على زباينه وشرياتهم.
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, Loader2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { sb, branchLabel, periodDays, daysToRange, type MonthPeriod } from "@/lib/amarsoft";

type Buy = {
  cid: number | string; name: string | null; phone9: string; card_at: string; card_branch: string | null; invoice_id: number; branch_code: string;
  invoice_no: string; sold_at: string; ld: number; grams: number; disc: number; max_disc: number;
};
type Benefit = { members: number; rows: Buy[]; sales: Record<string, number>; compare: { member: boolean; n: number; again: number }[] };

const n0 = (n: number) => Math.round(n).toLocaleString("en-US");
const ld = (n: number) => `${n0(n)} د.ل`;
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);
const day = (iso: string) => new Date(iso).toLocaleDateString("ar-LY", { timeZone: "Africa/Tripoli", day: "numeric", month: "short", year: "numeric" });

function totals(rows: Buy[]) {
  const sum = (f: (r: Buy) => number) => rows.reduce((s, r) => s + Number(f(r) ?? 0), 0);
  return { people: new Set(rows.map((r) => r.cid)).size, buys: rows.length, ld: sum((r) => r.ld), grams: sum((r) => r.grams), disc: sum((r) => r.disc), max: sum((r) => r.max_disc) };
}

export default function LoyaltyBenefit({ days }: { days: number | MonthPeriod }) {
  const [open, setOpen] = useState<string | null>(null);
  const { data, isLoading, error } = useQuery({
    queryKey: ["loyalty-benefit", days],
    queryFn: async () => {
      const end = new Date();
      const span = typeof days === "number" ? { start: new Date(end.getTime() - days * 86_400_000).toISOString(), end: end.toISOString() }
        : (() => { const r = periodDays(days); return daysToRange(r.from, r.to); })();
      const { data, error } = await sb.rpc("loyalty_benefit", { p_start: span.start, p_end: span.end });
      if (error) throw error;
      return data as Benefit | null;
    },
  });
  const { all, branches } = useMemo(() => {
    const rows = data?.rows ?? [];
    const codes = [...new Set(rows.map((r) => r.branch_code))];
    return {
      all: totals(rows),
      branches: codes.map((code) => { const mine = rows.filter((r) => r.branch_code === code); return { code, rows: mine, ...totals(mine) }; })
        .sort((a, b) => b.ld - a.ld),
    };
  }, [data]);

  if (isLoading) return <Card className="p-6 flex justify-center"><Loader2 className="size-5 animate-spin text-primary" /></Card>;
  if (error) return <Card className="p-3 text-sm text-destructive">تعذّر حساب الفايدة: {(error as Error).message}</Card>;
  if (!data) return null;
  const mostBack = [...branches].sort((a, b) => b.people - a.people || b.buys - a.buys)[0];
  const most = branches[0];
  const mem = data.compare.find((c) => c.member), non = data.compare.find((c) => !c.member);

  return (
    <Card className="p-3 space-y-3 border-primary/40">
      <div>
        <p className="font-bold text-lg">الفايدة من البطاقة</p>
        <p className="text-xs text-muted-foreground">زبون خذا البطاقة ورجع شرى في يوم ثاني. شرية يوم البطاقة ما تنحسبش.</p>
      </div>
      {!all.buys ? <p className="text-sm text-muted-foreground">ما رجعش حد في الفترة هذي.</p> : (
        <>
          <div className="grid grid-cols-2 gap-2">
            <Top title="أكثر فرع رجعوله" branch={mostBack.code} note={`${mostBack.people} زبون · ${mostBack.buys} شرية`} />
            <Top title="أكثر فرع استفاد" branch={most.code} note={ld(most.ld)} />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-center">
            <Box v={`${all.people} من ${data.members}`} k={`زبون رجع (${pct(all.people, data.members)}%)`} />
            <Box v={n0(all.buys)} k="شرية بعد البطاقة" />
            <Box v={ld(all.ld)} k="قيمة الشريات" />
            <Box v={ld(all.ld / all.buys)} k="متوسط الشرية" />
            <Box v={`${n0(all.grams)} جم`} k="الوزن" />
            <Box v={`${pct(all.ld, Object.values(data.sales).reduce((s, v) => s + Number(v), 0))}%`} k="من مبيعات الفروع" />
          </div>
          <div className="rounded-lg bg-muted/40 p-2 text-sm space-y-1">
            <Line k="قيمة الشريات" v={ld(all.ld)} />
            <Line k="الخصم المسجّل في الفواتير" v={ld(all.disc)} />
            <Line k="أقصى خصم لو انعطى كامل" v={ld(all.max)} />
            <Line k="الباقي بعد أقصى خصم" v={ld(all.ld - Math.max(all.max, all.disc))} bold />
            <p className="text-[11px] text-muted-foreground">هذي مبيعات مش ربح: ثمن الذهب داخل فيها.</p>
          </div>
          <div className="space-y-1.5">
            <p className="font-bold text-sm">كل فرع (اضغط تشوف مين رجع)</p>
            {branches.map((b, i) => (
              <div key={b.code} className="rounded-lg bg-muted/40">
                <button className="w-full p-2 text-right" aria-expanded={open === b.code} onClick={() => setOpen(open === b.code ? null : b.code)}>
                  <div className="flex items-center justify-between gap-2 text-sm font-bold">
                    <span>{i + 1}. {branchLabel(b.code)}</span>
                    <span className="flex items-center gap-1 tabular-nums">{ld(b.ld)}<ChevronDown className={`size-4 transition-transform ${open === b.code ? "rotate-180" : ""}`} /></span>
                  </div>
                  <div className="mt-1 h-1.5 rounded-full bg-muted overflow-hidden"><div className="h-full bg-primary" style={{ width: `${pct(b.ld, most.ld)}%` }} /></div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {b.people} زبون رجع · {b.buys} شرية · {n0(b.grams)} جم · {pct(b.ld, Number(data.sales[b.code] ?? 0))}% من مبيعات الفرع
                  </p>
                </button>
                {open === b.code && (
                  <div className="px-2 pb-2 space-y-1">
                    {b.rows.map((r) => (
                      <Link key={r.invoice_id} to={`/shops?tab=invoices&q=${r.phone9}`} className="block rounded-md bg-background p-2 text-sm">
                        <div className="flex justify-between gap-2"><span className="font-medium truncate">{r.name || r.phone9}</span><span className="tabular-nums font-bold shrink-0">{ld(r.ld)}</span></div>
                        <p className="text-xs text-muted-foreground">
                          فاتورة #{r.invoice_no} · {day(r.sold_at)} · {Number(r.grams).toLocaleString("en-US", { maximumFractionDigits: 1 })} جم
                          {Number(r.disc) > 0 ? ` · خصم ${ld(r.disc)}` : ""}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          البطاقة من {day(`${r.card_at}T12:00:00Z`)}{r.card_branch && r.card_branch !== r.branch_code ? ` · طلّعها من ${branchLabel(r.card_branch)}` : ""}
                        </p>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            ))}
            <p className="text-[11px] text-muted-foreground">الزبون اللي رجع لفرعين ينحسب في الاثنين، ومرة وحدة في المجموع.</p>
          </div>
        </>
      )}
      {mem && non && (
        <div className="rounded-lg border p-2 text-sm space-y-1">
          <p className="font-bold">البطاقة ترجّع الزبون؟</p>
          <Line k="خذا بطاقة مع أول شرية ورجع" v={`${mem.again} من ${mem.n} (${pct(mem.again, mem.n)}%)`} />
          <Line k="بلا بطاقة ورجع" v={`${non.again} من ${non.n} (${pct(non.again, non.n)}%)`} />
          <p className="text-[11px] text-muted-foreground">زباين أول شرية مسجّلة ليهم من 1 نوفمبر 2026 (مش حسب الفترة فوق). الذهب ما ينشراش كل شهر، فالفرق الحقيقي يبان بعد شهور.</p>
        </div>
      )}
      <p className="text-[11px] text-muted-foreground">ينحسب من رقم الزبون في الفاتورة: اللي رجع وما كتبوش رقمه ما يطلعش هني، فالرقم الحقيقي ممكن أكثر.</p>
    </Card>
  );
}

function Top({ title, branch, note }: { title: string; branch: string; note: string }) {
  return (
    <div className="rounded-lg bg-primary/10 p-2">
      <p className="text-xs text-muted-foreground">{title}</p>
      <p className="font-black">{branchLabel(branch)}</p>
      <p className="text-xs tabular-nums">{note}</p>
    </div>
  );
}
function Box({ v, k }: { v: string; k: string }) {
  return <div className="rounded-lg bg-muted/40 py-1.5 px-1"><p className="font-black tabular-nums">{v}</p><p className="text-[11px] text-muted-foreground">{k}</p></div>;
}
function Line({ k, v, bold }: { k: string; v: string; bold?: boolean }) {
  return <div className={`flex justify-between gap-2 ${bold ? "font-bold" : ""}`}><span className={bold ? "" : "text-muted-foreground"}>{k}</span><span className="tabular-nums shrink-0">{v}</span></div>;
}

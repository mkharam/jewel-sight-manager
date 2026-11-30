// «أوقات البيع»: شهر بشهر — كل يوم × ساعة، ومجموع كل ساعة وكل يوم، ومقارنة بالشهر اللي قبله.
// يوريك امتى المحل يبيع، امتى فاضي (باش تنظّم الدوام والاستراحات)، وهل الذروة تحرّكت من شهر لشهر.
// الساعات تنحسب بس من الفواتير اللي تسجّلت في أمارسوفت وقت البيع: فروع يكتبوا على ورق ويسجّلوا بعدين، ووقت
// الفاتورة عندهم وقت التسجيل (الجرابة كانت «ذروتها» الساعة 3 — وقت ما يسجّلوا ورا بعض). الأيام والمجموع من كل الفواتير
// (التاريخ تاريخ الورقة، صحيح).
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { sb, daysToRange, tripoliToday } from "@/lib/amarsoft";

type Cell = { dow: number; hour: number; invoices: number; grams: number };
const DAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const ORDER = [6, 0, 1, 2, 3, 4, 5]; // السبت أولاً
const MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
const hl = (h: number) => `${((h + 11) % 12) + 1}${h < 12 ? "ص" : "م"}`;
const mLabel = (m: string) => `${MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
const shiftM = (m: string, n: number) => { const d = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7) - 1 + n, 1)); return d.toISOString().slice(0, 7); };
const lastDay = (m: string) => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).getUTCDate();
/** كم مرة جا كل يوم من أيام الأسبوع في الشهر (لين اليوم لو الشهر الحالي) — باش المتوسط يكون عادل. */
function dayCounts(m: string, today: string) {
  const out = Array(7).fill(0);
  for (let d = 1; d <= lastDay(m); d++) {
    const ymd = `${m}-${String(d).padStart(2, "0")}`;
    if (ymd > today) break;
    out[new Date(`${ymd}T12:00:00Z`).getUTCDay()]++;
  }
  return out;
}
const pctCh = (a: number, b: number) => (b ? Math.round(((a - b) / b) * 100) : null);

async function fetchMonth(m: string, branch: string | null, realOnly: boolean) {
  const to = `${m}-${String(lastDay(m)).padStart(2, "0")}`;
  const r = daysToRange(`${m}-01`, to);
  const { data, error } = await sb.rpc("amarsoft_sales_heatmap", { p_start: r.start, p_end: r.end, p_branch: branch, p_real_only: realOnly });
  if (error) throw error;
  return ((data ?? []) as Cell[]).map((c) => ({ ...c, invoices: Number(c.invoices), grams: Number(c.grams) }));
}

export default function SalesHours({ branch }: { branch: string | null }) {
  const today = tripoliToday();
  const thisM = today.slice(0, 7);
  const [month, setMonth] = useState(thisM);
  const [metric, setMetric] = useState<"invoices" | "grams">("invoices");
  const months = useMemo(() => Array.from({ length: 12 }, (_, i) => shiftM(thisM, -i)), [thisM]);
  // «real»: الفواتير اللي وقتها حقيقي (للساعات). «all»: كلهن (للمجموع والأيام).
  const cur = useQuery({ queryKey: ["sales-hours", month, branch, "real"], queryFn: () => fetchMonth(month, branch, true) });
  const prev = useQuery({ queryKey: ["sales-hours", shiftM(month, -1), branch, "real"], queryFn: () => fetchMonth(shiftM(month, -1), branch, true) });
  const curAll = useQuery({ queryKey: ["sales-hours", month, branch, "all"], queryFn: () => fetchMonth(month, branch, false) });
  const prevAll = useQuery({ queryKey: ["sales-hours", shiftM(month, -1), branch, "all"], queryFn: () => fetchMonth(shiftM(month, -1), branch, false) });

  const v = useMemo(() => {
    const all = curAll.data ?? [];
    if (!all.length) return null;
    const rows = cur.data ?? [];
    const val = (c: Cell) => (metric === "invoices" ? c.invoices : c.grams);
    const hours = [...new Set([...rows, ...(prev.data ?? [])].map((r) => r.hour))].sort((a, b) => ((a + 18) % 24) - ((b + 18) % 24));
    const max = Math.max(1, ...rows.map(val));
    const total = all.reduce((a, r) => a + val(r), 0);
    const ptotal = (prevAll.data ?? []).reduce((a, r) => a + val(r), 0);
    const htotal = rows.reduce((a, r) => a + val(r), 0);
    const realN = rows.reduce((a, r) => a + r.invoices, 0);
    const allN = all.reduce((a, r) => a + r.invoices, 0);
    const cnt = dayCounts(month, today);
    const sum = (xs: Cell[], f: (c: Cell) => boolean) => xs.filter(f).reduce((a, r) => a + val(r), 0);
    const byHour = hours.map((h) => ({ h, n: sum(rows, (r) => r.hour === h), p: sum(prev.data ?? [], (r) => r.hour === h) }));
    const byDay = ORDER.map((d) => ({ d, n: sum(all, (r) => r.dow === d), days: cnt[d], p: sum(prevAll.data ?? [], (r) => r.dow === d) }));
    const top = [...byHour].sort((a, b) => b.n - a.n);
    const busy = top.slice(0, 3).filter((x) => x.n > 0).map((x) => x.h).sort((a, b) => a - b);
    // الساعات الضعيفة: فيها بيع لكن أقل من 5% من مجموع الفواتير اللي وقتها معروف.
    const quiet = byHour.filter((x) => x.n > 0 && x.n / htotal < 0.05).map((x) => x.h);
    const bestDay = [...byDay].filter((x) => x.days).sort((a, b) => b.n / b.days - a.n / a.days)[0];
    const worstDay = [...byDay].filter((x) => x.days).sort((a, b) => a.n / a.days - b.n / b.days)[0];
    const pTop = [...byHour].sort((a, b) => b.p - a.p)[0];
    return { rows, hours, max, total, ptotal, htotal, realN, allN, byHour, byDay, busy, quiet, bestDay, worstDay, pTop, val };
  }, [cur.data, prev.data, curAll.data, prevAll.data, metric, month, today]);

  const unit = metric === "invoices" ? "فاتورة" : "جم";
  const f = (n: number) => (metric === "grams" ? n.toFixed(0) : String(n));

  return (
    <div className="space-y-3">
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {months.map((m) => (
          <Button key={m} size="sm" variant={month === m ? "default" : "outline"} className="shrink-0" onClick={() => setMonth(m)}>{mLabel(m)}</Button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        <Button size="sm" variant={metric === "invoices" ? "default" : "outline"} onClick={() => setMetric("invoices")}>عدد الفواتير</Button>
        <Button size="sm" variant={metric === "grams" ? "default" : "outline"} onClick={() => setMetric("grams")}>الوزن (جرام)</Button>
      </div>

      {cur.isLoading || curAll.isLoading ? <div className="flex justify-center py-16"><Loader2 className="size-6 animate-spin text-primary" /></div>
        : !v ? <Card className="p-6 text-center text-sm text-muted-foreground">ما فيش مبيعات في {mLabel(month)}.</Card> : (
        <>
          <Card className="p-3 space-y-1 text-sm">
            <p><b>{mLabel(month)}</b>: {f(v.total)} {unit}
              {v.ptotal > 0 && (() => { const c = pctCh(v.total, v.ptotal)!; return <span className={c >= 0 ? "text-emerald-600" : "text-red-600"}> ({c >= 0 ? "+" : ""}{c}% على {mLabel(shiftM(month, -1))})</span>; })()}
            </p>
            {v.realN >= 5 && !!v.busy.length && (
              <p>الذروة: <b>{v.busy.map(hl).join("، ")}</b>
                {v.pTop?.p > 0 && v.pTop.h !== [...v.byHour].sort((a, b) => b.n - a.n)[0].h && <span className="text-muted-foreground"> — الشهر اللي فات كانت {hl(v.pTop.h)}</span>}
              </p>
            )}
            {v.bestDay && <p>أحسن يوم: <b>{DAYS[v.bestDay.d]}</b> ({f(Math.round(v.bestDay.n / v.bestDay.days))} {unit} في اليوم) · أضعف يوم: <b>{DAYS[v.worstDay.d]}</b> ({f(Math.round(v.worstDay.n / v.worstDay.days))})</p>}
            {v.realN >= 5 && !!v.quiet.length && <p className="text-muted-foreground">ساعات فاضية تقريباً (أقل من 5%): {v.quiet.map(hl).join("، ")} — وقت مناسب للاستراحة ولا الجرد.</p>}
          </Card>

          {/* قداش من الفواتير وقتها حقيقي — الباقي تسجّل بعدين ووقته وقت التسجيل مش وقت البيع. */}
          {v.realN < v.allN && (
            <Card className={`p-3 text-[12px] ${v.realN / v.allN < 0.5 ? "border-amber-300 bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200" : ""}`}>
              الساعات محسوبة من <b>{v.realN}</b> فاتورة تسجّلت في أمارسوفت وقت البيع وانطبعت للزبون، من أصل <b>{v.allN}</b>.
              الباقي ({v.allN - v.realN}) تسجّل بعد ما مشى الزبون (من الورق — في يوم بعده ولا نفس اليوم من غير طباعة)، فوقته وقت التسجيل مش وقت البيع — ما دخلش في الساعات.
              {v.realN / v.allN < 0.5 && <> <b>أوقات {branch ? "الفرع هذا" : "الفروع"} مش دقيقة</b> لين يسجّلوا الفواتير وقت البيع.</>}
              {" "}<Link to="/shops?tab=entry" className="text-primary underline">التسجيل في أمارسوفت</Link>
            </Card>
          )}

          {v.realN === 0 ? (
            <Card className="p-4 text-center text-sm text-muted-foreground">ولا فاتورة تسجّلت وقت البيع في {mLabel(month)} — ما نقدروش نعرفوا الساعات.</Card>
          ) : (<>
          <Card className="p-3 space-y-2">
            <p className="font-bold text-sm">يوم × ساعة</p>
            <div className="overflow-x-auto">
              <table className="text-[10px] tabular-nums border-separate border-spacing-0.5">
                <thead><tr><th />{v.hours.map((h) => <th key={h} className="font-normal text-muted-foreground px-0.5">{hl(h)}</th>)}</tr></thead>
                <tbody>
                  {ORDER.map((d) => (
                    <tr key={d}>
                      <td className="pl-1 whitespace-nowrap text-muted-foreground">{DAYS[d]}</td>
                      {v.hours.map((h) => {
                        const c = v.rows.find((r) => r.dow === d && r.hour === h); const n = c ? v.val(c) : 0;
                        return (
                          <td key={h} title={c ? `${c.invoices} فاتورة · ${c.grams.toFixed(1)} جم` : ""} className="size-7 rounded text-center"
                            style={{ background: n ? `hsl(43 80% ${92 - (n / v.max) * 55}%)` : "hsl(var(--muted))", color: n / v.max > 0.6 ? "white" : undefined }}>
                            {n ? f(n) : ""}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card className="p-3 space-y-1.5">
            <p className="font-bold text-sm">كل ساعة <span className="font-normal text-xs text-muted-foreground">— ومقارنة بالشهر اللي فات</span></p>
            {v.byHour.map((x) => {
              const c = pctCh(x.n, x.p);
              return (
                <div key={x.h} className="flex items-center gap-2 text-xs">
                  <span className="w-9 shrink-0 text-muted-foreground">{hl(x.h)}</span>
                  <div className="h-2.5 flex-1 rounded-full bg-muted overflow-hidden"><div className="h-full bg-primary" style={{ width: `${(x.n / Math.max(...v.byHour.map((y) => y.n), 1)) * 100}%` }} /></div>
                  <span className="w-24 shrink-0 text-left tabular-nums">{f(x.n)} · {v.htotal ? Math.round((x.n / v.htotal) * 100) : 0}%</span>
                  <span className={`w-10 shrink-0 text-left tabular-nums ${c === null ? "" : c >= 0 ? "text-emerald-600" : "text-red-600"}`}>{c === null ? "" : `${c >= 0 ? "+" : ""}${c}%`}</span>
                </div>
              );
            })}
          </Card>

          </>)}

          <Card className="p-3 space-y-1.5">
            <p className="font-bold text-sm">كل يوم من الأسبوع <span className="font-normal text-xs text-muted-foreground">— المتوسط لليوم الواحد</span></p>
            {v.byDay.map((x) => {
              const avg = x.days ? x.n / x.days : 0;
              const maxAvg = Math.max(...v.byDay.map((y) => (y.days ? y.n / y.days : 0)), 1);
              return (
                <div key={x.d} className="flex items-center gap-2 text-xs">
                  <span className="w-14 shrink-0 text-muted-foreground">{DAYS[x.d]}</span>
                  <div className="h-2.5 flex-1 rounded-full bg-muted overflow-hidden"><div className="h-full bg-primary" style={{ width: `${(avg / maxAvg) * 100}%` }} /></div>
                  <span className="w-28 shrink-0 text-left tabular-nums">{f(Math.round(avg))} في اليوم · {x.days} مرة</span>
                </div>
              );
            })}
          </Card>
          <p className="text-[11px] text-muted-foreground">الساعات من الفواتير اللي تسجّلت وانطبعت وقت البيع بس (توقيت ليبيا). الأيام من كل الفواتير. اختار فرع من فوق باش تشوف أوقاته لحاله.</p>
        </>
      )}
    </div>
  );
}

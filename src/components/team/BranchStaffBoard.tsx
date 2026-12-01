// «ترتيب الفروع»: كل فرع بنقاطه وأرقامه، وتحته موظفينه بنقاطهم وأرقامهم — في صفحة وحدة، وتقدر ترتّب بأي حاجة
// (النقاط، الوزن، القيمة، الربح، السعر، تسجيل الزبون، الولاء، التسجيل في وقته، الملاحظات).
//  • نقاط الفرع: ترتيبه بين الفروع في نفس مقاييس «أرقام البائعين» وبنفس الأوزان (الأحسن 100، الأضعف 0).
//  • نقاط الموظف: ترتيبه بين كل البائعين في كل الفروع (نفس «أرقام البائعين»).
//  • الضغط على موظف يفتح كرته الكامل (كل أرقامه والملاحظات).
import { Fragment, useMemo, useState } from "react";
import { ChevronDown, ChevronUp, Loader2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import MonthPicker from "@/components/MonthPicker";
import { periodDays, type Period } from "@/lib/amarsoft";
import { useEntryLag } from "@/lib/entryLag";
import { PersonCard, StatGrid, f, loadWeights, notesFor, useStaffNumbers, type M, type Note, type Who } from "@/pages/StaffEval";
import { branchNotes, useReportOps } from "@/components/team/MonthReport";

type SortKey = "score" | "grams" | "lyd" | "profit" | "price" | "cust" | "card" | "entry" | "issues";
const SORTS: { key: SortKey; label: string }[] = [
  { key: "score", label: "النقاط" }, { key: "grams", label: "الوزن" }, { key: "lyd", label: "القيمة" }, { key: "profit", label: "الربح" },
  { key: "price", label: "السعر" }, { key: "cust", label: "تسجيل الزبون" }, { key: "card", label: "الولاء" }, { key: "entry", label: "في وقتها" },
  { key: "issues", label: "الملاحظات" },
];
const PERIODS: { key: Period; label: string }[] = [{ key: "week", label: "الأسبوع" }, { key: "month", label: "الشهر" }, { key: "year", label: "السنة" }];

const custOf = (m: M) => m.custPct ?? m.phonePct;
const lyd = (m: M) => m.pricePerGram * m.grams;
const chg = (cur: number, prev: number | undefined) => (prev && prev > 0 ? ((cur - prev) / prev) * 100 : null);
/** كم يبيع أغلى ولا أرخص من فرعه (موزون بالعيارين) — للموظف. */
const priceVs = (m: M) => {
  const parts = [[m.p18, m.b18, m.g18], [m.p21, m.b21, m.g21]].filter(([p, b]) => p !== null && b) as number[][];
  const g = parts.reduce((a, x) => a + x[2], 0);
  return g ? parts.reduce((a, [p, b, w]) => a + ((p - b) / b) * w, 0) / g : null;
};
const scoreTone = (s: number) => (s >= 65 ? "text-emerald-700 dark:text-emerald-400" : s < 35 ? "text-red-700 dark:text-red-400" : "");
const NOTE_CLS: Record<Note["tone"], string> = {
  good: "bg-green-100 text-green-800 dark:bg-green-950/50 dark:text-green-300",
  bad: "bg-red-100 text-red-800 dark:bg-red-950/50 dark:text-red-300",
  info: "bg-muted text-muted-foreground",
};

export default function BranchStaffBoard() {
  const [period, setPeriod] = useState<Period>("month");
  const [sort, setSort] = useState<SortKey>("score");
  const [open, setOpen] = useState<string | null>(null);
  const { from, to } = periodDays(period);
  const weights = useMemo(loadWeights, []);
  const staff = useStaffNumbers(period, "staff", "all", weights);
  const br = useStaffNumbers(period, "branches", "all", weights);
  const entry = useEntryLag(from, to);
  const ops = useReportOps(from, to);
  const entryMap = entry.data;
  const avgGrams = staff.who.reduce((a, r) => a + r.m.grams, 0) / (staff.who.length || 1);
  const blocks = staff.team.blocks;

  // قيمة الترتيب لفرع ولا موظف حسب اللي اخترته (الأعلى أول؛ للملاحظات الأكثر أول).
  const branchVal = (r: Who): number => {
    const m = r.m;
    switch (sort) {
      case "score": return r.score;
      case "grams": return m.grams;
      case "lyd": return lyd(m);
      case "profit": return m.profitLyd ?? -Infinity;
      case "price": return m.p18 ?? -Infinity;
      case "cust": return custOf(m);
      case "card": return m.cardPct ?? -Infinity;
      case "entry": return entryMap?.get(r.id)?.pct ?? -Infinity;
      case "issues": return branchNotes(m, r.prev, ops.data?.get(r.id), entryMap?.get(r.id), blocks.find((b) => b.code === r.id)).filter((n) => n.tone === "bad").length;
    }
  };
  const staffVal = (r: Who): number => {
    const m = r.m;
    switch (sort) {
      case "score": return r.score;
      case "grams": return m.grams;
      case "lyd": return lyd(m);
      case "profit": return m.profitLyd ?? -Infinity;
      case "price": return priceVs(m) ?? -Infinity;
      case "cust": return custOf(m);
      case "card": return m.cardPct ?? -Infinity;
      case "entry": return m.entryPct ?? -Infinity;
      case "issues": return notesFor(r, avgGrams).filter((n) => n.tone === "bad").length;
    }
  };
  const branches = [...br.who].sort((a, b) => branchVal(b) - branchVal(a));
  const staffOf = (code: string) => staff.who.filter((x) => x.id.startsWith(`${code}|`)).sort((a, b) => staffVal(b) - staffVal(a));
  const loading = staff.q.isLoading || br.q.isLoading;

  return (
    <div className="mx-auto max-w-6xl space-y-3">
      <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none]">
        {PERIODS.map((p) => (
          <Button key={p.key} size="sm" className="h-8 shrink-0" variant={period === p.key ? "default" : "outline"} onClick={() => setPeriod(p.key)}>{p.label}</Button>
        ))}
      </div>
      <MonthPicker value={period} onChange={setPeriod} />
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
        <span className="shrink-0 text-xs text-muted-foreground">رتّب بـ:</span>
        {SORTS.map((s) => (
          <Button key={s.key} size="sm" className="h-7 shrink-0 px-2.5 text-xs" variant={sort === s.key ? "default" : "outline"} onClick={() => setSort(s.key)}>{s.label}</Button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        الترتيب يمشي على الفروع وعلى الموظفين جوّا كل فرع. نقاط الفرع: ترتيبه بين الفروع؛ نقاط الموظف: ترتيبه بين كل البائعين في كل الفروع — بنفس مقاييس وأوزان «أرقام البائعين» (الأحسن 100، الأضعف 0). اضغط على موظف تفتح كرته الكامل.
      </p>

      {loading ? <div className="flex justify-center py-16"><Loader2 className="size-6 animate-spin text-primary" /></div>
        : staff.q.error ? <Card className="p-4 text-sm text-destructive">تعذّر التحميل: {(staff.q.error as Error).message}</Card>
        : !branches.length ? <Card className="p-4 text-center text-sm text-muted-foreground">ما فيش مبيعات في الفترة هذي.</Card>
        : branches.map((r, i) => {
          const m = r.m, e = entryMap?.get(r.id), o = ops.data?.get(r.id), b = blocks.find((x) => x.code === r.id);
          const c = chg(m.grams, r.prev?.grams);
          const people = staffOf(r.id);
          const unsold = (b?.lines ?? []).filter((l) => l.person && l.role !== "seller" && (!l.seller || !l.sales?.invoices)).map((l) => l.name);
          const notes = branchNotes(m, r.prev, o, e, b);
          return (
            <Card key={r.id} className="space-y-2.5 p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-lg font-bold">{i < 3 ? ["🥇", "🥈", "🥉"][i] : `${i + 1}.`} {r.name}</p>
                  <p className="text-xs text-muted-foreground">{r.sub}{b ? ` · ${b.people} موظف في التطبيق` : ""}</p>
                </div>
                <div className="shrink-0 text-center">
                  <p className={`text-3xl font-black leading-none tabular-nums ${scoreTone(r.score)}`}>{r.score}</p>
                  <p className="text-[10px] text-muted-foreground">
                    نقاط الفرع{r.prevScore !== undefined && r.prevScore !== r.score && <span className={r.score > r.prevScore ? " text-emerald-700" : " text-red-700"}> {r.score > r.prevScore ? "▲" : "▼"}{Math.abs(r.score - r.prevScore)}</span>}
                  </p>
                </div>
              </div>
              {!!notes.length && (
                <div className="flex flex-wrap gap-1">
                  {notes.map((x) => <span key={x.text} className={`rounded-full px-2 py-0.5 text-[11px] font-semibold leading-tight ${NOTE_CLS[x.tone]}`}>{x.text}</span>)}
                </div>
              )}
              <div className="grid gap-2 md:grid-cols-2">
                <StatGrid title="البيع" items={[
                  { label: "الوزن", value: `${f(m.grams)} جم`, sub: c === null ? null : `${c >= 0 ? "▲" : "▼"}${f(Math.abs(c))}% عن قبل`, tone: c === null ? "" : c >= 10 ? "good" : c <= -10 ? "bad" : "" },
                  { label: "القيمة", value: f(lyd(m)), sub: "د.ل" },
                  { label: "الربح فوق الذهب", value: f(m.profitLyd), sub: "د.ل" },
                  { label: "الفواتير", value: f(m.invoices), sub: `${f(m.avgInv, 1)} جم للفاتورة` },
                  { label: "الجرام 18", value: f(m.p18), sub: "د.ل" },
                  { label: "الجرام 21", value: f(m.p21), sub: "د.ل" },
                ]} />
                <StatGrid title="الزبائن والانضباط" items={[
                  { label: "اسم ورقم", value: `${f(custOf(m))}%`, tone: m.invoices < 10 ? "" : custOf(m) >= 70 ? "good" : custOf(m) < 40 ? "bad" : "" },
                  { label: "بطاقة الولاء", value: m.cardPct === null ? "—" : `${f(m.cardPct)}%`, tone: m.cardPct === 0 && m.invoices >= 10 ? "bad" : "" },
                  { label: "جدد · رجعوا", value: `${f(m.newCust)} · ${f(m.repeatCust)}` },
                  { label: "في وقتها", value: e ? `${e.pct}%` : "—", tone: e ? (e.level === "ok" ? "good" : "bad") : "" },
                  { label: "ممسوحة بعد الطباعة", value: f(o?.deleted_printed ?? m.deletedPrinted), tone: (o?.deleted_printed ?? 0) > 0 ? "bad" : "" },
                  { label: "تقييم الموظفين", value: b?.evalAvg == null ? "—" : b.evalAvg.toFixed(1), sub: "من 5" },
                ]} />
              </div>

              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full text-[11px] tabular-nums sm:text-sm">
                  <thead className="bg-muted/60 text-[10px] sm:text-xs">
                    <tr>
                      <th className="px-1 py-2 text-right">#</th>
                      <th className="px-1 py-2 text-right">الموظف</th>
                      <th className="px-1 py-2">النقاط</th>
                      <th className="px-1 py-2">الوزن</th>
                      <th className="px-1 py-2">التغيير</th>
                      <th className="hidden px-1 py-2 md:table-cell">من الفرع</th>
                      <th className="px-1 py-2">الجرام 18</th>
                      <th className="hidden px-1 py-2 lg:table-cell">الربح</th>
                      <th className="hidden px-1 py-2 md:table-cell">اسم ورقم</th>
                      <th className="hidden px-1 py-2 md:table-cell">الولاء</th>
                      <th className="hidden px-1 py-2 lg:table-cell">في وقتها</th>
                      <th className="hidden px-1 py-2 lg:table-cell">التقييم</th>
                      <th className="px-1 py-2">ينتبهله</th>
                      <th className="w-6" />
                    </tr>
                  </thead>
                  <tbody>
                    {people.map((p, j) => {
                      const pm = p.m, pc = chg(pm.grams, p.prev?.grams), ns = notesFor(p, avgGrams), bad = ns.filter((n) => n.tone === "bad").length;
                      const pv = priceVs(pm), isOpen = open === p.id;
                      return (
                        <Fragment key={p.id}>
                          <tr className={`cursor-pointer border-t active:bg-muted/50 ${isOpen ? "bg-muted/40" : ""}`} onClick={() => setOpen(isOpen ? null : p.id)}>
                            <td className="px-1 py-1.5 text-muted-foreground">{j + 1}</td>
                            <td className="px-1 py-1.5 font-semibold">{p.name}</td>
                            <td className={`px-1 py-1.5 text-center font-black ${scoreTone(p.score)}`}>
                              {p.score}{p.prevScore !== undefined && p.prevScore !== p.score && <span className={`block text-[9px] font-normal ${p.score > p.prevScore ? "text-emerald-700" : "text-red-700"}`}>{p.score > p.prevScore ? "▲" : "▼"}{Math.abs(p.score - p.prevScore)}</span>}
                            </td>
                            <td className="px-1 py-1.5 text-center">{f(pm.grams)}</td>
                            <td className={`px-1 py-1.5 text-center ${pc === null ? "" : pc >= 15 ? "text-emerald-700 dark:text-emerald-400" : pc <= -15 ? "text-red-700 dark:text-red-400" : ""}`}>{pc === null ? "—" : `${pc >= 0 ? "+" : ""}${f(pc)}%`}</td>
                            <td className="hidden px-1 py-1.5 text-center md:table-cell">{pm.share === null ? "—" : `${f(pm.share)}%`}</td>
                            <td className={`px-1 py-1.5 text-center ${pv === null ? "" : pv > 0.02 ? "text-emerald-700 dark:text-emerald-400" : pv < -0.02 ? "text-red-700 dark:text-red-400" : ""}`}>
                              {f(pm.p18)}{pm.b18 ? <span className="block text-[9px] text-muted-foreground">فرعه {f(pm.b18)}</span> : null}
                            </td>
                            <td className="hidden px-1 py-1.5 text-center lg:table-cell">{f(pm.profitLyd)}</td>
                            <td className={`hidden px-1 py-1.5 text-center md:table-cell ${custOf(pm) >= 70 ? "text-emerald-700 dark:text-emerald-400" : pm.invoices >= 5 && custOf(pm) < 30 ? "text-red-700 dark:text-red-400" : ""}`}>{f(custOf(pm))}%</td>
                            <td className={`hidden px-1 py-1.5 text-center md:table-cell ${pm.invoices >= 5 && pm.cardPct === 0 ? "text-red-700 dark:text-red-400" : ""}`}>{pm.cardPct === null ? "—" : `${f(pm.cardPct)}%`}</td>
                            <td className={`hidden px-1 py-1.5 text-center lg:table-cell ${pm.entryPct !== null && pm.entryPct < 50 ? "text-red-700 dark:text-red-400" : ""}`}>{pm.entryPct === null ? "—" : `${f(pm.entryPct)}%`}</td>
                            <td className="hidden px-1 py-1.5 text-center lg:table-cell">{p.ev?.final != null ? p.ev.final.toFixed(1) : "—"}</td>
                            <td className={`px-1 py-1.5 text-center font-bold ${bad ? "text-red-700 dark:text-red-400" : "text-muted-foreground"}`}>{bad || "—"}</td>
                            <td className="px-1 text-muted-foreground">{isOpen ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}</td>
                          </tr>
                          {isOpen && (
                            <tr><td colSpan={14} className="bg-muted/20 p-2"><PersonCard r={p} rank={j} notes={ns} showEval /></td></tr>
                          )}
                        </Fragment>
                      );
                    })}
                    {!people.length && <tr><td colSpan={14} className="p-3 text-center text-muted-foreground">ما فيش بيع باسم موظف في الفرع هذا (كله على الحساب المشترك).</td></tr>}
                  </tbody>
                </table>
              </div>
              {!!unsold.length && <p className="text-[11px] text-muted-foreground">ما عندهمش بيع باسمهم: {unsold.join("، ")}</p>}
            </Card>
          );
        })}
    </div>
  );
}

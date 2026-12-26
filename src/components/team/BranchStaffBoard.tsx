// «ترتيب الفروع»: الفروع والموظفين في صفحة وحدة مرتّبة — ثلاث أقسام:
//  1. الفروع: جدول واحد لكل الفروع بنقاطها وأرقامها.
//  2. كل الموظفين: جدول واحد لكل الموظفين في كل الفروع — كل واحد ترتيبه بين الكل (3 من 12) وترتيبه في فرعه.
//  3. كل فرع وموظفينه: الفرع بملاحظاته، وتحته موظفينه بترتيبهم بين الكل.
// ترتيب واحد (النقاط، الوزن، الفواتير، القيمة، الربح، السعر، تسجيل الزبون، الولاء، في وقتها، الملاحظات) يمشي على الكل.
// نقاط الفرع: ترتيبه بين الفروع؛ نقاط الموظف: ترتيبه بين كل البائعين — بنفس مقاييس وأوزان «أرقام البائعين».
// على اللابتوب كل الأعمدة باينة؛ على التليفون أعمدة أقل (والكرت الكامل بالضغط على الموظف).
import { split21 } from "@/lib/karat21";
import { Fragment, useMemo, useState, type ReactNode } from "react";
import { ChevronDown, ChevronUp, Loader2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import MonthPicker from "@/components/MonthPicker";
import { usePeriodParam } from "@/hooks/usePeriodParam";
import { periodDays, periodLabel, previousDays, type Period } from "@/lib/amarsoft";
import { useEntryLag, type EntryStat } from "@/lib/entryLag";
import { PersonCard, f, loadWeights, notesFor, useStaffNumbers, type M, type Note, type Who } from "@/pages/StaffEval";
import { branchNotes, useReportOps, type Ops } from "@/components/team/MonthReport";
import type { Block } from "@/components/team/teamBlocks";
import { useWaReplies } from "@/components/team/WhatsAppReplies";
import { fmtMin, waLevel } from "@/lib/waReplies";

type SortKey = "score" | "grams" | "inv" | "lyd" | "profit" | "price" | "cust" | "card" | "entry" | "issues";
const SORTS: { key: SortKey; label: string }[] = [
  { key: "score", label: "النقاط" }, { key: "grams", label: "الوزن" }, { key: "inv", label: "الفواتير" }, { key: "lyd", label: "القيمة" }, { key: "profit", label: "الربح" },
  { key: "price", label: "السعر" }, { key: "cust", label: "تسجيل الزبون" }, { key: "card", label: "الولاء" }, { key: "entry", label: "في وقتها" },
  { key: "issues", label: "الملاحظات" },
];
const PERIODS: { key: Period; label: string }[] = [{ key: "week", label: "الأسبوع" }, { key: "month", label: "الشهر" }, { key: "year", label: "السنة" }];

const custOf = (m: M) => m.custPct ?? m.phonePct;
const lyd = (m: M) => m.pricePerGram * m.grams;
const chg = (cur: number, prev: number | undefined) => (prev && prev > 0 ? ((cur - prev) / prev) * 100 : null);
const priceVs = (m: M) => {
  const parts = [[m.p18, m.b18, m.g18], [m.p21, m.b21, m.g21]].filter(([p, b]) => p !== null && b) as number[][];
  const g = parts.reduce((a, x) => a + x[2], 0);
  return g ? parts.reduce((a, [p, b, w]) => a + ((p - b) / b) * w, 0) / g : null;
};
const GOOD = "text-emerald-700 dark:text-emerald-400", BAD = "text-red-700 dark:text-red-400";
const scoreTone = (s: number) => (s >= 65 ? GOOD : s < 35 ? BAD : "");
const NOTE_CLS: Record<Note["tone"], string> = {
  good: "bg-green-100 text-green-800 dark:bg-green-950/50 dark:text-green-300",
  bad: "bg-red-100 text-red-800 dark:bg-red-950/50 dark:text-red-300",
  info: "bg-muted text-muted-foreground",
};
const medal = (i: number) => (i < 3 ? ["🥇", "🥈", "🥉"][i] : `${i + 1}`);
const pctS = (v: number | null) => (v === null ? "—" : `${f(v)}%`);
const Delta = ({ c, big = 15 }: { c: number | null; big?: number }) =>
  c === null ? <span className="text-muted-foreground">—</span> : <span className={c >= big ? GOOD : c <= -big ? BAD : ""}>{c >= 0 ? "+" : ""}{f(c)}%</span>;
const ScoreCell = ({ r }: { r: Who }) => (
  <span className={`font-black ${scoreTone(r.score)}`}>
    {r.score}
    {r.prevScore !== undefined && r.prevScore !== r.score && <span className={`block text-[9px] font-normal ${r.score > r.prevScore ? GOOD : BAD}`}>{r.score > r.prevScore ? "▲" : "▼"}{Math.abs(r.score - r.prevScore)}</span>}
  </span>
);

function Section({ id, title, sub, children }: { id: string; title: string; sub: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24 space-y-2">
      <div className="border-b pb-1">
        <h2 className="text-lg font-bold">{title}</h2>
        <p className="text-xs text-muted-foreground">{sub}</p>
      </div>
      {children}
    </section>
  );
}

const TH = "px-1 py-2 text-center align-bottom font-semibold leading-tight";
const TD = "px-1.5 py-1.5 text-center whitespace-nowrap";
const MD = "hidden md:table-cell", LG = "hidden lg:table-cell";

/** جدول موظفين: كل واحد بترتيبه بين الكل، ونقاطه وأرقامه — والضغط يفتح كرته الكامل. */
function StaffTable({ rows, overall, inBranch, total, showBranch, avgGrams, open, setOpen }: {
  rows: Who[]; overall: Map<string, number>; inBranch: Map<string, number>; total: number; showBranch: boolean; avgGrams: number;
  open: string | null; setOpen: (id: string | null) => void;
}) {
  const cols = showBranch ? 16 : 15;
  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full text-[11px] tabular-nums sm:text-xs xl:text-sm">
        <thead className="bg-muted/60">
          <tr>
            <th className={`${TH} text-right`}>الترتيب</th>
            <th className={`${TH} text-right`}>الموظف</th>
            {showBranch && <th className={`${TH} text-right ${MD}`}>الفرع</th>}
            <th className={TH}>النقاط</th>
            <th className={TH}>وزن 18</th>
            <th className={TH}>التغيير</th>
            <th className={`${TH} ${MD}`}>من فرعه</th>
            <th className={TH}>الجرام 18</th>
            <th className={`${TH} ${LG}`}>الجرام 21</th>
            <th className={`${TH} ${LG}`}>الربح</th>
            <th className={`${TH} ${MD}`}>اسم ورقم</th>
            <th className={`${TH} ${MD}`}>الولاء</th>
            <th className={`${TH} ${LG}`}>في وقتها</th>
            <th className={`${TH} ${LG}`}>التقييم</th>
            <th className={TH}>ينتبهله</th>
            <th className="w-5" />
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => {
            const m = p.m, c = chg(m.fair.grams, p.prev?.fair.grams), ns = notesFor(p, avgGrams), bad = ns.filter((n) => n.tone === "bad").length;
            const pv = priceVs(m), isOpen = open === p.id, o = overall.get(p.id) ?? 0, b = inBranch.get(p.id);
            return (
              <Fragment key={p.id}>
                <tr className={`cursor-pointer border-t hover:bg-muted/30 ${isOpen ? "bg-muted/40" : ""}`} onClick={() => setOpen(isOpen ? null : p.id)}>
                  <td className={`${TD} text-right`}>
                    <span className="font-bold">{medal(o)}</span><span className="text-[10px] text-muted-foreground"> من {total}</span>
                    {!showBranch || b === undefined ? null : <span className="block text-[9px] text-muted-foreground">في فرعه {b + 1}</span>}
                  </td>
                  <td className={`${TD} text-right font-semibold`}>{p.name}{showBranch && <span className="block text-[10px] font-normal text-muted-foreground md:hidden">{p.sub.replace(/^\d+\s*-\s*/, "")}</span>}</td>
                  {showBranch && <td className={`${TD} text-right ${MD}`}>{p.sub.replace(/^\d+\s*-\s*/, "")}</td>}
                  <td className={TD}><ScoreCell r={p} /></td>
                  <td className={TD}>{f(m.fair.grams)}{!!m.grams21 && <span className="block text-[9px] text-primary">+{f(m.grams21)} ع21</span>}</td>
                  <td className={TD}><Delta c={c} /></td>
                  <td className={`${TD} ${MD}`}>{pctS(m.share)}</td>
                  <td className={`${TD} ${pv === null ? "" : pv > 0.02 ? GOOD : pv < -0.02 ? BAD : ""}`}>{f(m.p18)}{m.b18 ? <span className="block text-[9px] text-muted-foreground">فرعه {f(m.b18)}</span> : null}</td>
                  <td className={`${TD} ${LG}`}>{f(m.p21)}</td>
                  <td className={`${TD} ${LG}`}>{f(m.profitLyd)}</td>
                  <td className={`${TD} ${MD} ${custOf(m) >= 70 ? GOOD : m.invoices >= 5 && custOf(m) < 30 ? BAD : ""}`}>{f(custOf(m))}%</td>
                  <td className={`${TD} ${MD} ${(m.cardPct ?? 0) >= 20 ? GOOD : m.invoices >= 5 && m.cardPct === 0 ? BAD : ""}`}>{pctS(m.cardPct)}</td>
                  <td className={`${TD} ${LG} ${m.entryPct !== null && m.entryPct < 50 ? BAD : (m.entryPct ?? 0) >= 80 ? GOOD : ""}`}>{pctS(m.entryPct)}</td>
                  <td className={`${TD} ${LG}`}>{p.ev?.final != null ? p.ev.final.toFixed(1) : "—"}</td>
                  <td className={`${TD} font-bold ${bad ? BAD : "text-muted-foreground"}`}>{bad || "—"}</td>
                  <td className="px-1 text-muted-foreground">{isOpen ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}</td>
                </tr>
                {isOpen && <tr><td colSpan={cols} className="bg-muted/20 p-2"><PersonCard r={p} rank={o} notes={ns} showEval /></td></tr>}
              </Fragment>
            );
          })}
          {!rows.length && <tr><td colSpan={cols} className="p-3 text-center text-muted-foreground">ما فيش بيع باسم موظف في الفترة هذي.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

/** جدول الفروع: كل فرع في سطر بنقاطه وأرقامه. */
function BranchTable({ rows, entry, ops, blocks, staffCount, onPick }: {
  rows: Who[]; entry?: Map<string, EntryStat>; ops?: Map<string, Ops>; blocks: Block[]; staffCount: (code: string) => number; onPick: (code: string) => void;
}) {
  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full text-[11px] tabular-nums sm:text-xs xl:text-sm">
        <thead className="bg-muted/60">
          <tr>
            <th className={`${TH} text-right`}>#</th>
            <th className={`${TH} text-right`}>الفرع</th>
            <th className={TH}>النقاط</th>
            <th className={TH}>وزن 18</th>
            <th className={TH}>التغيير</th>
            <th className={`${TH} ${MD}`}>القيمة</th>
            <th className={`${TH} ${LG}`}>الربح</th>
            <th className={TH}>الفواتير</th>
            <th className={TH}>الجرام 18</th>
            <th className={`${TH} ${LG}`}>الجرام 21</th>
            <th className={`${TH} ${MD}`}>اسم ورقم</th>
            <th className={`${TH} ${MD}`}>الولاء</th>
            <th className={`${TH} ${LG}`}>في وقتها</th>
            <th className={`${TH} ${LG}`}>مسح بعد طباعة</th>
            <th className={`${TH} ${LG}`}>تقييم الموظفين</th>
            <th className={`${TH} ${MD}`}>البائعين</th>
            <th className={TH}>ينتبهله</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const m = r.m, e = entry?.get(r.id), o = ops?.get(r.id), b = blocks.find((x) => x.code === r.id);
            const bad = branchNotes(m, r.prev, o, e, b).filter((n) => n.tone === "bad").length;
            return (
              <tr key={r.id} className="cursor-pointer border-t hover:bg-muted/30" onClick={() => onPick(r.id)}>
                <td className={`${TD} text-right font-bold`}>{medal(i)}</td>
                <td className={`${TD} text-right font-semibold text-primary`}>{r.name.replace(/^\d+\s*-\s*/, "")}<span className="text-[10px] text-muted-foreground"> {r.id}</span></td>
                <td className={TD}><ScoreCell r={r} /></td>
                <td className={TD}>{f(m.fair.grams)}{!!m.grams21 && <span className="block text-[9px] text-primary">+{f(m.grams21)} ع21</span>}</td>
                <td className={TD}><Delta c={chg(m.fair.grams, r.prev?.fair.grams)} big={10} /></td>
                <td className={`${TD} ${MD}`}>{f(lyd(m))}</td>
                <td className={`${TD} ${LG}`}>{f(m.profitLyd)}</td>
                <td className={TD}>{f(m.invoices)}</td>
                <td className={TD}>{f(m.p18)}</td>
                <td className={`${TD} ${LG}`}>{f(m.p21)}</td>
                <td className={`${TD} ${MD} ${m.invoices >= 10 && custOf(m) < 40 ? BAD : custOf(m) >= 70 ? GOOD : ""}`}>{f(custOf(m))}%</td>
                <td className={`${TD} ${MD} ${m.invoices >= 10 && m.cardPct === 0 ? BAD : ""}`}>{pctS(m.cardPct)}</td>
                <td className={`${TD} ${LG} ${e ? (e.level === "ok" ? GOOD : BAD) : ""}`}>{e ? `${e.pct}%` : "—"}</td>
                <td className={`${TD} ${LG} ${(o?.deleted_printed ?? 0) > 0 ? BAD : ""}`}>{f(o?.deleted_printed ?? m.deletedPrinted)}</td>
                <td className={`${TD} ${LG}`}>{b?.evalAvg == null ? "—" : b.evalAvg.toFixed(1)}</td>
                <td className={`${TD} ${MD}`}>{staffCount(r.id)}</td>
                <td className={`${TD} font-bold ${bad ? BAD : "text-muted-foreground"}`}>{bad || "—"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function BranchStaffBoard() {
  // أول 10 أيام في الشهر: يفتح على الشهر اللي فات (الشهر الحالي لسه في أوله).
  const [period, setPeriod] = usePeriodParam<Period>("month", { allowYear: true });
  const [sort, setSort] = useState<SortKey>("score");
  const [open, setOpen] = useState<string | null>(null);
  const [openEach, setOpenEach] = useState<string | null>(null);
  const { from, to } = periodDays(period);
  const prev = previousDays(period);
  const weights = useMemo(loadWeights, []);
  const staff = useStaffNumbers(period, "staff", "all", weights);
  const br = useStaffNumbers(period, "branches", "all", weights);
  const entry = useEntryLag(from, to);
  const ops = useReportOps(from, to);
  // سرعة الرد في قروب الواتساب (لو تحمّل ملف للفترة هذي).
  const wa = useWaReplies(from, to).result;
  const blocks = staff.team.blocks;
  const avgGrams = staff.who.reduce((a, r) => a + r.m.fair.grams, 0) / (staff.who.length || 1);

  const branchVal = (r: Who): number => {
    const m = r.m;
    switch (sort) {
      case "score": return r.score;
      case "grams": return m.fair.grams;
      case "inv": return m.invoices;
      case "lyd": return lyd(m);
      case "profit": return m.profitLyd ?? -Infinity;
      case "price": return m.p18 ?? -Infinity;
      case "cust": return custOf(m);
      case "card": return m.cardPct ?? -Infinity;
      case "entry": return entry.data?.get(r.id)?.pct ?? -Infinity;
      case "issues": return branchNotes(m, r.prev, ops.data?.get(r.id), entry.data?.get(r.id), blocks.find((b) => b.code === r.id)).filter((n) => n.tone === "bad").length;
    }
  };
  const staffVal = (r: Who): number => {
    const m = r.m;
    switch (sort) {
      case "score": return r.score;
      case "grams": return m.fair.grams;
      case "inv": return m.invoices;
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
  const people = [...staff.who].sort((a, b) => staffVal(b) - staffVal(a));
  const overall = new Map(people.map((p, i) => [p.id, i]));
  const inBranch = new Map<string, number>();
  for (const b of branches) people.filter((p) => p.id.startsWith(`${b.id}|`)).forEach((p, i) => inBranch.set(p.id, i));
  const staffOf = (code: string) => people.filter((p) => p.id.startsWith(`${code}|`));
  const loading = staff.q.isLoading || br.q.isLoading;
  // قبل نوفمبر 2026 الفواتير ما فيهاش البائع: أرقام الفروع بس.
  const noSellers = !people.length;
  const jump = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  const sortLabel = SORTS.find((s) => s.key === sort)!.label;

  return (
    <div className="mx-auto max-w-7xl space-y-4">
      {/* الأدوات: الفترة، الشهر، الترتيب، والقفز للأقسام */}
      <Card className="space-y-2.5 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-bold">{periodLabel(period)} <span className="text-xs font-normal text-muted-foreground">({from} لـ {to} · مقارنة بـ{prev.from} لـ {prev.to})</span></p>
          <div className="flex gap-1">
            {PERIODS.map((p) => <Button key={p.key} size="sm" className="h-7 text-xs" variant={period === p.key ? "default" : "outline"} onClick={() => setPeriod(p.key)}>{p.label}</Button>)}
          </div>
        </div>
        <MonthPicker value={period} onChange={setPeriod} allowYear />
        <div className="flex flex-wrap items-center gap-1.5 border-t pt-2">
          <span className="text-xs text-muted-foreground">رتّب بـ:</span>
          {SORTS.map((s) => <Button key={s.key} size="sm" className="h-7 px-2.5 text-xs" variant={sort === s.key ? "default" : "outline"} onClick={() => setSort(s.key)}>{s.label}</Button>)}
        </div>
        <div className="flex flex-wrap gap-1.5 text-xs">
          <span className="text-muted-foreground">روح لـ:</span>
          <button type="button" className="text-primary underline" onClick={() => jump("rank-branches")}>الفروع</button>
          <button type="button" className="text-primary underline" onClick={() => jump("rank-staff")}>كل الموظفين</button>
          <button type="button" className="text-primary underline" onClick={() => jump("rank-each")}>كل فرع وموظفينه</button>
        </div>
      </Card>

      {loading ? <div className="flex justify-center py-16"><Loader2 className="size-6 animate-spin text-primary" /></div>
        : staff.q.error ? <Card className="p-4 text-sm text-destructive">تعذّر التحميل: {(staff.q.error as Error).message}</Card>
        : !branches.length ? <Card className="p-4 text-center text-sm text-muted-foreground">ما فيش مبيعات في الفترة هذي.</Card>
        : (
        <>
          <Section id="rank-branches" title="1. الفروع" sub={`مرتّبة بـ«${sortLabel}». نقاط الفرع = ترتيبه بين الفروع في البيع والأسعار (الأحسن 100) — الوزن والفواتير فيها كل بيع الفرع حتى المشترك. جايزة «أحسن فرع» تنحسب في الاجتماع بقواعدها. اضغط على فرع تنزل لموظفينه.`}>
            <BranchTable rows={branches} entry={entry.data} ops={ops.data} blocks={blocks} staffCount={(c) => staffOf(c).length} onPick={(c) => jump(`rank-b-${c}`)} />
          </Section>

          {noSellers && (
            <Card className="p-3 text-sm text-muted-foreground">
              الفترة هذي قبل ما أمارسوفت يبعت اسم البائع مع الفاتورة (بدا في نوفمبر 2026) — أرقام الفروع بس، بلا موظفين.
            </Card>
          )}

          {!noSellers && <Section id="rank-staff" title="2. كل الموظفين" sub={`كل البائعين في كل الفروع مرتّبين بـ«${sortLabel}» — كل واحد ترتيبه بين الكل وفي فرعه. اضغط على موظف تفتح كرته الكامل.`}>
            <StaffTable rows={people} overall={overall} inBranch={inBranch} total={people.length} showBranch avgGrams={avgGrams} open={open} setOpen={setOpen} />
          </Section>}

          <Section id="rank-each" title="3. كل فرع وموظفينه" sub="الفرع بملاحظاته، وتحته موظفينه — والترتيب جنب كل واحد بين كل الموظفين.">
            <div className="grid grid-cols-1 gap-3">
              {branches.map((r, i) => {
                const b = blocks.find((x) => x.code === r.id);
                const w = wa?.branches.find((x) => x.code === r.id);
                const notes = [...branchNotes(r.m, r.prev, ops.data?.get(r.id), entry.data?.get(r.id), b),
                  ...(w && waLevel(w) !== "none" ? [{ tone: (waLevel(w) === "ok" ? "good" : "bad") as Note["tone"],
                    text: `الواتساب: رد على ${w.pct}% من الطلبات (الإدارة ${w.mgmt.pct}%) · ${fmtMin(w.median)}` }] : [])];
                const unsold = (b?.lines ?? []).filter((l) => l.person && l.role !== "seller" && (!l.seller || !l.sales?.invoices)).map((l) => l.name);
                return (
                  <Card key={r.id} id={`rank-b-${r.id}`} className="min-w-0 scroll-mt-24 space-y-2 p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-base font-bold">{medal(i)}{i >= 3 ? "." : ""} {r.name}</p>
                        <p className="text-xs text-muted-foreground">{f(r.m.grams)} جم{r.m.grams21 ? ` (${split21(r.m.grams, r.m.grams21)})` : ""} · {f(r.m.invoices)} فاتورة · {f(lyd(r.m))} د.ل{b ? ` · ${b.people} موظف في التطبيق` : ""}</p>
                      </div>
                      <div className="shrink-0 text-center">
                        <p className={`text-2xl font-black leading-none tabular-nums ${scoreTone(r.score)}`}>{r.score}</p>
                        <p className="text-[10px] text-muted-foreground">نقاط الفرع</p>
                      </div>
                    </div>
                    {!!notes.length && (
                      <div className="flex flex-wrap gap-1">
                        {notes.map((x) => <span key={x.text} className={`rounded-full px-2 py-0.5 text-[11px] font-semibold leading-tight ${NOTE_CLS[x.tone]}`}>{x.text}</span>)}
                      </div>
                    )}
                    {!noSellers && <StaffTable rows={staffOf(r.id)} overall={overall} inBranch={inBranch} total={people.length} showBranch={false} avgGrams={avgGrams} open={openEach} setOpen={setOpenEach} />}
                    {!!unsold.length && <p className="text-[11px] text-muted-foreground">ما عندهمش بيع باسمهم: {unsold.join("، ")}</p>}
                  </Card>
                );
              })}
            </div>
          </Section>
        </>
      )}
    </div>
  );
}

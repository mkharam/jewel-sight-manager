// «تقرير الشهر»: صفحة وحدة فيها كل شي يتقيّم على الفروع والموظفين لشهر — للمدير العام أول كل شهر.
//  • الخلاصة: المجموع والتغيير عن الشهر اللي قبله، الأحسن والأضعف، واللي يحتاج متابعة.
//  • الفروع: المبيعات، السعر الحقيقي للجرام، الزبائن والولاء، الانضباط (التسجيل في وقته، الممسوح والمعدّل، الآجل)،
//    والتشغيل (الإقفال اليومي، المصروفات، الصيانة، البلاغات، الجرد، شراء الذهب)، والفريق (التقييم والمشرف).
//  • المشرفين: درجتهم من موظفينهم، التزامهم بالتقييم اليومي، وتسجيل فرعهم.
//  • الموظفين: كرت كامل لكل واحد (نفس «أرقام البائعين»).  • نتيجة التقييم من زملائهم.
// يتنسخ ولا يتبعت واتساب ولا يتحمّل Excel ولا يتطبع. نفس الحساب اللي في «أرقام البائعين» و«المقارنة».
import { useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Copy, Download, Loader2, MessageCircle, Printer } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import MonthPicker from "@/components/MonthPicker";
import { sb, periodDays, prevMonth, monthName, tripoliToday, isMonthPeriod, type Period } from "@/lib/amarsoft";
import { useEntryLag, useEntryLagByBranchId, type EntryStat } from "@/lib/entryLag";
import { summaryText } from "@/lib/evalBoard";
import { FullList, StatGrid, f, loadWeights, notesFor, useStaffNumbers, type M, type Note, type Who } from "@/pages/StaffEval";
import type { Block } from "@/components/team/teamBlocks";

type Ops = {
  branch_code: string; days: number; closing_days: number; cash_diff_lyd: number; expenses_n: number; expenses_lyd: number;
  repairs_in: number; repairs_delivered: number; repairs_late: number; reorders_n: number; transfers_out: number; transfers_in: number;
  stock_reports: number; counts_n: number; count_scans: number; buybacks_n: number; buybacks_grams: number; reservations_n: number;
  deleted_inv: number; deleted_printed: number; edited_inv: number; returns_n: number; credit_inv: number; credit_lyd: number; credit_paid_lyd: number;
};

const chg = (cur: number, prev: number | undefined) => (prev && prev > 0 ? ((cur - prev) / prev) * 100 : null);
const lyd = (m: M) => m.pricePerGram * m.grams;
const custOf = (m: M) => m.custPct ?? m.phonePct;
const NOTE_CLS: Record<Note["tone"], string> = {
  good: "bg-green-100 text-green-800 dark:bg-green-950/50 dark:text-green-300",
  bad: "bg-red-100 text-red-800 dark:bg-red-950/50 dark:text-red-300",
  info: "bg-muted text-muted-foreground",
};

/** ملاحظات الفرع: اللي يحسب له واللي ينتبهله. */
function branchNotes(m: M, prev: M | undefined, o: Ops | undefined, e: EntryStat | undefined, b: Block | undefined): Note[] {
  const out: Note[] = [];
  const add = (tone: Note["tone"], text: string) => out.push({ tone, text });
  const c = chg(m.grams, prev?.grams);
  if (c !== null && c >= 10) add("good", `الوزن زاد ${f(c)}% عن الشهر اللي قبله`);
  if (c !== null && c <= -10) add("bad", `الوزن نقص ${f(-c)}% عن الشهر اللي قبله`);
  if (o) {
    if (!o.closing_days) add("bad", "ما دارش الإقفال اليومي ولا يوم");
    else if (o.closing_days < o.days * 0.8) add("bad", `الإقفال اليومي ${o.closing_days} يوم بس من ${o.days}`);
    else add("good", `الإقفال اليومي ${o.closing_days}/${o.days} يوم`);
    if (!o.expenses_n) add("info", "ما سجّلش ولا مصروف");
    if (o.deleted_printed) add("bad", `${o.deleted_printed} فاتورة انمسحت بعد ما انطبعت`);
    if (o.edited_inv >= 3) add("bad", `${o.edited_inv} فواتير تعدّلت بعد تسجيلها`);
    if (o.repairs_late) add("bad", `${o.repairs_late} صيانة تأخرت على موعدها`);
    if (o.stock_reports) add("info", `${o.stock_reports} بلاغ على قطع «مش موجودة»`);
    if (o.credit_lyd) add("info", `آجل ${f(o.credit_lyd)} د.ل — تسدّد منه ${f(o.credit_paid_lyd)}`);
  }
  if (e && e.level !== "ok") add("bad", `${e.pct}% بس من الفواتير تسجّلت في أمارسوفت وقت البيع`);
  else if (e) add("good", `${e.pct}% من الفواتير تسجّلت وقت البيع`);
  if (m.invoices >= 10) {
    const cu = custOf(m);
    if (cu < 40) add("bad", `اسم ورقم الزبون ${f(cu)}% بس`);
    else if (cu >= 70) add("good", `اسم ورقم الزبون ${f(cu)}%`);
    if (m.cardPct === 0) add("bad", "ولا فاتورة ببطاقة الولاء");
  }
  if (m.untaggedPct > 10) add("bad", `${f(m.untaggedPct)}% بيع بلا باركود`);
  if (b?.duty && b.duty.level !== "ok") add("bad", `المشرف فوّت التقييم اليومي ${b.duty.skipped} يوم`);
  if (b?.evalAvg != null && b.evalAvg < 3) add("bad", `تقييم الموظفين ضعيف (${b.evalAvg.toFixed(1)})`);
  return out;
}

function Notes({ notes }: { notes: Note[] }) {
  if (!notes.length) return null;
  return (
    <div className="flex flex-wrap gap-1">
      {notes.map((x) => <span key={x.text} className={`rounded-full px-2 py-0.5 text-[11px] font-semibold leading-tight ${NOTE_CLS[x.tone]}`}>{x.text}</span>)}
    </div>
  );
}

function BranchReport({ r, o, e, b }: { r: Who; o?: Ops; e?: EntryStat; b?: Block }) {
  const m = r.m;
  const c = chg(m.grams, r.prev?.grams);
  const cl = r.prev ? chg(lyd(m), lyd(r.prev)) : null;
  const mgr = b?.lines.find((l) => l.role === "manager" && l.person)?.person ?? null;
  return (
    <Card className="space-y-2.5 p-3 break-inside-avoid">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-lg font-bold">{r.name}</p>
          <p className="text-xs text-muted-foreground">{r.sub}{b ? ` · ${b.people} موظف في التطبيق` : ""}</p>
        </div>
        <div className="text-left">
          <p className="text-xl font-black tabular-nums">{f(m.grams)} <span className="text-xs font-normal">جم</span></p>
          {c !== null && <p className={`text-xs font-bold ${c >= 0 ? "text-green-700" : "text-red-700"}`}>{c >= 0 ? "▲" : "▼"}{f(Math.abs(c))}% عن قبل</p>}
        </div>
      </div>
      <Notes notes={branchNotes(m, r.prev, o, e, b)} />
      <StatGrid title="البيع" items={[
        { label: "القيمة", value: f(lyd(m)), sub: cl === null ? "د.ل" : `د.ل · ${cl >= 0 ? "▲" : "▼"}${f(Math.abs(cl))}%` },
        { label: "الفواتير", value: f(m.invoices), sub: `${f(m.avgInv, 1)} جم للفاتورة` },
        { label: "أكبر فاتورة", value: f(m.biggest), sub: "د.ل" },
        { label: "الجرام 18", value: f(m.p18), sub: `${f(m.g18)} جم` },
        { label: "الجرام 21", value: f(m.p21), sub: `${f(m.g21)} جم` },
        { label: "فوق الذهب للجرام", value: f(m.abovePerGram), sub: "د.ل ربح" },
      ]} />
      <StatGrid title="الزبائن" items={[
        { label: "اسم ورقم", value: `${f(custOf(m))}%`, tone: m.invoices < 10 ? "" : custOf(m) >= 70 ? "good" : custOf(m) < 40 ? "bad" : "" },
        { label: "بطاقة الولاء", value: m.cardPct === null ? "—" : `${f(m.cardPct)}%`, sub: m.cardSales ? `${m.cardSales} فاتورة` : null, tone: m.cardPct === 0 && m.invoices >= 10 ? "bad" : "" },
        { label: "جدد · رجعوا", value: `${f(m.newCust)} · ${f(m.repeatCust)}` },
      ]} />
      <StatGrid title="الانضباط" items={[
        { label: "في وقتها", value: e ? `${e.pct}%` : "—", sub: e && e.late + e.sameDay ? `${e.late + e.sameDay} بعدين` : null, tone: e ? (e.level === "ok" ? "good" : "bad") : "" },
        { label: "ممسوحة", value: f(o?.deleted_inv ?? m.deleted), sub: o?.deleted_printed ? `${o.deleted_printed} بعد الطباعة` : null, tone: o?.deleted_printed ? "bad" : "" },
        { label: "معدّلة", value: f(o?.edited_inv ?? m.edited), tone: (o?.edited_inv ?? 0) >= 3 ? "bad" : "" },
        { label: "مرتجعات", value: f(o?.returns_n ?? m.returns) },
        { label: "بلا باركود", value: `${f(m.untaggedPct)}%`, tone: m.untaggedPct > 10 ? "bad" : "" },
        { label: "آجل", value: f(o?.credit_inv ?? m.creditInv), sub: o?.credit_lyd ? `${f(o.credit_lyd)} د.ل` : null },
      ]} />
      {o && (
        <StatGrid title="التشغيل" items={[
          { label: "الإقفال اليومي", value: `${o.closing_days}/${o.days}`, sub: o.cash_diff_lyd ? `فرق كاش ${f(o.cash_diff_lyd)}` : "يوم", tone: o.closing_days >= o.days * 0.8 ? "good" : "bad" },
          { label: "مصروفات", value: f(o.expenses_n), sub: o.expenses_lyd ? `${f(o.expenses_lyd)} د.ل` : null },
          { label: "صيانة", value: `${o.repairs_in} · ${o.repairs_delivered}`, sub: o.repairs_late ? `${o.repairs_late} متأخرة` : "دخلت · تسلّمت", tone: o.repairs_late ? "bad" : "" },
          { label: "بلاغات قطع", value: f(o.stock_reports), sub: "مش موجودة" },
          { label: "جرد", value: f(o.counts_n), sub: o.count_scans ? `${o.count_scans} قطعة` : null },
          { label: "شراء ذهب", value: f(o.buybacks_n), sub: o.buybacks_grams ? `${f(o.buybacks_grams)} جم` : null },
        ]} />
      )}
      {b && (
        <StatGrid title="الفريق" items={[
          { label: "تقييم الموظفين", value: b.evalAvg == null ? "—" : b.evalAvg.toFixed(1), sub: "من 5", tone: b.evalAvg == null ? "" : b.evalAvg >= 4 ? "good" : b.evalAvg < 3 ? "bad" : "" },
          { label: "المشرف", value: mgr?.name ?? "—", sub: mgr?.final != null ? `موظفينه عطوه ${mgr.final.toFixed(1)}` : null },
          { label: "قيّم كاملين", value: b.duty?.closed ? `${b.duty.full}/${b.duty.closed}` : "—", sub: b.duty?.skipped ? `فوّت ${b.duty.skipped} يوم` : "يوم", tone: b.duty ? (b.duty.level === "ok" ? "good" : "bad") : "" },
        ]} />
      )}
    </Card>
  );
}

/** المشرفين: درجتهم من موظفينهم، التزامهم بالتقييم اليومي، وفروعهم. */
function Supervisors({ blocks, entry, ops }: { blocks: Block[]; entry: Map<string, EntryStat>; ops: Map<string, Ops> }) {
  const rows = blocks.flatMap((b) => b.lines.filter((l) => l.role === "manager" && l.person).map((l) => ({ b, p: l.person! })));
  if (!rows.length) return <Card className="p-3 text-sm text-muted-foreground">ما فيش مشرفين في التقييم.</Card>;
  return (
    <div className="grid gap-2 lg:grid-cols-2">
      {rows.map(({ b, p }) => {
        const e = entry.get(b.code), o = ops.get(b.code);
        const notes: Note[] = [];
        if (p.final != null) notes.push({ tone: p.final >= 4 ? "good" : p.final < 3 ? "bad" : "info", text: `موظفينه عطوه ${p.final.toFixed(1)} من 5` });
        else notes.push({ tone: "bad", text: "موظفينه ما قيّموهش" });
        if (p.duty) notes.push({ tone: p.duty.level === "ok" ? "good" : "bad", text: p.duty.closed ? `قيّم كل موظفينه ${p.duty.full} يوم من ${p.duty.closed}` : p.duty.text });
        if (e) notes.push({ tone: e.level === "ok" ? "good" : "bad", text: `فواتير فرعه في وقتها ${e.pct}%` });
        if (o) notes.push({ tone: o.closing_days >= o.days * 0.8 ? "good" : "bad", text: `الإقفال اليومي ${o.closing_days}/${o.days}` });
        if (p.absences.length) notes.push({ tone: p.absences.length >= 3 ? "bad" : "info", text: `غاب ${p.absences.length} يوم` });
        return (
          <Card key={p.id} className="space-y-1.5 p-3 break-inside-avoid">
            <p className="font-bold">{p.name} <span className="text-xs font-normal text-muted-foreground">· مشرف {b.name}</span></p>
            <Notes notes={notes} />
          </Card>
        );
      })}
    </div>
  );
}

function Section({ title, sub, children }: { title: string; sub?: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <div className="border-b pb-1">
        <h2 className="text-lg font-bold">{title}</h2>
        {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
      </div>
      {children}
    </section>
  );
}

const csvCell = (v: unknown) => { const s = v === null || v === undefined ? "" : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const n1 = (v: number | null | undefined, d = 0) => (v === null || v === undefined || !Number.isFinite(v) ? "" : Number(v.toFixed(d)));

export default function MonthReport() {
  const today = tripoliToday();
  // أول 10 أيام في الشهر: التقرير على الشهر اللي فات (اللي خلص). بعدها: الشهر الحالي لين اليوم.
  const [period, setPeriod] = useState<Period>(() => `m:${Number(today.slice(8, 10)) <= 10 ? prevMonth(today.slice(0, 7)) : today.slice(0, 7)}`);
  const ym = isMonthPeriod(period) ? period.slice(2) : today.slice(0, 7);
  const { from, to } = periodDays(period);
  const weights = useMemo(loadWeights, []);
  const staff = useStaffNumbers(period, "staff", "all", weights);
  const br = useStaffNumbers(period, "branches", "all", weights);
  const entry = useEntryLag(from, to);
  const entryById = useEntryLagByBranchId(`${ym}-01`);
  const ops = useQuery({
    queryKey: ["month-report-ops", from, to],
    queryFn: async () => {
      const { data, error } = await sb.rpc("month_report_ops", { p_from: from, p_to: to });
      if (error) throw error;
      return new Map(((data ?? []) as Ops[]).map((o) => [o.branch_code, Object.fromEntries(Object.entries(o).map(([k, v]) => [k, k === "branch_code" ? v : Number(v)])) as Ops]));
    },
  });

  const blocks = staff.team.blocks;
  const board = staff.team.board;
  const blockOf = (code: string) => blocks.find((b) => b.code === code);
  const entryMap = entry.data ?? new Map<string, EntryStat>();
  const opsMap = ops.data ?? new Map<string, Ops>();
  const branches = useMemo(() => [...br.who].sort((a, b) => a.id.localeCompare(b.id)), [br.who]);
  const people = staff.who;
  const avgGrams = people.reduce((a, r) => a + r.m.grams, 0) / (people.length || 1);

  // ===== الخلاصة =====
  const summary = useMemo(() => {
    const out: Note[] = [];
    if (!branches.length) return out;
    const tg = branches.reduce((a, r) => a + r.m.grams, 0), pg = branches.reduce((a, r) => a + (r.prev?.grams ?? 0), 0);
    const tl = branches.reduce((a, r) => a + lyd(r.m), 0), pl = branches.reduce((a, r) => a + (r.prev ? lyd(r.prev) : 0), 0);
    const c = chg(tg, pg), cl = chg(tl, pl);
    out.push({ tone: c === null ? "info" : c >= 0 ? "good" : "bad", text: `كل الفروع: ${f(tg)} جم بـ${f(tl)} د.ل${c !== null ? ` — الوزن ${c >= 0 ? "▲" : "▼"}${f(Math.abs(c))}%` : ""}${cl !== null ? `، القيمة ${cl >= 0 ? "▲" : "▼"}${f(Math.abs(cl))}%` : ""} عن ${monthName(prevMonth(ym))}` });
    const best = [...branches].sort((a, b) => b.m.grams - a.m.grams)[0];
    out.push({ tone: "good", text: `أكثر فرع باع: ${best.name} (${f(best.m.grams)} جم)` });
    const grow = branches.map((r) => ({ r, c: chg(r.m.grams, r.prev?.grams) })).filter((x) => x.c !== null).sort((a, b) => b.c! - a.c!);
    if (grow.length > 1) {
      if (grow[0].c! > 0) out.push({ tone: "good", text: `أكثر فرع تحسّن: ${grow[0].r.name} (▲${f(grow[0].c!)}%)` });
      const w = grow[grow.length - 1];
      if (w.c! < 0) out.push({ tone: "bad", text: `أكثر فرع نقص: ${w.r.name} (▼${f(-w.c!)}%)` });
    }
    const top = [...people].sort((a, b) => b.score - a.score).slice(0, 3);
    if (top.length) out.push({ tone: "good", text: `أحسن الموظفين بالنقاط: ${top.map((x) => `${x.name} (${x.score})`).join("، ")}` });
    const moved = people.filter((x) => x.prev && x.prev.grams >= 50).map((x) => ({ x, c: chg(x.m.grams, x.prev!.grams)! }));
    const up = [...moved].sort((a, b) => b.c - a.c)[0], down = [...moved].sort((a, b) => a.c - b.c)[0];
    if (up && up.c >= 15) out.push({ tone: "good", text: `أكثر واحد تحسّن: ${up.x.name} (▲${f(up.c)}% في الوزن)` });
    if (down && down.c <= -15) out.push({ tone: "bad", text: `أكثر واحد نقص: ${down.x.name} (▼${f(-down.c)}% في الوزن)` });
    const enough = people.filter((x) => x.m.invoices >= 5);
    const noCust = enough.filter((x) => custOf(x.m) < 30), noCard = enough.filter((x) => x.m.cardPct === 0);
    const cheap = people.filter((x) => notesFor(x, avgGrams).some((n) => n.tone === "bad" && n.text.includes("أرخص من فرعه")));
    if (noCust.length) out.push({ tone: "bad", text: `ما يسجّلوش اسم ورقم الزبون: ${noCust.map((x) => x.name).join("، ")}` });
    if (noCard.length) out.push({ tone: "bad", text: `ما يستعملوش بطاقة الولاء: ${noCard.map((x) => x.name).join("، ")}` });
    if (cheap.length) out.push({ tone: "bad", text: `يبيعوا أرخص من فرعهم: ${cheap.map((x) => x.name).join("، ")}` });
    const delP = [...opsMap.values()].reduce((a, o) => a + o.deleted_printed, 0);
    if (delP) out.push({ tone: "bad", text: `${delP} فاتورة انمسحت بعد ما انطبعت (لازم فاتورة رجوع)` });
    const noClose = [...opsMap.values()].filter((o) => o.closing_days < o.days * 0.8);
    if (noClose.length) out.push({ tone: "bad", text: `الإقفال اليومي ناقص في ${noClose.length} فرع من ${opsMap.size}` });
    if (opsMap.size && [...opsMap.values()].every((o) => !o.expenses_n)) out.push({ tone: "info", text: "ولا فرع سجّل مصروفات في التطبيق" });
    const lateB = [...entryMap.values()].filter((e) => e.level !== "ok");
    if (lateB.length) out.push({ tone: "bad", text: `فروع تسجّل الفواتير بعد ما يمشي الزبون: ${lateB.map((e) => `${blockOf(e.code)?.short ?? e.code} (${e.pct}% في وقتها)`).join("، ")}` });
    const credit = [...opsMap.values()].reduce((a, o) => a + o.credit_lyd, 0), paid = [...opsMap.values()].reduce((a, o) => a + o.credit_paid_lyd, 0);
    if (credit) out.push({ tone: "info", text: `انباع بالآجل ${f(credit)} د.ل — اتسجّل سداد ${f(paid)} د.ل` });
    if (staff.unsold.length) out.push({ tone: "info", text: `موظفين ما عندهمش بيع باسمهم: ${staff.unsold.map((u) => u.name).join("، ")}` });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branches, people, opsMap, entryMap, staff.unsold, ym]);

  // ===== التصدير =====
  const text = useMemo(() => {
    const L: string[] = [`تقرير شهر ${monthName(ym)}`, `(من ${from} لـ ${to})`, "", "الخلاصة:", ...summary.map((x) => `• ${x.text}`)];
    L.push("", "الفروع:");
    for (const r of branches) {
      const e = entryMap.get(r.id), o = opsMap.get(r.id), c = chg(r.m.grams, r.prev?.grams);
      L.push("", `${r.name}: ${f(r.m.grams)} جم${c !== null ? ` (${c >= 0 ? "+" : ""}${f(c)}%)` : ""} · ${f(r.m.invoices)} فاتورة · ${f(lyd(r.m))} د.ل`,
        `  الجرام 18: ${f(r.m.p18)} · 21: ${f(r.m.p21)} · فوق الذهب ${f(r.m.abovePerGram)} د.ل/جم`,
        `  اسم ورقم ${f(custOf(r.m))}% · ولاء ${r.m.cardPct === null ? "—" : `${f(r.m.cardPct)}%`} · في وقتها ${e ? `${e.pct}%` : "—"}`
        + (o ? ` · إقفال ${o.closing_days}/${o.days} · ممسوحة بعد الطباعة ${o.deleted_printed} · آجل ${f(o.credit_lyd)} د.ل` : ""));
      const bad = branchNotes(r.m, r.prev, o, e, blockOf(r.id)).filter((n) => n.tone === "bad");
      if (bad.length) L.push(`  ينتبهله: ${bad.map((n) => n.text).join("، ")}`);
    }
    L.push("", "الموظفين (بالنقاط):");
    [...people].sort((a, b) => b.score - a.score).forEach((r, i) => {
      const bad = notesFor(r, avgGrams).filter((n) => n.tone === "bad");
      L.push(`${i + 1}. ${r.name} (${r.sub.replace(/^\d+\s*-\s*/, "")}) — ${r.score} نقطة · ${f(r.m.grams)} جم · 18: ${f(r.m.p18)} · اسم ورقم ${f(custOf(r.m))}%`
        + `${r.ev?.final != null ? ` · تقييم ${r.ev.final.toFixed(1)}` : ""}${bad.length ? `\n   ينتبهله: ${bad.map((n) => n.text).join("، ")}` : ""}`);
    });
    if (board) L.push("", summaryText(board, entryById.data));
    return L.join("\n");
  }, [ym, from, to, summary, branches, people, entryMap, opsMap, board, entryById.data, avgGrams]); // eslint-disable-line react-hooks/exhaustive-deps

  const downloadCsv = () => {
    const rows: unknown[][] = [[`تقرير شهر ${monthName(ym)}`], [], ["الفروع"],
      ["الفرع", "الوزن جم", "تغيير الوزن %", "الفواتير", "القيمة د.ل", "الجرام 18", "الجرام 21", "فوق الذهب للجرام", "اسم ورقم %", "ولاء %", "جدد", "رجعوا",
        "في وقتها %", "ممسوحة", "بعد الطباعة", "معدّلة", "مرتجعات", "بلا باركود %", "آجل", "آجل د.ل", "سداد د.ل", "إقفال (أيام)", "أيام الشهر", "مصروفات", "صيانة دخلت", "صيانة متأخرة", "بلاغات قطع", "جرد", "تقييم الموظفين"]];
    for (const r of branches) {
      const e = entryMap.get(r.id), o = opsMap.get(r.id), b = blockOf(r.id);
      rows.push([r.name, n1(r.m.grams, 1), n1(chg(r.m.grams, r.prev?.grams)), r.m.invoices, n1(lyd(r.m)), n1(r.m.p18), n1(r.m.p21), n1(r.m.abovePerGram), n1(custOf(r.m)), n1(r.m.cardPct), r.m.newCust, r.m.repeatCust,
        e?.pct ?? "", o?.deleted_inv ?? "", o?.deleted_printed ?? "", o?.edited_inv ?? "", o?.returns_n ?? "", n1(r.m.untaggedPct, 1), o?.credit_inv ?? "", o?.credit_lyd ?? "", o?.credit_paid_lyd ?? "",
        o?.closing_days ?? "", o?.days ?? "", o?.expenses_n ?? "", o?.repairs_in ?? "", o?.repairs_late ?? "", o?.stock_reports ?? "", o?.counts_n ?? "", n1(b?.evalAvg ?? null, 1)]);
    }
    rows.push([], ["الموظفين"],
      ["الاسم", "الفرع", "النقاط", "الوزن جم", "تغيير الوزن %", "الفواتير", "وزن الفاتورة", "من وزن فرعه %", "الجرام 18", "فرعه 18", "الجرام 21", "فرعه 21", "فوق الذهب للجرام", "تحت السعر %", "الخصم %",
        "اسم ورقم %", "ولاء %", "جدد", "رجعوا", "في وقتها %", "ممسوحة", "بعد الطباعة", "معدّلة", "بلا باركود %", "مرتجعات", "آجل", "آجل د.ل", "قطع قديمة", "تقييم زملائه", "غياب", "ينتبهله", "يحسب له"]);
    for (const r of [...people].sort((a, b) => b.score - a.score)) {
      const m = r.m, ns = notesFor(r, avgGrams);
      rows.push([r.name, r.sub, r.score, n1(m.grams, 1), n1(chg(m.grams, r.prev?.grams)), m.invoices, n1(m.avgInv, 1), n1(m.share), n1(m.p18), n1(m.b18), n1(m.p21), n1(m.b21), n1(m.abovePerGram), n1(m.lowPricePct), n1(m.discountPct, 1),
        n1(custOf(m)), n1(m.cardPct), m.newCust, m.repeatCust, n1(m.entryPct), m.deleted, m.deletedPrinted, m.edited, n1(m.untaggedPct, 1), m.returns, m.creditInv, n1(m.creditLyd), m.oldPieces,
        r.ev?.final != null ? n1(r.ev.final, 1) : "", r.ev?.absences ?? "", ns.filter((x) => x.tone === "bad").map((x) => x.text).join(" | "), ns.filter((x) => x.tone === "good").map((x) => x.text).join(" | ")]);
    }
    const csv = "﻿" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = `تقرير-${ym}.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const loading = staff.q.isLoading || br.q.isLoading || ops.isLoading;
  const error = staff.q.error ?? br.q.error ?? ops.error;

  return (
    <div className="mx-auto max-w-5xl space-y-4" dir="rtl">
      <Card className="space-y-2 p-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="text-xl font-bold">تقرير شهر {monthName(ym)}</h1>
          <span className="text-xs text-muted-foreground">من {from} لـ {to} · مقارنة بـ{monthName(prevMonth(ym))}</span>
        </div>
        <div className="print:hidden"><MonthPicker value={period} onChange={setPeriod} /></div>
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 print:hidden">
          <Button size="sm" variant="outline" disabled={loading} onClick={() => { void navigator.clipboard.writeText(text); toast.success("انسخ التقرير"); }}><Copy className="ml-1 size-4" />نسخ</Button>
          <Button size="sm" variant="outline" disabled={loading} asChild>
            <a href={`https://wa.me/?text=${encodeURIComponent(text.slice(0, 6000))}`} target="_blank" rel="noreferrer"><MessageCircle className="ml-1 size-4" />واتساب</a>
          </Button>
          <Button size="sm" variant="outline" disabled={loading} onClick={downloadCsv}><Download className="ml-1 size-4" />Excel</Button>
          <Button size="sm" variant="outline" disabled={loading} onClick={() => window.print()}><Printer className="ml-1 size-4" />طباعة / PDF</Button>
        </div>
      </Card>

      {loading ? (
        <div className="flex justify-center py-16"><Loader2 className="size-6 animate-spin text-primary" /></div>
      ) : error ? (
        <Card className="p-4 text-sm text-destructive">تعذّر التحميل: {(error as Error).message}</Card>
      ) : (
        <>
          <Section title="الخلاصة" sub="أهم الحاجات في الشهر — 🟩 مزيان، 🟥 يحتاج متابعة.">
            <Card className="space-y-1.5 p-3">
              {summary.map((x) => (
                <p key={x.text} className={`rounded-md px-2 py-1 text-sm ${NOTE_CLS[x.tone]}`}>{x.text}</p>
              ))}
            </Card>
          </Section>

          <Section title="الفروع" sub="المبيعات، السعر الحقيقي للجرام، الزبائن، الانضباط، التشغيل، والفريق — لكل فرع.">
            <div className="grid gap-2 lg:grid-cols-2">
              {branches.map((r) => <BranchReport key={r.id} r={r} o={opsMap.get(r.id)} e={entryMap.get(r.id)} b={blockOf(r.id)} />)}
            </div>
          </Section>

          <Section title="المشرفين" sub="درجتهم من موظفينهم، التزامهم بالتقييم اليومي، وتسجيل فواتير فرعهم والإقفال.">
            <Supervisors blocks={blocks} entry={entryMap} ops={opsMap} />
          </Section>

          <Section title="الموظفين" sub="كرت كامل لكل واحد: البيع، السعر، الزبائن، الانضباط، والتقييم — والملاحظات فوقه.">
            <FullList rows={people} unsold={staff.unsold} showEval />
          </Section>

          {board && (
            <Section title="نتيجة التقييم" sub="من تقييمهم لبعض (المشرف والموظفين) — التقييم الذاتي ما يدخلش.">
              <Card className="whitespace-pre-wrap p-3 text-sm leading-relaxed">{summaryText(board, entryById.data)}</Card>
            </Section>
          )}

          <Card className="space-y-1 p-3 text-xs text-muted-foreground">
            <p className="font-bold text-foreground">من وين الأرقام</p>
            <p>المبيعات والأسعار والزبائن من فواتير أمارسوفت (البيعات المشتركة في مجموع الفرع بس، مش في ترتيب الموظفين). «في وقتها» = الفاتورة تسجّلت يوم البيع وانطبعت للزبون.</p>
            <p>الإقفال، المصروفات، الصيانة، البلاغات، الجرد وشراء الذهب من التطبيق — لو الفرع ما يستعملهاش تطلع صفر.</p>
            <p>التقييم من لوحة التقييم (تقييمهم لبعض). النقاط من 100 بنفس أوزان «أرقام البائعين».</p>
          </Card>
        </>
      )}
    </div>
  );
}

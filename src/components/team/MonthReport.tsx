// «تقرير الشهر»: صفحة وحدة فيها كل شي يتقيّم على الفروع والموظفين لشهر — للمدير العام أول كل شهر.
//  • الخلاصة: المجموع والتغيير عن الشهر اللي قبله، الأحسن والأضعف، واللي يحتاج متابعة.
//  • الفروع: المبيعات، السعر الحقيقي للجرام، الزبائن والولاء، الانضباط (التسجيل في وقته، الممسوح والمعدّل، الآجل)،
//    والتشغيل (الإقفال اليومي، المصروفات، الصيانة، البلاغات، الجرد، شراء الذهب)، والفريق (التقييم والمشرف).
//  • المشرفين: درجتهم من موظفينهم، التزامهم بالتقييم اليومي، وتسجيل فرعهم.
//  • الموظفين: جدول ترتيب، وكرت كامل لكل واحد (نفس «أرقام البائعين»).  • نتيجة التقييم من زملائهم.
//  • الفروع جنب بعض (جدول بالمجموع)، ورسم آخر 12 شهر، وسعر الذهب الخام، والربح بالدينار، والمخزون، والديون المفتوحة.
// مصمّمة للابتوب (العرض على مجلس الإدارة) والآيباد والتليفون: الجداول تساع، والكروت عمودين ولا ثلاثة على الشاشة العريضة.
// يتنسخ ولا يتبعت واتساب ولا يتحمّل Excel ولا يتطبع. نفس الحساب اللي في «أرقام البائعين» و«المقارنة».
import { useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Copy, Download, Loader2, MessageCircle, Printer } from "lucide-react";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import MonthPicker from "@/components/MonthPicker";
import UncertainStock from "@/components/stock/UncertainStock";
import { sumUncertain, uncertainBy, UNCERTAIN_LABEL, useUncertainStock } from "@/lib/stockPresence";
import { usePeriodParam } from "@/hooks/usePeriodParam";
import { sb, periodDays, prevMonth, monthName, tripoliToday, isMonthPeriod, type Period } from "@/lib/amarsoft";
import { useEntryLag, useEntryLagByBranchId, type EntryStat } from "@/lib/entryLag";
import { summaryText } from "@/lib/evalBoard";
import { FullList, StatGrid, f, loadWeights, notesFor, useStaffNumbers, type M, type Note, type Who } from "@/pages/StaffEval";
import type { Block } from "@/components/team/teamBlocks";

export type Ops = {
  branch_code: string; days: number; closing_days: number; cash_diff_lyd: number; expenses_n: number; expenses_lyd: number;
  repairs_in: number; repairs_delivered: number; repairs_late: number; reorders_n: number; transfers_out: number; transfers_in: number;
  stock_reports: number; counts_n: number; count_scans: number; buybacks_n: number; buybacks_grams: number; reservations_n: number;
  deleted_inv: number; deleted_printed: number; edited_inv: number; returns_n: number; credit_inv: number; credit_lyd: number; credit_paid_lyd: number;
};

type Stock = { branch_code: string; pieces: number; grams: number; g18: number; g21: number; old_pieces: number; old_grams: number };
type Debt = { branch_code: string; n: number; open: number };
type TrendRow = { ym: string; branch_code: string; grams: number; lyd: number; invoices: number };
type GoldRow = { ym: string; raw18: number; raw21: number; days: number };
const num = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === "string" && k !== "branch_code" && k !== "ym" ? Number(v) : v])) as T;

const chg = (cur: number, prev: number | undefined) => (prev && prev > 0 ? ((cur - prev) / prev) * 100 : null);
const lyd = (m: M) => m.pricePerGram * m.grams;
const custOf = (m: M) => m.custPct ?? m.phonePct;
const NOTE_CLS: Record<Note["tone"], string> = {
  good: "bg-green-100 text-green-800 dark:bg-green-950/50 dark:text-green-300",
  bad: "bg-red-100 text-red-800 dark:bg-red-950/50 dark:text-red-300",
  info: "bg-muted text-muted-foreground",
};

/** ملاحظات الفرع: اللي يحسب له واللي ينتبهله. */
export function branchNotes(m: M, prev: M | undefined, o: Ops | undefined, e: EntryStat | undefined, b: Block | undefined): Note[] {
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

function BranchReport({ r, o, e, b, st, d }: { r: Who; o?: Ops; e?: EntryStat; b?: Block; st?: Stock; d?: Debt }) {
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
      <StatGrid title="الربح والفلوس" items={[
        { label: "الربح فوق الذهب", value: f(m.profitLyd), sub: m.valuedPct !== null && m.valuedPct < 95 ? `د.ل (من ${f(m.valuedPct)}% من الوزن)` : "د.ل" },
        { label: "كاش", value: f(m.cashLyd), sub: "د.ل" },
        { label: "حوالة وبطاقة", value: f(m.bankLyd), sub: "د.ل" },
        { label: "ديون مفتوحة (كلها)", value: d ? f(d.open) : "0", sub: d ? `${d.n} فاتورة` : null, tone: d && d.open > 0 ? "bad" : "" },
        { label: "آجل الشهر", value: f(o?.credit_lyd ?? m.creditLyd), sub: "د.ل" },
        { label: "سداد الشهر", value: f(o?.credit_paid_lyd ?? 0), sub: "مسجّل في التطبيق" },
      ]} />
      {st && (
        <StatGrid title="المخزون (توا)" items={[
          { label: "القطع", value: f(st.pieces) },
          { label: "الوزن", value: f(st.grams), sub: "جم" },
          { label: "18 · 21", value: `${f(st.g18)} · ${f(st.g21)}`, sub: "جم" },
          { label: "قديم +6 شهور", value: f(st.old_pieces), sub: `${f(st.pieces ? (st.old_pieces / st.pieces) * 100 : 0)}% من القطع`, tone: st.pieces && st.old_pieces / st.pieces > 0.6 ? "bad" : "" },
          { label: "الوزن القديم", value: f(st.old_grams), sub: "جم" },
          { label: "باع من القديم", value: f(m.oldPieces), sub: "قطعة الشهر هذا" },
        ]} />
      )}
      {st && <UncertainStock branch={r.id} />}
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

// ===== الرسم: آخر 12 شهر =====
// ألوان الفروع ثابتة لكل فرع (مش حسب الترتيب) — أول 4 ألوان من الباليتة المجرّبة (أزرق، برتقالي، أخضر مزرق، أصفر)،
// ودرجة ثانية للوضع الليلي.
const BR_COLOR: Record<string, string> = { "01": "var(--br1)", "02": "var(--br2)", "03": "var(--br3)", "05": "var(--br4)" };
const BR_VARS = "[--br1:#257de0] [--br2:#f47230] [--br3:#00b894] [--br4:#f2a600] dark:[--br1:#338ced] dark:[--br2:#e76624] dark:[--br3:#00a888] dark:[--br4:#d28e05]";
const shortYm = (ym: string) => `${Number(ym.slice(5, 7))}/${ym.slice(2, 4)}`;

function TrendCharts({ trend, gold, names }: { trend: TrendRow[]; gold: GoldRow[]; names: Map<string, string> }) {
  const [metric, setMetric] = useState<"grams" | "lyd">("grams");
  const codes = [...new Set(trend.map((t) => t.branch_code))].sort();
  const months = [...new Set(trend.map((t) => t.ym))].sort();
  const data = months.map((ym) => Object.fromEntries([["ym", shortYm(ym)], ...codes.map((c) => [c, trend.find((t) => t.ym === ym && t.branch_code === c)?.[metric] ?? 0])]));
  const goldData = gold.map((g) => ({ ym: shortYm(g.ym), raw18: g.raw18 }));
  const tip = { contentStyle: { background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 8, fontSize: 12, direction: "rtl" as const }, labelStyle: { color: "hsl(var(--foreground))" } };
  return (
    <div className={`grid gap-2 lg:grid-cols-3 ${BR_VARS}`}>
      <Card className="p-3 lg:col-span-2 break-inside-avoid">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <p className="font-bold">آخر 12 شهر — {metric === "grams" ? "الوزن المباع (جم)" : "قيمة المبيعات (د.ل)"} لكل فرع</p>
          <div className="flex gap-1 print:hidden">
            <Button size="sm" className="h-7 text-xs" variant={metric === "grams" ? "default" : "outline"} onClick={() => setMetric("grams")}>الوزن</Button>
            <Button size="sm" className="h-7 text-xs" variant={metric === "lyd" ? "default" : "outline"} onClick={() => setMetric("lyd")}>القيمة</Button>
          </div>
        </div>
        <div className="h-64 sm:h-72" dir="ltr">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
              <XAxis dataKey="ym" tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} tickLine={false} axisLine={{ stroke: "hsl(var(--border))" }} />
              <YAxis tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} tickLine={false} axisLine={false} width={56}
                tickFormatter={(v: number) => (v >= 1_000_000 ? `${(v / 1_000_000).toFixed(1)}M` : v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))} />
              <Tooltip {...tip} formatter={(v: number, k: string) => [f(v), names.get(k) ?? k]} />
              <Legend formatter={(k: string) => <span className="text-xs text-foreground">{names.get(k) ?? k}</span>} />
              {codes.map((c) => <Line key={c} type="monotone" dataKey={c} stroke={BR_COLOR[c] ?? "hsl(var(--muted-foreground))"} strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 5 }} isAnimationActive={false} />)}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </Card>
      <Card className="p-3 break-inside-avoid">
        <p className="mb-2 font-bold">سعر الجرام الخام عيار 18 (د.ل)</p>
        {goldData.length ? (
          <div className="h-56 sm:h-64" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={goldData} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                <XAxis dataKey="ym" tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} tickLine={false} axisLine={{ stroke: "hsl(var(--border))" }} />
                <YAxis domain={["dataMin - 30", "dataMax + 30"]} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} tickLine={false} axisLine={false} width={44} />
                <Tooltip {...tip} formatter={(v: number) => [`${f(v)} د.ل`, "متوسط الشهر"]} />
                <Line type="monotone" dataKey="raw18" stroke="hsl(var(--primary))" strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        ) : <p className="text-sm text-muted-foreground">ما فيش أسعار مسجّلة.</p>}
        <p className="mt-1 text-[11px] text-muted-foreground">الأونصة العالمية × دولار السوق ÷ 31.1 × 0.75 — لو القيمة طلعت والوزن لا، يمكن السبب غلاء الذهب.</p>
      </Card>
    </div>
  );
}

// ===== الفروع جنب بعض =====
type MRow = { group?: string; label: string; get: (code: string) => number | null; fmt?: (v: number) => string; better?: "high" | "low"; total?: "sum" | "none" | ((codes: string[]) => number | null) };
function BranchMatrix({ codes, names, rows }: { codes: string[]; names: Map<string, string>; rows: MRow[] }) {
  const fm = (r: MRow, v: number | null) => (v === null || !Number.isFinite(v) ? "—" : r.fmt ? r.fmt(v) : f(v));
  return (
    <Card className="overflow-hidden p-0 break-inside-avoid">
      <div className="overflow-x-auto">
        <table className="w-full text-[11px] tabular-nums sm:text-sm">
          <thead>
            <tr className="bg-muted/60">
              <th className="sticky right-0 z-10 bg-muted px-2 py-2 text-right font-semibold" />
              {codes.map((c) => <th key={c} className="px-1 py-2 text-center font-semibold"><span className="block text-[9px] text-muted-foreground sm:text-[10px]">{c}</span>{(names.get(c) ?? c).replace(/^\d+\s*-\s*/, "").replace(/^حي\s+/, "")}</th>)}
              <th className="bg-muted px-1 py-2 text-center font-bold">المجموع</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, ri) => {
              if (r.group) return <tr key={`g-${r.group}`} className="border-t bg-muted/30"><td colSpan={codes.length + 2} className="px-2 py-1 text-[11px] font-bold text-primary sm:text-xs">{r.group}</td></tr>;
              const vals = codes.map((c) => r.get(c));
              const valid = vals.filter((v): v is number => v !== null && Number.isFinite(v));
              const hi = r.better && valid.length > 1 ? Math.max(...valid) : null, lo = r.better && valid.length > 1 ? Math.min(...valid) : null;
              const tot = r.total === "none" ? null : typeof r.total === "function" ? r.total(codes) : valid.reduce((a, b) => a + b, 0);
              return (
                // «الوزن (جم)» يتعاود (البيع والمخزون) — المفتاح برقم السطر.
                <tr key={`${ri}-${r.label}`} className="border-t">
                  <td className="sticky right-0 z-10 whitespace-nowrap bg-card px-2 py-1.5 font-medium">{r.label}</td>
                  {vals.map((v, i) => {
                    const best = v !== null && hi !== lo && v === (r.better === "high" ? hi : lo);
                    const worst = v !== null && hi !== lo && v === (r.better === "high" ? lo : hi);
                    return <td key={codes[i]} className={`px-1 py-1.5 text-center font-semibold ${best ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" : worst ? "bg-red-500/10 text-red-700 dark:text-red-300" : ""}`}>{fm(r, v)}</td>;
                  })}
                  <td className="bg-muted/40 px-1 py-1.5 text-center font-bold">{tot === null ? "" : fm(r, tot)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="px-3 py-1.5 text-[10px] text-muted-foreground sm:text-[11px]">في كل سطر: الأخضر الأحسن والأحمر الأضعف. «المجموع» للأعداد، و«الكل» للنسب.</p>
    </Card>
  );
}

// ===== جدول ترتيب الموظفين (مريح على اللابتوب؛ على التليفون أعمدة أقل) =====
function StaffTable({ rows, avgGrams }: { rows: Who[]; avgGrams: number }) {
  const sorted = [...rows].sort((a, b) => b.score - a.score);
  const hide = "hidden md:table-cell";
  const tone = (good: boolean, bad: boolean) => (good ? "text-emerald-700 dark:text-emerald-400" : bad ? "text-red-700 dark:text-red-400" : "");
  return (
    <Card className="overflow-hidden p-0 break-inside-avoid">
      <div className="overflow-x-auto">
        <table className="w-full text-[11px] tabular-nums sm:text-sm">
          <thead className="bg-muted/60 text-[10px] sm:text-xs">
            <tr>
              <th className="px-1 py-2 text-right">#</th>
              <th className="px-1 py-2 text-right">الاسم</th>
              <th className="px-1 py-2">النقاط</th>
              <th className="px-1 py-2">الوزن</th>
              <th className="px-1 py-2">التغيير</th>
              <th className="px-1 py-2">الجرام 18<span className="block font-normal text-muted-foreground">(فرعه)</span></th>
              <th className={`px-1 py-2 ${hide}`}>الربح</th>
              <th className={`px-1 py-2 ${hide}`}>اسم ورقم</th>
              <th className={`px-1 py-2 ${hide}`}>الولاء</th>
              <th className={`px-1 py-2 ${hide}`}>في وقتها</th>
              <th className={`px-1 py-2 ${hide}`}>تقييم</th>
              <th className="px-1 py-2">ينتبهله</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((r, i) => {
              const m = r.m, c = chg(m.grams, r.prev?.grams), bad = notesFor(r, avgGrams).filter((n) => n.tone === "bad").length;
              return (
                <tr key={r.id} className="border-t">
                  <td className="px-1 py-1.5 text-muted-foreground">{i + 1}</td>
                  <td className="px-1 py-1.5"><span className="font-semibold">{r.name}</span><span className="block text-[10px] text-muted-foreground">{r.sub.replace(/^\d+\s*-\s*/, "")}</span></td>
                  <td className={`px-1 py-1.5 text-center font-black ${tone(r.score >= 65, r.score < 35)}`}>{r.score}</td>
                  <td className="px-1 py-1.5 text-center">{f(m.grams)}</td>
                  <td className={`px-1 py-1.5 text-center ${tone((c ?? 0) >= 15, (c ?? 0) <= -15)}`}>{c === null ? "—" : `${c >= 0 ? "+" : ""}${f(c)}%`}</td>
                  <td className={`px-1 py-1.5 text-center ${tone(m.p18 !== null && !!m.b18 && m.p18 > m.b18 * 1.02, m.p18 !== null && !!m.b18 && m.p18 < m.b18 * 0.98)}`}>{f(m.p18)}<span className="block text-[9px] text-muted-foreground">{m.b18 ? f(m.b18) : ""}</span></td>
                  <td className={`px-1 py-1.5 text-center ${hide}`}>{f(m.profitLyd)}</td>
                  <td className={`px-1 py-1.5 text-center ${hide} ${tone(custOf(m) >= 70, m.invoices >= 5 && custOf(m) < 30)}`}>{f(custOf(m))}%</td>
                  <td className={`px-1 py-1.5 text-center ${hide} ${tone((m.cardPct ?? 0) >= 20, m.invoices >= 5 && m.cardPct === 0)}`}>{m.cardPct === null ? "—" : `${f(m.cardPct)}%`}</td>
                  <td className={`px-1 py-1.5 text-center ${hide} ${tone((m.entryPct ?? 0) >= 80, m.entryPct !== null && m.entryPct < 50)}`}>{m.entryPct === null ? "—" : `${f(m.entryPct)}%`}</td>
                  <td className={`px-1 py-1.5 text-center ${hide}`}>{r.ev?.final != null ? r.ev.final.toFixed(1) : "—"}</td>
                  <td className={`px-1 py-1.5 text-center font-bold ${bad ? "text-red-700 dark:text-red-400" : "text-muted-foreground"}`}>{bad || "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="px-3 py-1.5 text-[10px] text-muted-foreground sm:text-[11px]">«ينتبهله» = عدد الملاحظات الحمراء في كرته تحت. على التليفون بعض الأعمدة مخفية — كاملة في الكروت ولا على اللابتوب.</p>
    </Card>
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

/** أرقام التشغيل لكل فرع في فترة (الإقفال، المصروفات، الصيانة، الممسوح والمعدّل، الآجل…). */
export function useReportOps(from: string, to: string) {
  return useQuery({
    queryKey: ["month-report-ops", from, to],
    queryFn: async () => {
      const { data, error } = await sb.rpc("month_report_ops", { p_from: from, p_to: to });
      if (error) throw error;
      return new Map(((data ?? []) as Ops[]).map((o) => [o.branch_code, Object.fromEntries(Object.entries(o).map(([k, v]) => [k, k === "branch_code" ? v : Number(v)])) as Ops]));
    },
  });
}

export default function MonthReport() {
  const today = tripoliToday();
  // أول 10 أيام في الشهر: التقرير على الشهر اللي فات (اللي خلص). بعدها: الشهر الحالي لين اليوم.
  const [period, setPeriod] = usePeriodParam<Period>(() => `m:${today.slice(0, 7)}`);
  const ym = isMonthPeriod(period) ? period.slice(2) : today.slice(0, 7);
  const { from, to } = periodDays(period);
  const weights = useMemo(loadWeights, []);
  const staff = useStaffNumbers(period, "staff", "all", weights);
  const br = useStaffNumbers(period, "branches", "all", weights);
  const entry = useEntryLag(from, to);
  const entryById = useEntryLagByBranchId(`${ym}-01`);
  const ops = useReportOps(from, to);

  const extra = useQuery({
    queryKey: ["month-report-extra", to],
    queryFn: async () => {
      const [t, g, st, dbt] = await Promise.all([
        sb.rpc("month_report_trend", { p_to: to, p_months: 12 }),
        sb.rpc("month_report_gold", { p_to: to, p_months: 13 }),
        sb.rpc("month_report_stock"),
        sb.rpc("credit_debts"),
      ]);
      const debts = new Map<string, Debt>();
      for (const x of (dbt.data ?? []) as { branch_code: string; credit_dirhams: number; paid_dirhams: number }[]) {
        const open = (Number(x.credit_dirhams) - Number(x.paid_dirhams)) / 1000;
        if (open <= 0) continue;
        const cur = debts.get(x.branch_code) ?? { branch_code: x.branch_code, n: 0, open: 0 };
        debts.set(x.branch_code, { ...cur, n: cur.n + 1, open: cur.open + open });
      }
      return {
        trend: ((t.data ?? []) as TrendRow[]).map(num),
        gold: ((g.data ?? []) as GoldRow[]).map(num),
        stock: new Map(((st.data ?? []) as Stock[]).map((x) => [x.branch_code, num(x)])),
        debts,
      };
    },
  });
  const stockMap = extra.data?.stock ?? new Map<string, Stock>();
  // رصيدها صفر وما انباعتش: للفروع اللي في التقرير بس، وما تنزادش على المخزون.
  const uncertainQ = useUncertainStock().data;
  const uncertain = useMemo(() => (uncertainQ ?? []).filter((x) => extra.data?.stock.has(x.branch_code)), [uncertainQ, extra.data]);
  const unMap = useMemo(() => uncertainBy(uncertain, "branch_code"), [uncertain]);
  const debtMap = extra.data?.debts ?? new Map<string, Debt>();
  const goldNow = extra.data?.gold.find((g) => g.ym === ym), goldPrev = extra.data?.gold.find((g) => g.ym === prevMonth(ym));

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
    const profit = branches.reduce((a, r) => a + (r.m.profitLyd ?? 0), 0), pprofit = branches.reduce((a, r) => a + (r.prev?.profitLyd ?? 0), 0);
    const cp = chg(profit, pprofit);
    if (profit) out.push({ tone: cp === null ? "info" : cp >= 0 ? "good" : "bad", text: `الربح فوق قيمة الذهب الخام: ${f(profit)} د.ل${cp !== null ? ` (${cp >= 0 ? "▲" : "▼"}${f(Math.abs(cp))}%)` : ""}` });
    if (goldNow) {
      const cg = goldPrev ? chg(goldNow.raw18, goldPrev.raw18) : null;
      out.push({ tone: "info", text: `سعر الجرام الخام 18 متوسط الشهر ${f(goldNow.raw18)} د.ل${cg !== null ? ` (${cg >= 0 ? "▲" : "▼"}${f(Math.abs(cg), 1)}% عن الشهر اللي قبله)` : ""}` });
    }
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
    const openDebt = [...debtMap.values()].reduce((a, d) => a + d.open, 0), openN = [...debtMap.values()].reduce((a, d) => a + d.n, 0);
    if (openDebt) out.push({ tone: "bad", text: `ديون مفتوحة على الزبائن (كل الوقت): ${f(openDebt)} د.ل في ${openN} فاتورة` });
    const sp = [...stockMap.values()].reduce((a, x) => a + x.pieces, 0), sg = [...stockMap.values()].reduce((a, x) => a + x.grams, 0), so = [...stockMap.values()].reduce((a, x) => a + x.old_pieces, 0);
    if (sp) out.push({ tone: so / sp > 0.6 ? "bad" : "info", text: `المخزون توا: ${f(sp)} قطعة · ${f(sg)} جم — منها ${f((so / sp) * 100)}% قاعدة أكثر من 6 شهور` });
    const un = sumUncertain(uncertain);
    if (un.pieces) out.push({ tone: "info", text: `${UNCERTAIN_LABEL} في أمارسوفت: ${f(un.pieces)} قطعة · ${f(un.grams)} جم — مش محسوبة في المخزون، تحتاج تشييك في المحل` });
    if (staff.unsold.length) out.push({ tone: "info", text: `موظفين ما عندهمش بيع باسمهم: ${staff.unsold.map((u) => u.name).join("، ")}` });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branches, people, opsMap, entryMap, staff.unsold, ym, stockMap, uncertain, debtMap, goldNow, goldPrev]);

  const codes = branches.map((r) => r.id);
  const names = new Map(branches.map((r) => [r.id, r.name]));
  const bm = (c: string) => branches.find((r) => r.id === c)?.m;
  const pctTotal = (num_: (m: M) => number, den: (m: M) => number) => () => { const d = branches.reduce((a, r) => a + den(r.m), 0); return d ? (branches.reduce((a, r) => a + num_(r.m), 0) / d) * 100 : null; };
  const p = (v: number) => `${f(v)}%`;
  const matrixRows: MRow[] = [
    { group: "البيع", label: "", get: () => null },
    { label: "الوزن (جم)", get: (c) => bm(c)?.grams ?? null, better: "high" },
    { label: "التغيير عن الشهر اللي قبله", get: (c) => { const r = branches.find((x) => x.id === c); return r ? chg(r.m.grams, r.prev?.grams) : null; }, fmt: (v) => `${v >= 0 ? "+" : ""}${f(v)}%`, better: "high",
      total: () => chg(branches.reduce((a, r) => a + r.m.grams, 0), branches.reduce((a, r) => a + (r.prev?.grams ?? 0), 0)) },
    { label: "القيمة (د.ل)", get: (c) => { const m = bm(c); return m ? lyd(m) : null; }, better: "high" },
    { label: "الربح فوق الذهب (د.ل)", get: (c) => bm(c)?.profitLyd ?? null, better: "high" },
    { label: "الفواتير", get: (c) => bm(c)?.invoices ?? null, better: "high" },
    { label: "وزن الفاتورة (جم)", get: (c) => bm(c)?.avgInv ?? null, fmt: (v) => f(v, 1), better: "high", total: () => { const g = branches.reduce((a, r) => a + r.m.grams, 0), i = branches.reduce((a, r) => a + r.m.invoices, 0); return i ? g / i : null; } },
    { group: "السعر", label: "", get: () => null },
    { label: "الجرام 18 (د.ل)", get: (c) => bm(c)?.p18 ?? null, better: "high", total: () => { const g = branches.reduce((a, r) => a + r.m.g18, 0); return g ? branches.reduce((a, r) => a + (r.m.p18 ?? 0) * r.m.g18, 0) / g : null; } },
    { label: "الجرام 21 (د.ل)", get: (c) => bm(c)?.p21 ?? null, better: "high", total: () => { const g = branches.reduce((a, r) => a + r.m.g21, 0); return g ? branches.reduce((a, r) => a + (r.m.p21 ?? 0) * r.m.g21, 0) / g : null; } },
    { label: "فوق الذهب للجرام (د.ل)", get: (c) => bm(c)?.abovePerGram ?? null, better: "high", total: "none" },
    { label: "الخصم", get: (c) => bm(c)?.discountPct ?? null, fmt: (v) => `${f(v, 1)}%`, better: "low", total: "none" },
    { group: "الزبائن", label: "", get: () => null },
    { label: "اسم ورقم الزبون", get: (c) => { const m = bm(c); return m ? custOf(m) : null; }, fmt: p, better: "high", total: pctTotal((m) => (custOf(m) / 100) * m.invoices, (m) => m.invoices) },
    { label: "بطاقة الولاء", get: (c) => bm(c)?.cardPct ?? null, fmt: p, better: "high", total: "none" },
    { label: "زبائن جدد", get: (c) => bm(c)?.newCust ?? null, better: "high" },
    { label: "زبائن رجعوا", get: (c) => bm(c)?.repeatCust ?? null, better: "high" },
    { group: "الفلوس والديون", label: "", get: () => null },
    { label: "كاش (د.ل)", get: (c) => bm(c)?.cashLyd ?? null },
    { label: "حوالة وبطاقة (د.ل)", get: (c) => bm(c)?.bankLyd ?? null },
    { label: "آجل الشهر (د.ل)", get: (c) => opsMap.get(c)?.credit_lyd ?? null, better: "low" },
    { label: "ديون مفتوحة كلها (د.ل)", get: (c) => debtMap.get(c)?.open ?? 0, better: "low" },
    { group: "الانضباط", label: "", get: () => null },
    { label: "الفواتير في وقتها", get: (c) => entryMap.get(c)?.pct ?? null, fmt: p, better: "high", total: () => { const xs = [...entryMap.values()]; const n_ = xs.reduce((a, e) => a + e.invoices, 0); return n_ ? (xs.reduce((a, e) => a + e.onTime, 0) / n_) * 100 : null; } },
    { label: "ممسوحة بعد الطباعة", get: (c) => opsMap.get(c)?.deleted_printed ?? null, better: "low" },
    { label: "معدّلة بعد التسجيل", get: (c) => opsMap.get(c)?.edited_inv ?? null, better: "low" },
    { label: "بلا باركود", get: (c) => bm(c)?.untaggedPct ?? null, fmt: (v) => `${f(v, 1)}%`, better: "low", total: "none" },
    { group: "التشغيل", label: "", get: () => null },
    { label: "أيام الإقفال اليومي", get: (c) => opsMap.get(c)?.closing_days ?? null, better: "high" },
    { label: "مصروفات مسجّلة", get: (c) => opsMap.get(c)?.expenses_n ?? null },
    { label: "صيانة دخلت", get: (c) => opsMap.get(c)?.repairs_in ?? null },
    { label: "صيانة متأخرة", get: (c) => opsMap.get(c)?.repairs_late ?? null, better: "low" },
    { label: "شراء ذهب (جم)", get: (c) => opsMap.get(c)?.buybacks_grams ?? null },
    { group: "المخزون (توا)", label: "", get: () => null },
    { label: "القطع", get: (c) => stockMap.get(c)?.pieces ?? null },
    { label: "الوزن (جم)", get: (c) => stockMap.get(c)?.grams ?? null },
    { label: `${UNCERTAIN_LABEL} (قطع)`, get: (c) => (uncertainQ ? unMap.get(c)?.pieces ?? 0 : null) },
    { label: `${UNCERTAIN_LABEL} (جم)`, get: (c) => (uncertainQ ? unMap.get(c)?.grams ?? 0 : null) },
    { label: "قديم +6 شهور", get: (c) => { const x = stockMap.get(c); return x && x.pieces ? (x.old_pieces / x.pieces) * 100 : null; }, fmt: p, better: "low",
      total: () => { const xs = [...stockMap.values()]; const t = xs.reduce((a, x) => a + x.pieces, 0); return t ? (xs.reduce((a, x) => a + x.old_pieces, 0) / t) * 100 : null; } },
    { group: "الفريق", label: "", get: () => null },
    { label: "تقييم الموظفين (من 5)", get: (c) => blockOf(c)?.evalAvg ?? null, fmt: (v) => v.toFixed(1), better: "high", total: "none" },
    { label: "المشرف قيّم كاملين (يوم)", get: (c) => { const d = blockOf(c)?.duty; return d && d.closed ? d.full : null; }, better: "high", total: "none" },
  ];

  // ===== التصدير =====
  const text = useMemo(() => {
    const L: string[] = [`تقرير شهر ${monthName(ym)}`, `(من ${from} لـ ${to})`, "", "الخلاصة:", ...summary.map((x) => `• ${x.text}`)];
    L.push("", "الفروع:");
    for (const r of branches) {
      const e = entryMap.get(r.id), o = opsMap.get(r.id), c = chg(r.m.grams, r.prev?.grams);
      const st = stockMap.get(r.id), d = debtMap.get(r.id);
      L.push("", `${r.name}: ${f(r.m.grams)} جم${c !== null ? ` (${c >= 0 ? "+" : ""}${f(c)}%)` : ""} · ${f(r.m.invoices)} فاتورة · ${f(lyd(r.m))} د.ل · ربح فوق الذهب ${f(r.m.profitLyd)} د.ل`,
        `  ديون مفتوحة ${f(d?.open ?? 0)} د.ل · المخزون ${f(st?.pieces ?? 0)} قطعة (${f(st?.grams ?? 0)} جم)${unMap.has(r.id) ? ` · ${UNCERTAIN_LABEL} ${f(unMap.get(r.id)!.pieces)} قطعة (${f(unMap.get(r.id)!.grams)} جم)` : ""}`,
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
  }, [ym, from, to, summary, branches, people, entryMap, opsMap, board, entryById.data, avgGrams, stockMap, unMap, debtMap]); // eslint-disable-line react-hooks/exhaustive-deps

  const downloadCsv = () => {
    const rows: unknown[][] = [[`تقرير شهر ${monthName(ym)}`], [], ["الفروع"],
      ["الفرع", "الوزن جم", "تغيير الوزن %", "الفواتير", "القيمة د.ل", "الربح فوق الذهب د.ل", "ديون مفتوحة د.ل", "مخزون قطع", "مخزون جم", `${UNCERTAIN_LABEL} قطع`, `${UNCERTAIN_LABEL} جم`, "مخزون قديم قطع", "الجرام 18", "الجرام 21", "فوق الذهب للجرام", "اسم ورقم %", "ولاء %", "جدد", "رجعوا",
        "في وقتها %", "ممسوحة", "بعد الطباعة", "معدّلة", "مرتجعات", "بلا باركود %", "آجل", "آجل د.ل", "سداد د.ل", "إقفال (أيام)", "أيام الشهر", "مصروفات", "صيانة دخلت", "صيانة متأخرة", "بلاغات قطع", "جرد", "تقييم الموظفين"]];
    for (const r of branches) {
      const e = entryMap.get(r.id), o = opsMap.get(r.id), b = blockOf(r.id);
      const st = stockMap.get(r.id);
      rows.push([r.name, n1(r.m.grams, 1), n1(chg(r.m.grams, r.prev?.grams)), r.m.invoices, n1(lyd(r.m)), n1(r.m.profitLyd), n1(debtMap.get(r.id)?.open ?? 0), st?.pieces ?? "", st?.grams ?? "", uncertainQ ? unMap.get(r.id)?.pieces ?? 0 : "", uncertainQ ? n1(unMap.get(r.id)?.grams ?? 0, 1) : "", st?.old_pieces ?? "", n1(r.m.p18), n1(r.m.p21), n1(r.m.abovePerGram), n1(custOf(r.m)), n1(r.m.cardPct), r.m.newCust, r.m.repeatCust,
        e?.pct ?? "", o?.deleted_inv ?? "", o?.deleted_printed ?? "", o?.edited_inv ?? "", o?.returns_n ?? "", n1(r.m.untaggedPct, 1), o?.credit_inv ?? "", o?.credit_lyd ?? "", o?.credit_paid_lyd ?? "",
        o?.closing_days ?? "", o?.days ?? "", o?.expenses_n ?? "", o?.repairs_in ?? "", o?.repairs_late ?? "", o?.stock_reports ?? "", o?.counts_n ?? "", n1(b?.evalAvg ?? null, 1)]);
    }
    rows.push([], ["الموظفين"],
      ["الاسم", "الفرع", "النقاط", "الوزن جم", "تغيير الوزن %", "الربح فوق الذهب د.ل", "الفواتير", "وزن الفاتورة", "من وزن فرعه %", "الجرام 18", "فرعه 18", "الجرام 21", "فرعه 21", "فوق الذهب للجرام", "تحت السعر %", "الخصم %",
        "اسم ورقم %", "ولاء %", "جدد", "رجعوا", "في وقتها %", "ممسوحة", "بعد الطباعة", "معدّلة", "بلا باركود %", "مرتجعات", "آجل", "آجل د.ل", "قطع قديمة", "تقييم زملائه", "غياب", "ينتبهله", "يحسب له"]);
    for (const r of [...people].sort((a, b) => b.score - a.score)) {
      const m = r.m, ns = notesFor(r, avgGrams);
      rows.push([r.name, r.sub, r.score, n1(m.grams, 1), n1(chg(m.grams, r.prev?.grams)), n1(m.profitLyd), m.invoices, n1(m.avgInv, 1), n1(m.share), n1(m.p18), n1(m.b18), n1(m.p21), n1(m.b21), n1(m.abovePerGram), n1(m.lowPricePct), n1(m.discountPct, 1),
        n1(custOf(m)), n1(m.cardPct), m.newCust, m.repeatCust, n1(m.entryPct), m.deleted, m.deletedPrinted, m.edited, n1(m.untaggedPct, 1), m.returns, m.creditInv, n1(m.creditLyd), m.oldPieces,
        r.ev?.final != null ? n1(r.ev.final, 1) : "", r.ev?.absences ?? "", ns.filter((x) => x.tone === "bad").map((x) => x.text).join(" | "), ns.filter((x) => x.tone === "good").map((x) => x.text).join(" | ")]);
    }
    const csv = "﻿" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = `تقرير-${ym}.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const loading = staff.q.isLoading || br.q.isLoading || ops.isLoading || extra.isLoading;
  const error = staff.q.error ?? br.q.error ?? ops.error;

  return (
    <div className="mx-auto max-w-7xl space-y-4 print:max-w-none" dir="rtl">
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

          <Section title="الفروع جنب بعض" sub="كل الأرقام في جدول واحد — والمجموع على اليسار.">
            <BranchMatrix codes={codes} names={names} rows={matrixRows} />
          </Section>

          {extra.data && (
            <Section title="الاتجاه" sub="آخر 12 شهر لكل فرع، وسعر الذهب الخام في نفس الشهور.">
              <TrendCharts trend={extra.data.trend} gold={extra.data.gold.filter((g) => g.ym >= (extra.data.trend[0]?.ym ?? ""))} names={names} />
            </Section>
          )}

          <Section title="كل فرع بالتفصيل" sub="المبيعات، الربح والفلوس، المخزون، الزبائن، الانضباط، التشغيل، والفريق — وملاحظات تلقائية فوق كل فرع.">
            <div className="grid gap-2 xl:grid-cols-2">
              {branches.map((r) => <BranchReport key={r.id} r={r} o={opsMap.get(r.id)} e={entryMap.get(r.id)} b={blockOf(r.id)} st={stockMap.get(r.id)} d={debtMap.get(r.id)} />)}
            </div>
          </Section>

          <Section title="المشرفين" sub="درجتهم من موظفينهم، التزامهم بالتقييم اليومي، وتسجيل فواتير فرعهم والإقفال.">
            <Supervisors blocks={blocks} entry={entryMap} ops={opsMap} />
          </Section>

          <Section title="ترتيب الموظفين" sub="كل الموظفين في جدول واحد بالنقاط — والتفاصيل الكاملة في الكروت تحته.">
            <StaffTable rows={people} avgGrams={avgGrams} />
          </Section>

          <Section title="الموظفين بالتفصيل" sub="كرت كامل لكل واحد: البيع، السعر، الزبائن، الانضباط، والتقييم — والملاحظات فوقه.">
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

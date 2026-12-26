// الفروع: شن دار كل فرع (مبيعات، وزن، سعر الغرام، مصنعية، مخزون، ممسوح ومعدّل)، وصفحة لكل فرع فيها كل شي
// عليه في مكان واحد: الأرقام، يوم بيوم، موظفينه (المبيعات، فوق الذهب، تسجيل الزبون، التقييم، ومتابعة المشرف)،
// المخزون حسب العيار، والفواتير الممسوحة والمعدّلة — بلا ما تدوّر في صفحات ثانية.
import { fetch21, of21, split21 } from "@/lib/karat21";
import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Building2, CalendarDays, ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import InvoiceChanges from "@/components/amarsoft/InvoiceChanges";
import PosSales from "@/pages/PosSales";
import { BranchCard } from "@/components/team/TeamCompare";
import { useTeamBlocks } from "@/components/team/teamBlocks";
import { monthLabel } from "@/lib/evaluation";
import { sb, periodDays, daysToRange, formatLD, formatGrams, formatTripoli, tripoliToday, type Period } from "@/lib/amarsoft";
import MonthPicker from "@/components/MonthPicker";

type Overview = {
  branch_code: string; branch_id: string; branch_name: string; invoices: number; returns: number; tagged: number;
  grams: number; pure_grams: number; sales_dirhams: number; making_dirhams: number; making_cost_dirhams: number;
  stock_pieces: number; stock_grams: number; salesmen: number; customers: number; deleted: number; edited: number; last_sale: string | null;
  /** عيار 21 (الأندلس والجرابة بس): وزنه بالجرام وقيمته بالدينار — داخل في grams و sales_dirhams. */
  g21: number; s21: number;
};
type Day = { day: string; invoices: number; grams: number; sales_dirhams: number };
type StockRow = { branch_code: string; karat: string | null; pieces: number; grams: number };

// الفترة: وحدة من الجاهزين، ولا يوم معيّن يختاره المدير ("day:YYYY-MM-DD").
type Sel = Period | `day:${string}`;
const PERIODS: { key: Period; label: string }[] = [
  { key: "today", label: "اليوم" }, { key: "week", label: "الأسبوع" }, { key: "month", label: "الشهر" }, { key: "year", label: "السنة" },
];

function shiftDay(ymd: string, n: number) {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const dayOf = (s: Sel) => (s.startsWith("day:") ? s.slice(4) : null);
function bounds(s: Sel) {
  const d = dayOf(s);
  return d ? { from: d, to: d } : periodDays(s as Period);
}
function range(s: Sel) {
  const { from, to } = bounds(s);
  return daysToRange(from, to);
}
const dayTitle = (ymd: string) => new Intl.DateTimeFormat("ar-LY", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${ymd}T12:00:00Z`));

function useOverview(period: Sel) {
  return useQuery({
    queryKey: ["amarsoft-branch-overview", period],
    queryFn: async () => {
      const { start, end } = range(period);
      const [{ data, error }, k21] = await Promise.all([sb.rpc("amarsoft_branch_overview", { p_start: start, p_end: end }), fetch21(start, end)]);
      if (error) throw error;
      return ((data ?? []) as Overview[]).map((o) => ({ ...o, ...of21(k21, o.branch_code) }));
    },
  });
}

function PeriodTabs({ period, setPeriod }: { period: Sel; setPeriod: (p: Sel) => void }) {
  const day = dayOf(period);
  const today = tripoliToday();
  // الشهور (12 زر) تبان لما تضغط «شهر…» بس — ولا لو شهر معيّن هو المختار.
  const monthSel = String(period).startsWith("m:");
  const [months, setMonths] = useState(monthSel);
  return (
    <div className="space-y-2">
      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {PERIODS.map((p) => (
          <Button key={p.key} size="sm" variant={period === p.key ? "default" : "outline"} onClick={() => setPeriod(p.key)} className="shrink-0 rounded-full">{p.label}</Button>
        ))}
        <Button size="sm" variant={day ? "default" : "outline"} onClick={() => setPeriod(`day:${day ?? shiftDay(today, -1)}`)} className="shrink-0 rounded-full gap-1">
          <CalendarDays className="size-4" />يوم…
        </Button>
        <Button size="sm" variant={monthSel ? "default" : "outline"} onClick={() => setMonths((v) => !v)} className="shrink-0 rounded-full">شهر…</Button>
      </div>
      {(months || monthSel) && <MonthPicker value={period} onChange={(p) => { setPeriod(p); setMonths(false); }} />}
      {day && (
        <Card className="p-2 space-y-1.5">
          <div className="flex items-center gap-1.5">
            <Button size="icon" variant="outline" className="h-11 w-11 shrink-0" onClick={() => setPeriod(`day:${shiftDay(day, -1)}`)} aria-label="اليوم اللي قبل"><ChevronRight className="size-5" /></Button>
            <Input type="date" value={day} max={today} onChange={(e) => e.target.value && setPeriod(`day:${e.target.value}`)} className="h-11 text-base text-center" />
            <Button size="icon" variant="outline" className="h-11 w-11 shrink-0" disabled={day >= today} onClick={() => setPeriod(`day:${shiftDay(day, 1)}`)} aria-label="اليوم اللي بعد"><ChevronLeft className="size-5" /></Button>
          </div>
          <p className="text-center text-sm font-semibold">{dayTitle(day)}</p>
        </Card>
      )}
    </div>
  );
}

/** سعر الغرام لعيار 18 بس — باش الفرع اللي عنده عيار 21 ما يبانش أغلى. */
const perGram = (o: Overview) => { const g = Number(o.grams) - o.g21; return g > 0 ? (o.sales_dirhams / 1000 - o.s21) / g : 0; };
const n0 = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 0 });

export default function Branches() {
  const { code } = useParams<{ code?: string }>();
  return code ? <BranchDetail code={code} /> : <BranchList />;
}

function BranchList() {
  const [period, setPeriod] = useState<Sel>("month");
  const { data, isLoading } = useOverview(period);
  const total = useMemo(() => (data ?? []).reduce((t, o) => ({
    sales: t.sales + Number(o.sales_dirhams), grams: t.grams + Number(o.grams), g21: t.g21 + o.g21, invoices: t.invoices + Number(o.invoices),
  }), { sales: 0, grams: 0, g21: 0, invoices: 0 }), [data]);
  const best = Math.max(1, ...(data ?? []).map((o) => Number(o.sales_dirhams)));

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      <h1 className="hub-title text-2xl font-bold flex items-center gap-2"><Building2 className="size-7 text-primary" />الفروع</h1>
      <PeriodTabs period={period} setPeriod={setPeriod} />
      <Card className="p-4 bg-gold-soft border-primary/30 grid grid-cols-3 text-center gap-2">
        <div><div className="text-xs text-muted-foreground">المبيعات</div><div className="font-bold text-lg">{formatLD(total.sales)}</div></div>
        <div><div className="text-xs text-muted-foreground">الوزن</div><div className="font-bold text-lg">{formatGrams(total.grams)}</div><div className="text-[11px] text-muted-foreground">{split21(total.grams, total.g21)}</div></div>
        <div><div className="text-xs text-muted-foreground">الفواتير</div><div className="font-bold text-lg">{total.invoices}</div></div>
      </Card>
      {isLoading ? (
        <div className="flex justify-center py-16"><Loader2 className="size-6 animate-spin text-primary" /></div>
      ) : (
        <div className="space-y-3">
          {(data ?? []).map((o) => (
            <Link key={o.branch_code} to={`/branches/${o.branch_code}`} className="block">
              <Card className="p-4 space-y-2 active:bg-muted/40">
                <div className="flex justify-between items-baseline">
                  <span className="text-xl font-bold">{o.branch_name}</span>
                  <span className="text-lg font-bold text-primary">{formatLD(o.sales_dirhams)}</span>
                </div>
                <div className="h-2 rounded-full bg-muted overflow-hidden">
                  <div className="h-full bg-primary" style={{ width: `${Math.round((Number(o.sales_dirhams) / best) * 100)}%` }} />
                </div>
                <div className="grid grid-cols-3 gap-2 text-sm">
                  <span>{o.invoices} فاتورة</span>
                  <span>{formatGrams(o.grams)}</span>
                  <span>{n0(perGram(o))} د.ل/جم{o.g21 ? " (18)" : ""}</span>
                  {!!o.g21 && <span className="col-span-3 text-xs font-semibold text-primary">{split21(Number(o.grams), o.g21)}</span>}
                  <span className="text-muted-foreground">مخزون {n0(Number(o.stock_pieces))} قطعة</span>
                  <span className="text-muted-foreground">{o.salesmen ? `${o.tagged}/${o.invoices} بالبائع` : "بدون بائعين"}</span>
                  <span className={Number(o.deleted) ? "text-destructive font-bold" : "text-muted-foreground"}>ممسوحة {o.deleted}</span>
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

/** قسم يتفتح بضغطة (مقفول من الأول) — باش الصفحة تقعد خفيفة. note: سطر صغير يبان حتى وهو مقفول. */
function Fold({ title, note, bad, children }: { title: string; note?: string; bad?: boolean; children: React.ReactNode }) {
  return (
    <details className="group rounded-xl border bg-card">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 p-3 font-bold [&::-webkit-details-marker]:hidden">
        <span>{title}</span>
        <span className="flex items-center gap-2">
          {note && <span className={`text-xs font-normal ${bad ? "text-destructive" : "text-muted-foreground"}`}>{note}</span>}
          <ChevronLeft className="size-4 text-muted-foreground transition-transform group-open:-rotate-90" />
        </span>
      </summary>
      <div className="space-y-1 px-3 pb-3">{children}</div>
    </details>
  );
}

function Stat({ label, value, tone }: { label: string; value: React.ReactNode; tone?: "bad" | "good" }) {
  return (
    <Card className="p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`text-lg font-bold mt-0.5 ${tone === "bad" ? "text-destructive" : tone === "good" ? "text-primary" : ""}`}>{value}</div>
    </Card>
  );
}

function BranchDetail({ code }: { code: string }) {
  const [period, setPeriod] = useState<Sel>("month");
  const [openLine, setOpenLine] = useState<string | null>(null);
  const overview = useOverview(period);
  const o = overview.data?.find((x) => x.branch_code === code);
  // موظفين الفرع بنفس حساب «الموظفين ← المقارنة»: المبيعات للفترة المختارة، والتقييم للشهر الحالي.
  const { from, to } = bounds(period);
  const team = useTeamBlocks(from, to);
  const block = team.blocks.find((b) => b.code === code);

  const extra = useQuery({
    queryKey: ["amarsoft-branch-detail", code, period],
    queryFn: async () => {
      const { start } = range(period);
      // يوم بيوم: السنة كاملة للسنة، والا آخر 30 يوم لين نهاية الفترة (ليوم معيّن: الشهر اللي قبله).
      const { to } = bounds(period);
      const daily = daysToRange(shiftDay(to, -29), to);
      const [days, stock] = await Promise.all([
        sb.rpc("amarsoft_daily", { p_start: period === "year" ? start : daily.start, p_end: daily.end, p_branch: code }),
        sb.rpc("amarsoft_stock_summary"),
      ]);
      return {
        days: (days.data ?? []) as Day[],
        stock: ((stock.data ?? []) as StockRow[]).filter((s) => s.branch_code === code),
      };
    },
  });
  const maxDay = Math.max(1, ...(extra.data?.days ?? []).map((d) => Number(d.sales_dirhams)));

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      <Link to="/shops?tab=branches" className="inline-flex items-center gap-1 text-sm text-primary"><ArrowRight className="size-4" /> كل الفروع</Link>
      <div>
        <h1 className="text-2xl font-bold">{o?.branch_name ?? block?.name ?? code}</h1>
        {o?.last_sale && <p className="text-xs text-muted-foreground">آخر بيعة: {formatTripoli(o.last_sale)}</p>}
      </div>
      <PeriodTabs period={period} setPeriod={setPeriod} />

      {/* فرع ما باعش في الفترة: الأرقام فاضية، لكن موظفينه ومخزونه وفواتيره تبان عادي (كانت تلف للأبد). */}
      {overview.isLoading ? (
        <div className="flex justify-center py-16"><Loader2 className="size-6 animate-spin text-primary" /></div>
      ) : (
        <>
          {!o ? (
            <Card className="p-4 text-center text-sm text-muted-foreground">ما فيش مبيعات لهذا الفرع في الفترة هذي.</Card>
          ) : (
          <>
          {/* الأساسي بس قدام؛ الباقي تحت «كل الأرقام». */}
          <div className="grid grid-cols-2 gap-2">
            <Stat label="المبيعات" value={formatLD(o.sales_dirhams)} tone="good" />
            <Stat label="الوزن المباع" value={<>{formatGrams(o.grams)}{!!o.g21 && <span className="block text-xs font-semibold text-muted-foreground">{split21(Number(o.grams), o.g21)}</span>}</>} />
            <Stat label="الفواتير" value={`${o.invoices}${o.returns ? ` (+${o.returns} مرتجع)` : ""}`} />
            <Stat label={o.g21 ? "سعر الغرام عيار 18" : "متوسط سعر الغرام"} value={`${n0(perGram(o))} د.ل`} />
          </div>
          <Fold title="كل الأرقام" note={Number(o.deleted) ? `${o.deleted} ممسوحة` : undefined} bad={!!Number(o.deleted)}>
            <div className="grid grid-cols-2 gap-2">
              <Stat label="المصنعية المحصّلة" value={formatLD(o.making_dirhams)} />
              <Stat label="تكلفة المصنعية (المورّد)" value={formatLD(o.making_cost_dirhams)} />
              <Stat label="المخزون الآن" value={`${n0(Number(o.stock_pieces))} قطعة · ${formatGrams(o.stock_grams)}`} />
              <Stat label="زبائن اشتروا" value={n0(Number(o.customers))} />
              <Stat label="ممسوحة" value={o.deleted} tone={Number(o.deleted) ? "bad" : undefined} />
              <Stat label="فُتحت للتعديل" value={o.edited} />
            </div>
          </Fold>
          </>
          )}

          {/* فواتير الفرع: تدوّر وانت في الصفحة — رقم، زبون، باركود، ولا الوزن. */}
          <Card className="space-y-2 p-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-bold">فواتير الفرع</h2>
              <Link to={`/stock?tab=amarsoft&branch=${code}`} className="text-xs font-semibold text-primary">مخزون الفرع ←</Link>
            </div>
            <PosSales fixedBranch={code} range={{ from, to }} />
          </Card>

          {/* الموظفين: كل واحد بمبيعاته وربحه فوق الذهب وتسجيله للزبون وتقييمه — الضغط يفتح تفاصيله. */}
          {block ? (
            <div className="space-y-1">
              <BranchCard b={block} open={openLine} setOpen={setOpenLine} title="الموظفين" />
              {block.duty && <p className="px-1 text-xs text-muted-foreground">المشرف: {block.duty.text}</p>}
              {block.entry && (
                <p className={`px-1 text-xs ${block.entry.level === "red" ? "text-red-700 dark:text-red-400" : block.entry.level === "amber" ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground"}`}>
                  <b>الفواتير في وقتها {block.entry.pct}%</b>: {block.entry.text}
                </p>
              )}
              <p className="px-1 text-[11px] text-muted-foreground">التقييم من تقييمهم لبعض في {monthLabel(team.month)}. اضغط على موظف تشوف تفاصيله.</p>
            </div>
          ) : team.isLoading ? (
            <div className="flex justify-center py-6"><Loader2 className="size-5 animate-spin text-primary" /></div>
          ) : (
            <Card className="p-3 text-sm text-muted-foreground">
              {team.isError ? "تعذّر جلب الموظفين — جرّب بعد شوي." : "ما فيش موظفين ولا مبيعات بأسماء بائعين لهذا الفرع في الفترة هذي."}
            </Card>
          )}

          {!!extra.data?.days.length && (
            <Fold title="المبيعات يوم بيوم">
              <div className="space-y-1">
                {[...extra.data.days].reverse().slice(0, 31).map((d) => (
                  <div key={d.day} className="flex items-center gap-2 text-xs">
                    <span className="w-16 shrink-0 text-muted-foreground" dir="ltr">{d.day.slice(5)}</span>
                    <div className="flex-1 h-4 bg-muted rounded overflow-hidden">
                      <div className="h-full bg-primary/80" style={{ width: `${Math.round((Number(d.sales_dirhams) / maxDay) * 100)}%` }} />
                    </div>
                    <span className="w-24 shrink-0 text-left">{formatLD(d.sales_dirhams)}</span>
                  </div>
                ))}
              </div>
            </Fold>
          )}

          {!!extra.data?.stock.length && (
            <Fold title="المخزون حسب العيار">
              {extra.data.stock.map((s) => (
                <div key={s.karat ?? "?"} className="flex justify-between py-1 text-sm">
                  <span>عيار {s.karat ?? "?"}</span><span>{n0(Number(s.pieces))} قطعة · {formatGrams(s.grams)}</span>
                </div>
              ))}
            </Fold>
          )}

          <Fold title="الممسوح والمعدّل" note={o && (Number(o.deleted) || Number(o.edited)) ? `${o.deleted} ممسوحة · ${o.edited} تعدّلت` : undefined} bad={!!Number(o?.deleted)}>
            <InvoiceChanges branch={code} compact />
          </Fold>
        </>
      )}
    </div>
  );
}

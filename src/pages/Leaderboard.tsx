// لوحة المتصدرين — شهرية: الترتيب بنقاط «أحسن موظف» في الجوايز (نفس الحسبة، leaderboardPoints): الجودة (التسجيل،
// الولاء، الزباين اللي رجعوا، الفاتورة في وقتها) + عدد الفواتير + الوزن + الزباين والقطع القديمة. بلا تقييم المشرف
// (يبان في الاجتماع بس). المشرفين لحالهم زي الجوايز. تحت كل واحد «اللي منزّله» (أكثر بندين ضاعت فيهم نقاط)،
// والضغط عليه يفتح كل بنوده بأعدادها، وكم نقطة ضاعت في كل واحد، للشهر هذا والشهرين اللي قبله.
// الموظفين يشوفوا الأعداد والنقاط بس (الوزن نسبة من الأكثر، مش جرامات)؛ المدير العام يشوف الوزن والفلوس تحت كل واحد.
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Loader2, Trophy } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useAuth, hasRole } from "@/hooks/useAuth";
import { sb, periodDays, periodLabel, daysToRange, type Period, sharedSalesmen, isSoloSeller, isMonthPeriod, prevMonth, tripoliToday, DATA_START_MONTH } from "@/lib/amarsoft";
import { MIN_INV } from "@/lib/awards";
import { buildBoard, toQualityRow, type BoardItem } from "@/lib/leaderboardPoints";
import MonthPicker from "@/components/MonthPicker";
import { usePeriodParam } from "@/hooks/usePeriodParam";
import { TabLink } from "@/components/PageTabs";

type Row = {
  branch_code: string; branch_name: string | null; sman: string; salesman_name: string | null; profile_id: string | null;
  invoices: number; returns: number; pieces: number; grams: number; pure_grams: number; net_dirhams: number | null;
};
type Tagging = { branch_code: string; branch_name: string; invoices: number; tagged: number; salesmen: number };

const MEDALS = ["🥇", "🥈", "🥉"];
const ALL = "all";

const rangeOf = (period: Period) => { const { from, to } = periodDays(period); return daysToRange(from, to); };

/** الوزن والفلوس (للمدير العام)، والاسم من التطبيق، وربط «أنت» بالموظف. */
async function fetchNumbers(period: Period) {
  const { start, end } = rangeOf(period);
  const [{ data, error }, shared] = await Promise.all([
    sb.rpc("amarsoft_leaderboard_v2", { p_start: start, p_end: end, p_branch: null }), sharedSalesmen()]);
  if (error) throw error;
  return ((data ?? []) as Row[]).filter((r) => isSoloSeller(shared, r));
}

/** النقاط: أعداد كل بائع (leaderboard_quality — تنفتح للموظفين) ← اللوحة بالحسبة متاع الجوايز. */
async function fetchBoard(period: Period) {
  const { start, end } = rangeOf(period);
  const { data, error } = await sb.rpc("leaderboard_quality", { p_start: start, p_end: end });
  if (error) throw error;
  return buildBoard(((data ?? []) as Record<string, unknown>[]).map(toQualityRow));
}
const boardKey = (period: Period) => ["leaderboard-board", period] as const;

const scoreCls = (s: number | null) => (s == null ? "text-muted-foreground" : s >= 60 ? "text-emerald-600" : s < 35 ? "text-red-600" : "text-amber-600");

/** «اللي منزّله»: أكثر بندين ضاعت فيهم نقاط — ولو هو نفسه اللي يقرا: «منزّلك». */
function Weakest({ it, me }: { it: BoardItem; me: boolean }) {
  if (it.score == null) return <p className="mt-1.5 text-xs text-muted-foreground">أقل من {MIN_INV} فواتير — النقاط تبدا من {MIN_INV}.</p>;
  if (!it.weakest.length) return <p className="mt-1.5 text-xs font-semibold text-emerald-600">كامل في كل شي 👏</p>;
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-1 text-xs">
      <span className="font-semibold text-red-600">⬇️ {me ? "اللي منزّلك" : "اللي منزّله"}:</span>
      {it.weakest.map((w) => (
        <span key={w.key} className="rounded-md border border-red-500/40 bg-red-500/10 px-1.5 py-0.5">
          {w.label} <b className="tabular-nums text-red-600">−{w.lost}</b>
        </span>
      ))}
    </div>
  );
}

/** كل البنود: العدد، وكم نقطة ضاعت (الأحمر أكثر). */
function PartsTable({ it }: { it: BoardItem }) {
  if (it.score == null) return null;
  return (
    <div className="mt-2 divide-y rounded-lg border text-xs">
      {it.parts.map((p) => (
        <div key={p.key} className="flex items-center gap-2 px-2 py-1.5">
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">{p.label}</span>
            <span className="block text-muted-foreground tabular-nums">{p.text}</span>
          </span>
          <span className={`shrink-0 font-bold tabular-nums ${p.lost >= 5 ? "text-red-600" : p.lost > 0 ? "text-amber-600" : "text-emerald-600"}`}>
            {p.lost > 0 ? `−${p.lost}` : "كامل"}
          </span>
        </div>
      ))}
    </div>
  );
}

export default function Leaderboard() {
  const { roles, user } = useAuth();
  const isAdmin = hasRole(roles, "admin");
  // شهري بس: «الشهر» (الشهر هذا) ولا أي شهر من اختيار الشهر.
  const [period, setPeriod] = usePeriodParam<Period>("month", { keys: ["month"] });
  const [branch, setBranch] = useState(ALL);
  const [open, setOpen] = useState<BoardItem | null>(null);

  const board = useQuery({ queryKey: boardKey(period), queryFn: () => fetchBoard(period) });
  const numbers = useQuery({ queryKey: ["amarsoft-leaderboard-v2", period, ALL], queryFn: () => fetchNumbers(period) });
  const tagging = useQuery({
    queryKey: ["amarsoft-branch-tagging", period],
    queryFn: async () => {
      const { start, end } = rangeOf(period);
      const { data, error } = await sb.rpc("amarsoft_branch_tagging", { p_start: start, p_end: end });
      if (error) throw error;
      return (data ?? []) as Tagging[];
    },
  });

  const rowOf = useMemo(() => new Map((numbers.data ?? []).map((r) => [`${r.branch_code}|${r.sman}`, r])), [numbers.data]);
  /** الاسم زي ما كان في اللوحة (من التطبيق)، ولا اسم أمارسوفت. */
  const nameOf = (it: BoardItem) => rowOf.get(it.id)?.salesman_name || it.salesman_name || it.sman;
  const isMe = (it: BoardItem) => !!user && rowOf.get(it.id)?.profile_id === user.id;
  const bName = (c: string) => tagging.data?.find((t) => t.branch_code === c)?.branch_name ?? c;
  const inBranch = (xs: BoardItem[]) => xs.filter((x) => branch === ALL || x.branch_code === branch);
  const employees = inBranch(board.data?.employees ?? []);
  const managers = inBranch(board.data?.managers ?? []);
  const first = employees[0]?.score != null ? employees[0] : null;
  const scopeTagging = (tagging.data ?? []).filter((t) => branch === ALL || t.branch_code === branch);
  const untaggedBranches = scopeTagging.filter((t) => Number(t.invoices) > 0 && Number(t.tagged) < Number(t.invoices));

  const list = (xs: BoardItem[]) => (
    <div className="space-y-2">
      {xs.map((it, i) => {
        const me = isMe(it);
        const scored = it.score != null;
        const r = rowOf.get(it.id);
        return (
          <button key={it.id} onClick={() => setOpen(it)} className="w-full text-right">
            <Card className={`p-3 ${i < 3 && scored ? "border-primary/40" : ""} ${me ? "ring-2 ring-primary" : ""}`}>
              <div className="flex items-center gap-3">
                <div className="w-10 text-center text-2xl font-bold shrink-0">
                  {scored && i < 3 ? MEDALS[i] : <span className="text-base text-muted-foreground">{scored ? i + 1 : "—"}</span>}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="font-bold truncate flex items-center gap-1.5">
                    {nameOf(it)}
                    {me && <Badge className="text-[10px]">أنت</Badge>}
                  </div>
                  <div className="text-xs text-muted-foreground">{bName(it.branch_code)} · {it.invoices} فاتورة</div>
                </div>
                <div className="shrink-0 text-center">
                  <div className={`text-2xl font-black leading-none tabular-nums ${scoreCls(it.score)}`}>{it.score ?? "—"}</div>
                  <div className="text-[10px] text-muted-foreground">نقطة</div>
                </div>
              </div>
              <Weakest it={it} me={me} />
              {isAdmin && r && <Numbers r={r} />}
            </Card>
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      <div className="flex items-center gap-2">
        <Trophy className="hub-title size-6 text-primary" />
        <h1 className="hub-title text-2xl font-bold">لوحة المتصدرين</h1>
        {isAdmin && (
          <TabLink to="/team" tab="numbers" className="mr-auto text-sm font-semibold text-primary">أرقام التقييم ←</TabLink>
        )}
      </div>

      <MonthPicker value={period} onChange={setPeriod} />

      {/* لوحة لكل فرع + لوحة لكل الفروع */}
      <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <Button size="sm" variant={branch === ALL ? "default" : "outline"} onClick={() => setBranch(ALL)} className="shrink-0">كل الفروع</Button>
        {(tagging.data ?? []).map((t) => (
          <Button key={t.branch_code} size="sm" variant={branch === t.branch_code ? "default" : "outline"} onClick={() => setBranch(t.branch_code)} className="shrink-0">
            {t.branch_name}
          </Button>
        ))}
      </div>

      {board.isLoading ? (
        <div className="flex justify-center py-16"><Loader2 className="size-6 animate-spin text-primary" /></div>
      ) : board.error ? (
        <Card className="p-6 text-center text-sm text-destructive">تعذّر تحميل اللوحة: {(board.error as Error).message}</Card>
      ) : !employees.length && !managers.length ? (
        <Card className="p-6 text-center text-sm text-muted-foreground leading-relaxed">
          لم يتم تسجيل أي بائع على الفواتير في هذه الفترة. اختر اسم الموظف في خانة "الناقل" في أمارسوفت عند كل بيع.
        </Card>
      ) : (
        <>
          <Card className="p-4 bg-gold-soft border-primary/30 space-y-1">
            {first && <p className="text-base"><b>{nameOf(first)}</b> الأول بـ <b>{first.score}</b> نقطة 👏</p>}
            <p className="text-xs text-muted-foreground leading-relaxed">
              النقاط من 100 بنفس حسبة «أحسن موظف» في الجوايز: 65 للجودة (تسجيل اسم ورقم الزبون، بطاقة الولاء، الزباين اللي
              رجعولك، والفاتورة في وقتها)، 10 لعدد الفواتير، 10 للوزن، و15 للزباين اللي رجعوا والجدد والقطع القديمة — كل بند
              قدام الأحسن. تقييم المشرف يبان في الاجتماع بس. الأحمر تحت كل واحد: وين ضاعت نقاطه — اضغط عليه تشوف الكل.
            </p>
          </Card>

          {list(employees)}

          {managers.length > 0 && (
            <div className="space-y-2 pt-2">
              <p className="px-1 text-sm font-bold">المشرفين — لحالهم <span className="text-xs font-normal text-muted-foreground">(ياخذوا البيعات الكبيرة، فينقارنوا ببعض بس)</span></p>
              {list(managers)}
            </div>
          )}
        </>
      )}

      {untaggedBranches.length > 0 && (
        <Card className="p-3 space-y-1.5 border-amber-500/40">
          <p className="text-xs font-bold flex items-center gap-1.5 text-amber-600"><AlertTriangle className="size-3.5" /> فيه فواتير بدون اسم البائع (ما تنحسبش في اللوحة)</p>
          {untaggedBranches.map((t) => (
            <div key={t.branch_code} className="text-xs">
              {t.branch_name}{Number(t.salesmen) === 0 ? " — ما فيش بائعين مسجلين في أمارسوفت" : " — اختاروا اسم البائع في كل فاتورة"}
            </div>
          ))}
        </Card>
      )}

      <Sheet open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <SheetContent side="bottom" className="max-h-[85vh] overflow-y-auto" dir="rtl">
          {open && <EmployeeStats item={open} name={nameOf(open)} branchName={bName(open.branch_code)} period={period} isAdmin={isAdmin} me={isMe(open)} />}
        </SheetContent>
      </Sheet>
    </div>
  );
}

// الوزن والفلوس للمدير العام بس؛ الموظفين يشوفو النقاط وأعدادها.
function Numbers({ r }: { r: Row }) {
  const n = (v: number | null | undefined, d = 0) => Number(v ?? 0).toLocaleString("en-US", { maximumFractionDigits: d });
  return (
    <div className="text-xs mt-1 flex flex-wrap gap-x-3 gap-y-0.5 tabular-nums">
      <span><b>{n(r.grams, 1)}</b> جم</span>
      <span><b>{n(r.invoices)}</b> فاتورة</span>
      <span><b>{n(r.pieces)}</b> قطعة</span>
      {r.net_dirhams != null && <span><b>{n(Number(r.net_dirhams) / 1000)}</b> د.ل</span>}
      {Number(r.returns) > 0 && <span className="text-amber-600">{n(r.returns)} مرتجع</span>}
    </div>
  );
}

/** الشهر المختار والشهرين اللي قبله (من أول بيانات أمارسوفت). */
function monthsUpTo(period: Period): Period[] {
  const ym = isMonthPeriod(String(period)) ? String(period).slice(2) : tripoliToday().slice(0, 7);
  const out: Period[] = [];
  for (let m = ym, i = 0; i < 3 && m >= DATA_START_MONTH; i++, m = prevMonth(m)) out.push(`m:${m}`);
  return out;
}

// موظف واحد شهر بشهر: نقاطه ومركزه، وكل بنوده بأعدادها وكم نقطة ضاعت في كل واحد.
function EmployeeStats({ item, name, branchName, period, isAdmin, me }: {
  item: BoardItem; name: string; branchName: string; period: Period; isAdmin: boolean; me: boolean;
}) {
  const qc = useQueryClient();
  const months = monthsUpTo(period);
  const { data, isLoading } = useQuery({
    queryKey: ["leaderboard-person", item.id, months.join(",")],
    // نفس كاش اللوحة — الشهر المفتوح ما يتعاودش.
    queryFn: async () => Promise.all(months.map(async (m) => {
      const b = await qc.fetchQuery({ queryKey: boardKey(m), queryFn: () => fetchBoard(m) });
      const grp = item.is_manager ? b.managers : b.employees;
      const scored = grp.filter((x) => x.score != null);
      const mine = grp.find((x) => x.id === item.id) ?? null;
      const place = scored.findIndex((x) => x.id === item.id);
      return { period: m, mine, place: place >= 0 ? place + 1 : null, of: scored.length };
    })),
  });

  return (
    <>
      <SheetHeader>
        <SheetTitle>{name} — {branchName}</SheetTitle>
      </SheetHeader>
      <p className="text-xs text-muted-foreground mt-1">
        نقاطه شهر بشهر، ومركزه بين {item.is_manager ? "المشرفين" : "الموظفين"}. الرقم الأحمر: كم نقطة ضاعت في البند.
      </p>
      {isLoading ? (
        <div className="flex justify-center py-10"><Loader2 className="size-5 animate-spin text-primary" /></div>
      ) : (
        <div className="mt-3 space-y-2">
          {data?.map((d) => (
            <Card key={d.period} className="p-3">
              <div className="flex justify-between items-center gap-2">
                <span className="font-bold">{periodLabel(d.period)}</span>
                {d.mine
                  ? <span className="text-sm">
                      {d.place ? <>{d.place <= 3 ? MEDALS[d.place - 1] : ""} المركز {d.place} من {d.of} · </> : null}
                      <b className={scoreCls(d.mine.score)}>{d.mine.score ?? "—"}</b> نقطة
                    </span>
                  : <span className="text-xs text-muted-foreground">ما باعش في الشهر هذا</span>}
              </div>
              {d.mine && <Weakest it={d.mine} me={me} />}
              {d.mine && <PartsTable it={d.mine} />}
            </Card>
          ))}
          {isAdmin && (
            <Link to={`/shops?tab=invoices&sman=${encodeURIComponent(item.id)}`} className="block text-center text-sm text-primary underline underline-offset-2 py-2">
              كل فواتيره في «المحلات»
            </Link>
          )}
        </div>
      )}
    </>
  );
}

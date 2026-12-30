// لوحة المتصدرين — شهرية، سباق جوايز الموظفين قبل ما تتعلن: «أحسن موظف» و«أحسن فواتير» و«أحسن موظف مبيعات»
// بحسبة الجوايز نفسها (raceBoard: computeAwards/improvements/everyone) — مين ماشي ياخذ كل جايزة لو الشهر يقفل توا،
// والترتيب بأي جايزة. تحت كل موظف: مركزه في الثلاثة، 💪 قوته (ميدالياته)، ⬇️ ضعفه (وين ضاعت نقاطه)، والضغط عليه
// يورّي «باش يربح» بالأرقام. «شن ناقصه» بالكلام (شن ناقص وشن يدير، و«ضاعت عليه 7 نقاط من 100») مش «الولاء −7». بلا تقييم المشرف (ما يبانش للموظفين؛ يدخل في الاجتماع).
// المشرفين ما يبانوش للموظفين — المدير العام بس يشوفهم (لحالهم، بيناتهم)، ويشوف الوزن والفلوس تحت كل واحد.
// والمدير العام في تفاصيل الموظف عنده «فواتيره بالتفصيل» (InvoiceIssues): كل فاتورة بوقتها وشن ناقصها.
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
import { GROWTH_MIX_FROM, MIN_INV, extraSellerIds, type RaceKey } from "@/lib/awards";
import { useAwardExtras } from "@/components/team/AwardExtras";
import { RACES, branchBoard, buildBoard, ptsWord, raceBoard, toQualityRow, type BranchTrend, type BoardItem, type QualityRow, type RaceView } from "@/lib/leaderboardPoints";
import MonthPicker from "@/components/MonthPicker";
import { usePeriodParam } from "@/hooks/usePeriodParam";
import { TabLink } from "@/components/PageTabs";
import InvoiceIssues from "@/components/team/InvoiceIssues";
import { cn } from "@/lib/utils";

type Row = {
  branch_code: string; branch_name: string | null; sman: string; salesman_name: string | null; profile_id: string | null;
  invoices: number; returns: number; pieces: number; grams: number; pure_grams: number; net_dirhams: number | null;
};
type Tagging = { branch_code: string; branch_name: string; invoices: number; tagged: number; salesmen: number };

const MEDALS = ["🥇", "🥈", "🥉"];
const ALL = "all";
const SHORT: Record<RaceKey, string> = { employee: "أحسن موظف", sales: "أحسن مبيعات", rising: "أكثر تحسّن" };
/** النقاط للعرض: «أكثر واحد تحسّن» بإشارة (+5 / −3)، والباقي من 100. */
const fmtRace = (k: RaceKey, v: number | null) => (v == null ? "—" : k === "rising" ? `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v)}` : String(v));
const raceCls = (k: RaceKey, v: number | null) => (k !== "rising" ? scoreCls(v)
  : v == null ? "text-muted-foreground" : v > 0 ? "text-emerald-600" : v < 0 ? "text-red-600" : "text-muted-foreground");
/** الشهر اللي قبل الشهر المختار (لـ«أكثر واحد تحسّن»). */
const prevOf = (period: Period): Period => `m:${prevMonth(isMonthPeriod(String(period)) ? String(period).slice(2) : tripoliToday().slice(0, 7))}`;

const rangeOf = (period: Period) => { const { from, to } = periodDays(period); return daysToRange(from, to); };

/** الوزن والفلوس (للمدير العام)، والاسم من التطبيق، وربط «أنت» بالموظف. */
async function fetchNumbers(period: Period) {
  const { start, end } = rangeOf(period);
  const [{ data, error }, shared] = await Promise.all([
    sb.rpc("amarsoft_leaderboard_v2", { p_start: start, p_end: end, p_branch: null }), sharedSalesmen()]);
  if (error) throw error;
  return ((data ?? []) as Row[]).filter((r) => isSoloSeller(shared, r));
}

/** أعداد كل بائع للشهر (leaderboard_quality — تنفتح للموظفين، بلا فلوس ولا بيانات زباين).
 *  rule = الشهر اللي نحكموا عليه: قاعدة «في وقتها» متاعه تنطبّق (الشهر اللي فات لـ«أكثر واحد تحسّن» بنفس قاعدة الشهر هذا). */
async function fetchRows(period: Period, rule: Period = period): Promise<QualityRow[]> {
  const { start, end } = rangeOf(period);
  const { data, error } = await sb.rpc("leaderboard_quality", { p_start: start, p_end: end, p_rule: periodDays(rule).from });
  if (error) throw error;
  return ((data ?? []) as Record<string, unknown>[]).map(toQualityRow);
}
const rowsKey = (period: Period, rule: Period = period) => ["leaderboard-rows", period, rule] as const;

const scoreCls = (s: number | null) => (s == null ? "text-muted-foreground" : s >= 60 ? "text-emerald-600" : s < 35 ? "text-red-600" : "text-amber-600");

/** ⬇️ شن ناقصه: أكثر بندين ضاعت فيهم نقاط («أحسن موظف») بالكلام — شن ناقص وشن يدير، وكم نقطة ضاعت من 100. */
function Weakest({ it, me }: { it: BoardItem; me: boolean }) {
  if (it.score == null) return <p className="mt-1.5 text-xs text-muted-foreground">أقل من {MIN_INV} فواتير — يدخل السباق من {MIN_INV}.</p>;
  if (!it.weakest.length) return null;
  return (
    <div className="mt-1.5 space-y-1 text-xs">
      <p className="font-semibold text-red-600">⬇️ {me ? "شن ناقصك" : "شن ناقصه"}:</p>
      {it.weakest.map((w) => (
        <p key={w.key} className="rounded-md border border-red-500/30 bg-red-500/5 px-2 py-1 leading-relaxed">
          <b>{w.label}</b>: {w.tip}
          <span className="block text-[11px] text-red-600">ضاعت {me ? "عليك" : "عليه"} {ptsWord(w.lost)} من 100</span>
        </p>
      ))}
    </div>
  );
}

/** كل البنود: كم يسوى البند من 100 وكم خذا منه، العدد، وشن ناقصه بالكلام. */
function PartsTable({ it, me }: { it: BoardItem; me: boolean }) {
  if (it.score == null) return null;
  return (
    <div className="mt-2 divide-y rounded-lg border text-xs">
      <p className="bg-muted/50 px-2 py-1.5 text-[11px] text-muted-foreground">
        النقاط من 100 مقسومة على البنود: كل بند يسوى عدد نقاط، و{me ? "انت خذيت" : "هو خذا"} منه على قد {me ? "شغلك" : "شغله"} قدام الأحسن.
      </p>
      {it.parts.map((p) => (
        <div key={p.key} className="flex items-start gap-2 px-2 py-1.5">
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">{p.label}</span>
            <span className="block text-muted-foreground tabular-nums">{p.text}</span>
            {p.tip && <span className="block text-amber-700 dark:text-amber-400">← {p.tip}</span>}
          </span>
          <span className={`shrink-0 text-center font-bold tabular-nums ${p.lost >= 5 ? "text-red-600" : p.lost > 0 ? "text-amber-600" : "text-emerald-600"}`}>
            {p.max - p.lost} من {p.max}
            <span className="block text-[10px] font-normal">{p.lost > 0 ? `ناقص ${ptsWord(p.lost)}` : "كامل ✓"}</span>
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
  const [race, setRace] = useState<RaceKey>("employee");
  const [open, setOpen] = useState<BoardItem | null>(null);

  const rowsQ = useQuery({ queryKey: rowsKey(period), queryFn: () => fetchRows(period) });
  // الشهر اللي فات: لـ«أكثر واحد تحسّن» (نفس الحسبة للشهرين).
  const prevQ = useQuery({ queryKey: rowsKey(prevOf(period), period), queryFn: () => fetchRows(prevOf(period), period) });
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
  const bName = useMemo(() => {
    const m = new Map((tagging.data ?? []).map((t) => [t.branch_code, t.branch_name]));
    return (c: string) => m.get(c) ?? c;
  }, [tagging.data]);
  // الاسم زي ما كان في اللوحة (من التطبيق)، ولا اسم أمارسوفت.
  const displayName = useMemo(() => (r: QualityRow) => rowOf.get(`${r.branch_code}|${r.sman}`)?.salesman_name || r.salesman_name || r.sman, [rowOf]);
  const view = useMemo(() => rowsQ.data
    ? raceBoard(rowsQ.data, displayName, (c) => bName(c).replace(/^\d+\s*-\s*/, ""), prevQ.data)
    : null, [rowsQ.data, prevQ.data, displayName, bName]);
  const isMe = (it: BoardItem) => !!user && rowOf.get(it.id)?.profile_id === user.id;
  const inBranch = <T extends BoardItem>(xs: T[]) => xs.filter((x) => branch === ALL || x.branch_code === branch);
  // الترتيب بمركزه في الجايزة المختارة (اللي ما دخلهاش تحت: أقل من 5 فواتير، ولا أقل من 15 في «أحسن فواتير»).
  const employees = inBranch(view?.employees ?? []).sort((a, b) =>
    (a.races[race].rank ?? Infinity) - (b.races[race].rank ?? Infinity)
    || (b.races[race].score ?? -1) - (a.races[race].score ?? -1) || b.invoices - a.invoices);
  const managers = isAdmin ? inBranch(view?.managers ?? []) : [];
  // الفروع: للإدارة بس — نفس حسبة «أحسن فرع».
  const trendQ = useQuery({
    queryKey: ["leaderboard-branch-trend", period],
    enabled: isAdmin,
    queryFn: async () => {
      const { start, end } = rangeOf(period);
      const { data, error } = await sb.rpc("meeting_branch_trend", { p_start: start, p_end: end });
      if (error) throw error;
      return (data ?? []) as BranchTrend[];
    },
  });
  const branchRows = useMemo(() => (isAdmin && rowsQ.data && trendQ.data
    ? branchBoard(rowsQ.data, trendQ.data, (c) => bName(c).replace(/^\d+\s*-\s*/, ""), periodDays(period).from >= GROWTH_MIX_FROM) : []), [isAdmin, rowsQ.data, trendQ.data, bName, period]);
  // المشرف المريض (غازي، award_extras.manager): يقعد في قايمة المشرفين، واللي مكانه في فرعه (سراج) «بدله — مؤقت».
  const sick = (useAwardExtras().data ?? []).filter((x) => x.manager && x.sman);
  const sickIds = extraSellerIds(sick);
  const mgrNote = (it: BoardItem): string | null => {
    if (sickIds.has(it.id)) {
      const sub = managers.find((m) => m.branch_code === it.branch_code && !sickIds.has(m.id));
      return `🤒 مريض${sub ? ` — ${rowOf.get(sub.id)?.salesman_name || sub.salesman_name || sub.sman} بدله مؤقت` : ""} (برا الجوايز)`;
    }
    const s = sick.find((x) => x.code === it.branch_code);
    return s ? `🔁 بدل ${s.name.split(/\s+—\s+|\s+\(/)[0]} (مؤقت)` : null;
  };
  const scopeTagging = (tagging.data ?? []).filter((t) => branch === ALL || t.branch_code === branch);
  const untaggedBranches = scopeTagging.filter((t) => Number(t.invoices) > 0 && Number(t.tagged) < Number(t.invoices));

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

      {rowsQ.isLoading ? (
        <div className="flex justify-center py-16"><Loader2 className="size-6 animate-spin text-primary" /></div>
      ) : rowsQ.error ? (
        <Card className="p-6 text-center text-sm text-destructive">تعذّر تحميل اللوحة: {(rowsQ.error as Error).message}</Card>
      ) : !view || (!employees.length && !managers.length) ? (
        <Card className="p-6 text-center text-sm text-muted-foreground leading-relaxed">
          لم يتم تسجيل أي بائع على الفواتير في هذه الفترة. اختر اسم الموظف في خانة "الناقل" في أمارسوفت عند كل بيع.
        </Card>
      ) : (
        <>
          {/* الجوايز لو الشهر يقفل توا — الأول والثاني في كل وحدة. */}
          <Card className="p-4 bg-gold-soft border-primary/30 space-y-2">
            <p className="text-sm font-bold">🏆 لو الشهر يقفل توا</p>
            {view.awards.map((a) => (
              <div key={a.key} className="flex items-start justify-between gap-2 text-sm">
                <span className="shrink-0">{a.icon} {a.title}</span>
                <span className="text-left">
                  <b>{a.winner ?? "—"}</b>
                  {a.score != null && <span className="text-xs tabular-nums"> ({fmtRace(a.key, a.score)})</span>}
                  {a.second && <span className="block text-[11px] text-muted-foreground">بعده: {a.second}{a.secondScore != null ? ` (${fmtRace(a.key, a.secondScore)})` : ""}</span>}
                </span>
              </div>
            ))}
            <p className="text-[11px] leading-relaxed text-muted-foreground">
              تتبدّل لين آخر يوم في الشهر، وكل واحد ياخذ جايزة وحدة بس. نفس حسبة الجوايز — إلا تقييم المشرف، يدخل في الاجتماع.
              📈 «أكثر واحد تحسّن»: كم زادت نقاطه في «أحسن موظف» على الشهر اللي فات{view.hasPrev ? "" : " — تبدا لما يكون فيه شهر قبله بأسماء البائعين"}.
              اضغط على أي واحد تشوف شن ناقصه باش يربح.
            </p>
          </Card>

          {/* الترتيب بأي جايزة. */}
          <div className="grid grid-cols-3 gap-1.5" role="tablist">
            {RACES.map((r) => (
              <button key={r.key} type="button" role="tab" aria-selected={race === r.key} onClick={() => setRace(r.key)}
                className={cn("rounded-full border px-2 py-2 text-xs font-semibold transition-colors",
                  race === r.key ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-secondary")}>
                {r.icon} {SHORT[r.key]}
              </button>
            ))}
          </div>

          <div className="space-y-2">
            {employees.map((it) => {
              const me = isMe(it);
              const sc = it.races[race];
              const r = rowOf.get(it.id);
              return (
                <button key={it.id} onClick={() => setOpen(it)} className="w-full text-right">
                  <Card className={`p-3 ${sc.rank && sc.rank <= 3 ? "border-primary/40" : ""} ${me ? "ring-2 ring-primary" : ""}`}>
                    <div className="flex items-center gap-3">
                      <div className="w-10 text-center text-2xl font-bold shrink-0">
                        {sc.rank && sc.rank <= 3 ? MEDALS[sc.rank - 1] : <span className="text-base text-muted-foreground">{sc.rank ?? "—"}</span>}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="font-bold truncate flex items-center gap-1.5">
                          {it.name}
                          {me && <Badge className="text-[10px]">أنت</Badge>}
                        </div>
                        <div className="text-xs text-muted-foreground">{bName(it.branch_code)} · {it.invoices} فاتورة</div>
                      </div>
                      <div className="shrink-0 text-center">
                        <div className={`text-2xl font-black leading-none tabular-nums ${raceCls(race, sc.score)}`}>{fmtRace(race, sc.score)}</div>
                        <div className="text-[10px] text-muted-foreground">{race === "rising" ? "على اللي فات" : "نقطة"}</div>
                      </div>
                    </div>
                    {/* مركزه في الثلاث جوايز، ولو ماشي ياخذ وحدة منهم. */}
                    {it.score != null && (
                      <div className="mt-1.5 flex flex-wrap items-center gap-1 text-[11px]">
                        {RACES.map((x) => (
                          <span key={x.key} className={cn("rounded-full border px-2 py-0.5 tabular-nums", x.key === race && "border-primary/60 font-semibold")}>
                            {x.icon} {it.races[x.key].rank ?? "—"}
                          </span>
                        ))}
                        {it.leads && <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 font-semibold text-emerald-700 dark:text-emerald-300">🏆 ماشي ياخذ {it.leads}</span>}
                      </div>
                    )}
                    {it.medals.length > 0 && (
                      <p className="mt-1.5 text-xs text-emerald-700 dark:text-emerald-300">💪 {me ? "قوتك" : "قوته"}: {it.medals.slice(0, 2).join(" · ")}</p>
                    )}
                    <Weakest it={it} me={me} />
                    {isAdmin && r && <Numbers r={r} />}
                  </Card>
                </button>
              );
            })}
          </div>

          {/* الفروع: للمدير العام بس — بحسبة «أحسن فرع» (بلا الواتساب). */}
          {branchRows.length > 0 && (
            <div className="space-y-2 pt-2">
              <p className="px-1 text-sm font-bold">الفروع — ليك انت بس <span className="text-xs font-normal text-muted-foreground">(نقاط «أحسن فرع» لين توا، بلا الرد في الواتساب)</span></p>
              {branchRows.map((b) => (
                <Card key={b.name} className="space-y-1.5 p-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 shrink-0 text-center text-base text-muted-foreground">{b.rank ?? "—"}</div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-bold">{b.name}</div>
                      {b.won.length > 0 && <div className="text-xs font-medium text-emerald-700 dark:text-emerald-400">ماشي ياخذ: {b.won.join("، ")}</div>}
                    </div>
                    <div className="shrink-0 text-lg font-black tabular-nums">{b.score}</div>
                  </div>
                  <p className="text-xs text-muted-foreground">{b.line}</p>
                  {b.medals.length > 0 && <p className="flex flex-wrap gap-1">{b.medals.map((m) => <span key={m} className="rounded-md bg-muted px-1.5 py-0.5 text-[11px]">{m}</span>)}</p>}
                </Card>
              ))}
            </div>
          )}

          {/* المشرفين: للمدير العام بس — ما يتقارنوش بالموظفين قدامهم. */}
          {managers.length > 0 && (
            <div className="space-y-2 pt-2">
              <p className="px-1 text-sm font-bold">المشرفين — ليك انت بس <span className="text-xs font-normal text-muted-foreground">(الموظفين ما يشوفوهمش؛ نقاطهم بيناتهم)</span></p>
              {managers.map((it, i) => {
                const r = rowOf.get(it.id);
                return (
                  <button key={it.id} onClick={() => setOpen(it)} className="w-full text-right">
                    <Card className="p-3">
                      <div className="flex items-center gap-3">
                        <div className="w-10 text-center text-base text-muted-foreground shrink-0">{it.score != null ? i + 1 : "—"}</div>
                        <div className="flex-1 min-w-0">
                          <div className="font-bold truncate">{r?.salesman_name || it.salesman_name || it.sman}</div>
                          <div className="text-xs text-muted-foreground">{bName(it.branch_code)} · {it.invoices} فاتورة</div>
                          {mgrNote(it) && <div className="text-xs font-medium text-amber-700 dark:text-amber-400">{mgrNote(it)}</div>}
                        </div>
                        <div className={`shrink-0 text-2xl font-black tabular-nums ${scoreCls(it.score)}`}>{it.score ?? "—"}</div>
                      </div>
                      <Weakest it={it} me={false} />
                      {r && <Numbers r={r} />}
                    </Card>
                  </button>
                );
              })}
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
          {open && (
            <EmployeeStats item={open} name={"name" in open ? (open as RaceView).name : rowOf.get(open.id)?.salesman_name || open.salesman_name || open.sman}
              branchName={bName(open.branch_code)} period={period} isAdmin={isAdmin} me={isMe(open)} nameOf={displayName} />
          )}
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

const isRace = (x: BoardItem): x is RaceView => "races" in x;

// موظف واحد: الشهر هذا (مركزه في الجوايز، قوته، ضعفه، وشن ناقصه باش يربح بالأرقام)، وبعدها نقاطه شهر بشهر.
function EmployeeStats({ item, name, branchName, period, isAdmin, me, nameOf }: {
  item: BoardItem; name: string; branchName: string; period: Period; isAdmin: boolean; me: boolean; nameOf: (r: QualityRow) => string;
}) {
  const qc = useQueryClient();
  const months = monthsUpTo(period);
  const { data, isLoading } = useQuery({
    queryKey: ["leaderboard-person", item.id, months.join(",")],
    // نفس كاش اللوحة — الشهر المفتوح ما يتعاودش.
    queryFn: async () => Promise.all(months.map(async (m) => {
      const b = buildBoard(await qc.fetchQuery({ queryKey: rowsKey(m), queryFn: () => fetchRows(m) }), nameOf);
      const grp = item.is_manager ? b.managers : b.employees;
      const scored = grp.filter((x) => x.score != null);
      const mine = grp.find((x) => x.id === item.id) ?? null;
      const place = scored.findIndex((x) => x.id === item.id);
      return { period: m, mine, place: place >= 0 ? place + 1 : null, of: scored.length };
    })),
  });
  const rv = isRace(item) ? item : null;
  const you = (a: string, b: string) => (me ? a : b);

  return (
    <>
      <SheetHeader>
        <SheetTitle>{name} — {branchName}</SheetTitle>
      </SheetHeader>
      {rv && rv.score != null && (
        <div className="mt-3 space-y-2 text-sm">
          <div className="flex flex-wrap gap-1.5 text-xs">
            {RACES.map((x) => (
              <span key={x.key} className="rounded-full border px-2 py-1 tabular-nums">
                {x.icon} {x.title}: {rv.races[x.key].rank ? `المركز ${rv.races[x.key].rank}` : "—"} ({fmtRace(x.key, rv.races[x.key].score)})
              </span>
            ))}
          </div>
          {rv.leads && <p className="font-semibold text-emerald-700 dark:text-emerald-300">🏆 ماشي ياخذ {rv.leads} لو الشهر يقفل توا</p>}
          {rv.medals.length > 0 && (
            <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/5 p-2">
              <p className="text-xs font-bold text-emerald-700 dark:text-emerald-300">💪 {you("قوتك", "قوته")}</p>
              {rv.medals.map((m) => <p key={m} className="text-xs">{m}</p>)}
            </div>
          )}
          {rv.problems.length > 0 && (
            <div className="rounded-lg border border-red-500/40 bg-red-500/5 p-2">
              <p className="text-xs font-bold text-red-600">⬇️ {you("ضعفك", "ضعفه")}</p>
              {rv.problems.map((p) => <p key={p} className="text-xs">✗ {p}</p>)}
            </div>
          )}
          {(rv.toWin.length > 0 || rv.notes.length > 0) && (
            <div className="rounded-lg border border-primary/40 bg-primary/5 p-2">
              <p className="text-xs font-bold">🎯 {you("باش تربح", "باش يربح")}</p>
              {rv.toWin.map((t) => <p key={t} className="text-xs">→ {t}</p>)}
              {rv.notes.map((t) => <p key={t} className="text-xs">→ {t}</p>)}
            </div>
          )}
        </div>
      )}
      <p className="mt-3 text-xs text-muted-foreground">
        نقاط «أحسن موظف» شهر بشهر، ومركزه بين {item.is_manager ? "المشرفين" : "الموظفين"} — وتحت الشهر هذا كل بند: كم يسوى، وكم {you("خذيت", "خذا")}، وشن {you("ناقصك", "ناقصه")}.
        {item.is_manager ? "" : " (المركز هنا في «أحسن موظف» بس.)"}
      </p>
      {isLoading ? (
        <div className="flex justify-center py-10"><Loader2 className="size-5 animate-spin text-primary" /></div>
      ) : (
        <div className="mt-2 space-y-2">
          {data?.map((d, i) => (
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
              {d.mine && i > 0 && <Weakest it={d.mine} me={me} />}
              {d.mine && i === 0 && <PartsTable it={d.mine} me={me} />}
            </Card>
          ))}
          {isAdmin && <InvoiceIssues {...rangeOf(period)} branch={item.branch_code} sman={item.sman} />}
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

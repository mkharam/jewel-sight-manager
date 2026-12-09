// لوحة المتصدرين: الترتيب بالنقاط من 100 — نفس «الجودة» في الاجتماع: متوسط 4 حاجات يتحكم فيهم البائع نفسه
// (سجّل اسم ورقم الزبون، بطاقة الولاء، زباين رجعوله، والفاتورة في وقتها). تحت كل واحد الأربعة بأعدادها
// («13 من 24»)، و«اللي منزّله» بالأحمر — باش كل واحد يعرف شن يصلّح. بلا وزن ولا فلوس (leaderboard_quality
// تنفتح للموظفين)؛ المدير العام يشوف الوزن والفلوس تحت كل واحد زي قبل. الضغط على واحد: نقاطه في كل الفترات.
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Loader2, Trophy } from "lucide-react";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useAuth, hasRole } from "@/hooks/useAuth";
import { sb, periodDays, daysToRange, type Period, sharedSalesmen, isSoloSeller } from "@/lib/amarsoft";
import { MIN_INV } from "@/lib/awards";
import { pointsOf, rankByPoints, toQualityRow, type Points, type QualityRow } from "@/lib/leaderboardPoints";
import MonthPicker from "@/components/MonthPicker";
import { usePeriodParam } from "@/hooks/usePeriodParam";
import { TabLink } from "@/components/PageTabs";

type Row = {
  branch_code: string; branch_name: string | null; sman: string; salesman_name: string | null; profile_id: string | null;
  invoices: number; returns: number; pieces: number; grams: number; pure_grams: number; net_dirhams: number | null;
};
type Tagging = { branch_code: string; branch_name: string; invoices: number; tagged: number; salesmen: number };
type Item = QualityRow & { pts: Points; row: Row | null };

const MEDALS = ["🥇", "🥈", "🥉"];
const ALL = "all";
const PERIODS: { key: Period; label: string }[] = [
  { key: "today", label: "اليوم" }, { key: "week", label: "الأسبوع" },
  { key: "month", label: "الشهر" }, { key: "year", label: "السنة" },
];

/** الاسم زي ما كان في اللوحة (من التطبيق)، ولا اسم أمارسوفت. */
const nameOf = (it: QualityRow & { row?: Row | null }) => it.row?.salesman_name || it.salesman_name || it.sman;

const rangeOf = (period: Period) => { const { from, to } = periodDays(period); return daysToRange(from, to); };

/** الوزن والفلوس (للمدير العام، ولربط «أنت» بالموظف) — نفس اللوحة القديمة. */
async function fetchBoard(period: Period, branch: string | null) {
  const { start, end } = rangeOf(period);
  const [{ data, error }, shared] = await Promise.all([
    sb.rpc("amarsoft_leaderboard_v2", { p_start: start, p_end: end, p_branch: branch }), sharedSalesmen()]);
  if (error) throw error;
  // البيعات المشتركة («بيعة مشتركة»، «المحل»، اسمين) ما تدخلش في الترتيب.
  return ((data ?? []) as Row[]).filter((r) => isSoloSeller(shared, r));
}

/** النقاط: أعداد بس لكل بائع (الحسابات المشتركة برا من القاعدة). */
async function fetchPoints(period: Period) {
  const { start, end } = rangeOf(period);
  const { data, error } = await sb.rpc("leaderboard_quality", { p_start: start, p_end: end });
  if (error) throw error;
  return ((data ?? []) as Record<string, unknown>[]).map(toQualityRow);
}

const scoreCls = (s: number | null) => (s == null ? "text-muted-foreground" : s >= 60 ? "text-emerald-600" : s < 35 ? "text-red-600" : "text-amber-600");
const partCls = (v: number) => (v >= 0.6 ? "border-emerald-500/40 bg-emerald-500/10" : v < 0.35 ? "border-red-500/40 bg-red-500/10" : "border-amber-500/40 bg-amber-500/10");

/** الأربع حاجات بأعدادها — الأخضر مزيان، الأحمر يبي شغل. */
function Parts({ pts }: { pts: Points }) {
  if (!pts.parts.length) return null;
  return (
    <div className="mt-2 grid grid-cols-2 gap-1">
      {pts.parts.map((p) => (
        <div key={p.key} className={`rounded-md border px-2 py-1 text-[11px] leading-tight ${partCls(p.v)}`}>
          <span className="block font-semibold">{p.label}</span>
          <span className="tabular-nums"><b>{p.a}</b> من {p.b} {p.unit}</span>
        </div>
      ))}
    </div>
  );
}

/** «اللي منزّله» — أو «منزّلك» لو هو نفسه اللي يقرا. */
function Weakest({ pts, me }: { pts: Points; me: boolean }) {
  if (pts.score == null) return <p className="mt-1.5 text-xs text-muted-foreground">أقل من {MIN_INV} فواتير — النقاط تبدا من {MIN_INV}.</p>;
  if (!pts.weakest) return <p className="mt-1.5 text-xs font-semibold text-emerald-600">كامل في كل شي 👏</p>;
  const w = pts.weakest;
  return (
    <p className="mt-1.5 text-xs font-semibold text-red-600">
      ⬇️ {me ? "اللي منزّلك" : "اللي منزّله"}: {w.label.replace(/^\S+\s/, "")} — {w.a} من {w.b} {w.unit} بس
    </p>
  );
}

export default function Leaderboard() {
  const { roles, user } = useAuth();
  const isAdmin = hasRole(roles, "admin");
  const [period, setPeriod] = usePeriodParam<Period>("month", { keys: PERIODS.map((p) => p.key) });
  const [branch, setBranch] = useState(ALL);
  const [open, setOpen] = useState<Item | null>(null);

  const points = useQuery({ queryKey: ["leaderboard-points", period], queryFn: () => fetchPoints(period) });
  const board = useQuery({
    queryKey: ["amarsoft-leaderboard-v2", period, branch],
    queryFn: () => fetchBoard(period, branch === ALL ? null : branch),
  });
  const tagging = useQuery({
    queryKey: ["amarsoft-branch-tagging", period],
    queryFn: async () => {
      const { start, end } = rangeOf(period);
      const { data, error } = await sb.rpc("amarsoft_branch_tagging", { p_start: start, p_end: end });
      if (error) throw error;
      return (data ?? []) as Tagging[];
    },
  });

  const bName = (c: string) => tagging.data?.find((t) => t.branch_code === c)?.branch_name ?? c;
  const ranked: Item[] = useMemo(() => rankByPoints((points.data ?? [])
    .filter((r) => branch === ALL || r.branch_code === branch)
    .map((r) => ({ ...r, pts: pointsOf(r), row: board.data?.find((b) => b.branch_code === r.branch_code && b.sman === r.sman) ?? null }))),
  [points.data, board.data, branch]);
  const first = ranked[0]?.pts.score != null ? ranked[0] : null;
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

      <Tabs value={period} onValueChange={(v) => setPeriod(v as Period)}>
        <TabsList className="grid grid-cols-4 w-full">
          {PERIODS.map((p) => <TabsTrigger key={p.key} value={p.key}>{p.label}</TabsTrigger>)}
        </TabsList>
      </Tabs>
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

      {points.isLoading ? (
        <div className="flex justify-center py-16"><Loader2 className="size-6 animate-spin text-primary" /></div>
      ) : points.error ? (
        <Card className="p-6 text-center text-sm text-destructive">تعذّر تحميل اللوحة: {(points.error as Error).message}</Card>
      ) : !ranked.length ? (
        <Card className="p-6 text-center text-sm text-muted-foreground leading-relaxed">
          لم يتم تسجيل أي بائع على الفواتير في هذه الفترة. اختر اسم الموظف في خانة "الناقل" في أمارسوفت عند كل بيع.
        </Card>
      ) : (
        <>
          <Card className="p-4 bg-gold-soft border-primary/30 space-y-1">
            {first && <p className="text-base"><b>{nameOf(first)}</b> الأول بـ <b>{first.pts.score}</b> نقطة 👏</p>}
            <p className="text-xs text-muted-foreground leading-relaxed">
              النقاط من 100 = متوسط 4 حاجات في إيدك: تكتب اسم ورقم الزبون في الفاتورة، بطاقة الولاء، زباين يرجعولك، والفاتورة
              تتسجّل في وقتها. الوزن والفلوس ما يدخلوش — والأحمر تحت كل واحد هو اللي منزّله.
            </p>
          </Card>

          <div className="space-y-2">
            {ranked.map((it, i) => {
              const me = !!user && it.row?.profile_id === user.id;
              const scored = it.pts.score != null;
              return (
                <button key={`${it.branch_code}-${it.sman}`} onClick={() => setOpen(it)} className="w-full text-right">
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
                        <div className={`text-2xl font-black leading-none tabular-nums ${scoreCls(it.pts.score)}`}>{it.pts.score ?? "—"}</div>
                        <div className="text-[10px] text-muted-foreground">نقطة</div>
                      </div>
                    </div>
                    <Parts pts={it.pts} />
                    <Weakest pts={it.pts} me={me} />
                    {isAdmin && it.row && <Numbers r={it.row} />}
                  </Card>
                </button>
              );
            })}
          </div>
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
          {open && <EmployeeStats item={open} branchName={bName(open.branch_code)} isAdmin={isAdmin} me={!!user && open.row?.profile_id === user.id} />}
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

// نقاط موظف واحد في كل الفترات (اليوم، الأسبوع، الشهر، السنة): مركزه بين الكل، والأربع حاجات، واللي منزّله.
function EmployeeStats({ item, branchName, isAdmin, me }: { item: Item; branchName: string; isAdmin: boolean; me: boolean }) {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["leaderboard-points-person", item.branch_code, item.sman],
    // نفس كاش اللوحة (leaderboard-points) — الفترة المفتوحة ما تتعاودش.
    queryFn: async () => Promise.all(PERIODS.map(async (p) => {
      const rows = await qc.fetchQuery({ queryKey: ["leaderboard-points", p.key], queryFn: () => fetchPoints(p.key) });
      const all = rankByPoints(rows.map((r) => ({ ...r, pts: pointsOf(r) }))).filter((x) => x.pts.score != null);
      const mine = rows.find((r) => r.branch_code === item.branch_code && r.sman === item.sman) ?? null;
      const place = all.findIndex((x) => x.branch_code === item.branch_code && x.sman === item.sman);
      return { period: p.key, label: p.label, pts: mine ? pointsOf(mine) : null, place: place >= 0 ? place + 1 : null, of: all.length };
    })),
  });

  return (
    <>
      <SheetHeader>
        <SheetTitle>{nameOf(item)} — {branchName}</SheetTitle>
      </SheetHeader>
      <p className="text-xs text-muted-foreground mt-1">نقاطه في كل فترة، ومركزه بين كل البائعين.{item.row?.profile_id ? "" : " غير مربوط بموظف في التطبيق."}</p>
      {isLoading ? (
        <div className="flex justify-center py-10"><Loader2 className="size-5 animate-spin text-primary" /></div>
      ) : (
        <div className="mt-3 space-y-2">
          {data?.map((d) => (
            <Card key={d.period} className="p-3">
              <div className="flex justify-between items-center gap-2">
                <span className="font-bold">{d.label}</span>
                {d.pts
                  ? <span className="text-sm">
                      {d.place ? <>{d.place <= 3 ? MEDALS[d.place - 1] : ""} المركز {d.place} من {d.of} · </> : null}
                      <b className={scoreCls(d.pts.score)}>{d.pts.score ?? "—"}</b> نقطة
                    </span>
                  : <span className="text-xs text-muted-foreground">ما باعش في الفترة هذي</span>}
              </div>
              {d.pts && <Parts pts={d.pts} />}
              {d.pts && <Weakest pts={d.pts} me={me} />}
            </Card>
          ))}
          {isAdmin && (
            <Link to={`/shops?tab=invoices&sman=${encodeURIComponent(`${item.branch_code}|${item.sman}`)}`} className="block text-center text-sm text-primary underline underline-offset-2 py-2">
              كل فواتيره في «المحلات»
            </Link>
          )}
        </div>
      )}
    </>
  );
}

// «الاجتماع»: صفحة تتعرض قدام الإدارة والمشرفين والموظفين، بالترتيب: تصليحات قبل الاجتماع (سطر بالأعداد)، الجوايز
// (والشكر والملاحظات وشن ناقص)، كل واحد وشن دار، الجداول، وآخر شي كيف تنحسب النقاط. في الشاشة تبان الحاجات المهمة
// بس: التصليحات، قواعد الجوايز، الميزانية، كشف الصرف، والشرح الطويل مسكّرين (PaperFold — يتفتحوا بالضغط)؛ الورق
// (الطباعة وPDF) فيه كل شي زي ما كان، إلا الإعدادات.
// الجداول أعداد واضحة (مش نسب)، والجوايز فوقها (بفلوسها ووزن كل واحد):
// كم فاتورة، كم فيها الزبون مسجّل، كم لزبون عنده بطاقة المستويات ولا بطاقة الخمس شريات، كم زبون رجع،
// ونوع اللي يبيعه (قطع قديمة/جديدة، خفيفة/متوسطة/تقيلة). كل جدول يترتّب بأي عمود.
// العدل: النقاط من النسب (مش من الوزن ولا الفلوس)، فالفاتورة الكبيرة ما تزيدش ولا تنقّص حد. والمشرفين في
// جدول لحالهم — ياخذوا البيعات الكبيرة، فما يتقارنوش بالموظفين. الحسابات المشتركة («بيعة مشتركة») في الفرع بس.
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import MonthPicker from "@/components/MonthPicker";
import { usePeriodParam } from "@/hooks/usePeriodParam";
import SortTable, { type Col } from "@/components/SortTable";
import { daysToRange, periodDays, periodLabel, prevMonth, sb, tripoliToday, type Period } from "@/lib/amarsoft";
import { riseFrom, teamFloor, toQualityRow } from "@/lib/leaderboardPoints";
import { loadWeights, useStaffNumbers } from "@/pages/StaffEval";
import { Input } from "@/components/ui/input";
import { rpcAll } from "@/lib/rpcAll";
import { useWaReplies } from "@/components/team/WhatsAppReplies";
import { GROWTH_MIX_FROM,
  AWARD_KEYS, AWARD_SHARES, IMP_POINTS, LOYALTY_TARGET, recPts, REC_NAME_SHARE, REC_PHONE_SHARE, CLOSE_RATIO, CRIT_POINTS, MGR_POINTS, CUSTOMER_POINTS, EMP_EVAL_SHARE, CUSTOMER_SHARE, EMP_INV_SHARE, EMP_WEIGHT_SHARE, MIN_REC, OLD_POINTS, OLD_SHARE, SALES_INV_SHARE, SALES_LOYALTY_SHARE, SALES_WEIGHT_SHARE, VOLUME_POINTS,
  awardMoney, computeAwards, everyone, ratesOf, extraSellerIds, extrasPay, extrasFor, personalOutIds, improvements, jointShares, lentShares, thanksList,
  type AwardBranch, type AwardKey, type AwardPerson, type RiseMap,
} from "@/lib/awards";
import { AwardExtrasEditor, useAwardExtras } from "@/components/team/AwardExtras";
import Karat21Card from "@/components/team/Karat21Card";
import { TabLink } from "@/components/PageTabs";
import { FixCard, HowCard, PaperButtons, PaperFold, PrintCover } from "@/components/team/MeetingPaper";
import { fixList, howCounted, quality, type MeetingChecks } from "@/lib/meetingPaper";

/** ترتيب الاجتماع (الأزرار فوق): الجوايز، الترتيب الكامل، الجداول، وآخر شي كيف تنحسب النقاط. */
const AGENDA: [string, string][] = [["m-awards", "الجوايز"], ["m-everyone", "كل واحد وشن دار"], ["m-tables", "الجداول"], ["m-how", "كيف تنحسب النقاط"]];
/** أقل عدد فواتير باش يدخل الترتيب. */
const MIN_INV = 5;
/** في الجوايز «قديمة» = أكثر من سنة في المحل، دايماً — أزرار «قديمة لو قعدت أكثر من» للجداول بس، ما تبدّلش الفايزين. */
const AWARD_OLD_DAYS = 365;
const OLD_CHOICES: [number, string][] = [[180, "6 شهور"], [365, "سنة"], [540, "سنة ونص"]];

type Row = {
  branch_code: string; sman: string; salesman_name: string; invoices: number; with_name: number; with_phone: number; with_both: number;
  level_card: number; stamp_card: number;
  /** فواتير لزبون عنده بطاقة ولاء (وحدة منهم ولا الاثنين) — مرة وحدة. ما يجيش لين يتطبّق meeting_staff_any_card. */
  any_card?: number;
  customers: number; returners: number; pieces: number; old_pieces: number; new_pieces: number;
  aged_pieces: number; light: number; mid: number; heavy: number;
};
type Stamps = { branch_code: string; holders: number; in_progress: number; rewards_unused: number; rewards_received: number };
type Tier = { gold: number; silver: number; bronze: number; goldCard: number; silverCard: number; bronzeCard: number };
/** اسم ورقم / اسم بس / رقم بس — تسجيل الزبون بنسبة (recPts). */
const recOf = (r: Row) => ({ rec: N(r.with_both), recName: Math.max(0, N(r.with_name) - N(r.with_both)), recPhone: Math.max(0, N(r.with_phone) - N(r.with_both)) });
type Person = Row & { id: string; entry: number | null; score: number | null; cards: number };

const N = (v: unknown) => Number(v ?? 0);
const ratio = (a: number, b: number) => (b > 0 ? a / b : null);
/** النقاط من 100: متوسط 3 حاجات تبيّن شغل الموظف نفسه (التسجيل، الولاء، في وقتها) — مش وزن ولا فلوس. */
function scoreOf(r: Row, cards: number, entry: number | null) {
  // نفس الحسبة اللي في ورق الاجتماع («كيف تنحسب») — من مكان واحد.
  return quality({ invoices: r.invoices, rec: recPts(recOf(r)), cards, customers: r.customers, returners: r.returners, onTime: entry }).score;
}
/** «15 من 27» — العدد كبير، والمجموع صغير تحته. */
const of = (a: number, b: number, good?: boolean) => (
  <span className={b && a === 0 ? "font-bold text-red-600" : good && b && a / b >= 0.7 ? "font-bold text-emerald-600" : "font-bold"}>
    {a}<span className="block text-[10px] font-normal text-muted-foreground">من {b}</span>
  </span>
);
const scoreCls = (s: number | null) => (s == null ? "text-muted-foreground" : s >= 60 ? "text-emerald-600" : s < 35 ? "text-red-600" : "text-amber-600");

export default function MeetingBoard() {
  const [period, setPeriod] = usePeriodParam<Period>("month");
  const [oldDays, setOldDays] = useState(365);
  // ورق الاجتماع PDF (التليفون): الصفحة نفسها تتصوّر بعرض الورقة — PaperButtons.
  const paperRef = useRef<HTMLDivElement>(null);
  const { from, to } = periodDays(period);
  // 📈 «أكثر واحد تحسّن»: نقاط «أحسن موظف» (بلا تقييم المشرف) الشهر هذا والشهر اللي فات — نفس مصدر المتصدرين.
  const riseQ = useQuery({
    queryKey: ["meeting-rise", from, to],
    queryFn: async () => {
      const pm = periodDays(`m:${prevMonth(from.slice(0, 7))}`);
      // «أحسن مشرف»: فريقه قدام الثلاث شهور اللي قبل (من نفس المصدر).
      const pm3 = periodDays(`m:${prevMonth(prevMonth(prevMonth(from.slice(0, 7))))}`);
      const [cur, prev] = await Promise.all([daysToRange(from, to), daysToRange(pm.from, pm.to)].map(async (r) => {
        // p_rule: الشهر اللي فات بنفس قاعدة «في وقتها» متاع الشهر هذا (من ديسمبر 2026 بلا طباعة) — المقارنة عادلة.
        const { data, error } = await sb.rpc("leaderboard_quality", { p_start: r.start, p_end: r.end, p_rule: from });
        if (error) throw error;
        return ((data ?? []) as Record<string, unknown>[]).map(toQualityRow);
      }));
      // بالفرع (الفواتير قبل نوفمبر 2026 بلا بائع): نفس القواعد للشهر هذا وللثلاث شهور اللي قبل.
      type TR = { branch_code: string; invoices: number; rec: number; cards: number; on_time: number; entry_known: number; rec_name?: number; rec_phone?: number };
      // teamNow/teamBase = فريق المشرف (بلا فواتيره)؛ brNow/brBase = الفرع كامل («أكثر فرع تطوّر»).
      const [teamNow, teamBase, brNow, brBase] = await Promise.all([
        [daysToRange(from, to), false], [daysToRange(pm3.from, pm.to), false], [daysToRange(from, to), true], [daysToRange(pm3.from, pm.to), true],
      ].map(async ([r, all]) => {
        const { start, end } = r as { start: string; end: string };
        const { data, error } = await sb.rpc("manager_team_rates", { p_start: start, p_end: end, p_rule: from, p_all: all as boolean });
        if (error) throw error;
        return new Map(((data ?? []) as TR[]).map((x) => [x.branch_code, ratesOf({
          invoices: N(x.invoices), rec: N(x.rec), cards: N(x.cards), on_time: N(x.on_time), entry_known: N(x.entry_known),
          rec_name: N(x.rec_name), rec_phone: N(x.rec_phone) })]));
      }));
      // نسبة القديم في مخزون كل فرع أول الشهر — القديم «على قد المخزون».
      const oldShare = new Map(cur.filter((r) => r.stock_old_share != null).map((r) => [r.branch_code, r.stock_old_share]));
      return { rise: riseFrom(prev, cur), oldShare, cur, teamNow, teamBase, brNow, brBase };
    },
  });
  const weights = useMemo(loadWeights, []);
  // الوزن والفواتير لكل فرع، والتسجيل في وقته، والمشرفين (من ربط البائع بالموظف) — من نفس حسبة «أرقام البائعين».
  const staff = useStaffNumbers(period, "staff", "all", weights);
  const br = useStaffNumbers(period, "branches", "all", weights);

  const q = useQuery({
    queryKey: ["meeting-staff", from, to, oldDays],
    queryFn: async () => {
      const r = daysToRange(from, to);
      const [rows, stamps, levels, shared, trend, rowsAward, lent] = await Promise.all([
        sb.rpc("meeting_staff", { p_start: r.start, p_end: r.end, p_old_days: oldDays }),
        sb.rpc("meeting_stamps"),
        rpcAll<unknown>("loyalty_levels", {}, "phone9").then((data) => ({ data }), () => ({ data: [] as unknown[] })), // فوق 1000 زبون
        sb.from("amarsoft_salesmen").select("branch_code, sman").eq("shared", true),
        sb.rpc("meeting_branch_trend", { p_start: r.start, p_end: r.end }),
        oldDays === AWARD_OLD_DAYS ? Promise.resolve(null) : sb.rpc("meeting_staff", { p_start: r.start, p_end: r.end, p_old_days: AWARD_OLD_DAYS }),
        // قطع فرع ثاني جت للبيعة: وزنها لفرعها (يتقسم على موظفينه)، مش للبياع اللي باعها.
        sb.rpc("meeting_lent_pieces", { p_start: r.start, p_end: r.end }),
      ]);
      if (rows.error) throw rows.error;
      if (rowsAward?.error) throw rowsAward.error;
      const tiers = new Map<string, Tier>();
      for (const x of (levels.data ?? []) as { branch_code: string | null; deserved: string; has_card: boolean }[]) {
        if (!x.branch_code || !["gold", "silver", "bronze"].includes(x.deserved)) continue;
        const t = tiers.get(x.branch_code) ?? { gold: 0, silver: 0, bronze: 0, goldCard: 0, silverCard: 0, bronzeCard: 0 };
        t[x.deserved as "gold"]++;
        if (x.has_card) t[`${x.deserved}Card` as "goldCard"]++;
        tiers.set(x.branch_code, t);
      }
      return {
        rows: ((rows.data ?? []) as Row[]).map((x) => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, typeof v === "string" && !["branch_code", "sman", "salesman_name"].includes(k) ? N(v) : v])) as Row),
        stamps: new Map(((stamps.data ?? []) as Stamps[]).map((s) => [s.branch_code, s])),
        tiers,
        trend: new Map(((trend.data ?? []) as { branch_code: string; grams: number; prev_grams: number; prev_invoices: number }[])
          .map((t) => [t.branch_code, { grams: N(t.grams), prev: N(t.prev_grams), prevInv: N(t.prev_invoices) }])),
        shared: new Set(((shared.data ?? []) as { branch_code: string; sman: string }[]).map((s) => `${s.branch_code}|${s.sman}`)),
        lent: ((lent.data ?? []) as { branch_code: string; sman: string; invoice_no: string; tag: string; grams: number; lender: string }[])
          .map((l) => ({ ...l, grams: N(l.grams) })),
        // القطع القديمة للجوايز (أكثر من سنة) — نفس الصفوف لو الزر على «سنة».
        oldAward: new Map<string, number>((((rowsAward ? rowsAward.data : rows.data) ?? []) as Row[]).map((x) => [`${x.branch_code}|${x.sman}`, N(x.old_pieces)])),
      };
    },
  });

  const managers = useMemo(() => {
    const s = new Set<string>();
    for (const b of staff.team.blocks) for (const l of b.lines) if (l.role === "manager" && l.seller) s.add(l.seller);
    return s;
  }, [staff.team.blocks]);
  // المشرف اللي ما عندهش ولا فاتورة الشهر هذا (عبدالله في ديسمبر) يقعد في «المشرفين» بفريقه — نقاط «أحسن مشرف»
  // على فريقه كامل، فيتقارن بالباقين عادي. صف بأصفار (ما يأثّرش على أرقام فرعه).
  const idleManagers = useMemo(() => {
    const out: Row[] = [];
    for (const b of staff.team.blocks) for (const l of b.lines) {
      if (l.role !== "manager" || !l.seller || out.some((r) => `${r.branch_code}|${r.sman}` === l.seller)) continue;
      const i = l.seller.indexOf("|");
      out.push({
        branch_code: l.seller.slice(0, i), sman: l.seller.slice(i + 1), salesman_name: l.name, invoices: 0, with_name: 0, with_phone: 0, with_both: 0,
        level_card: 0, stamp_card: 0, any_card: 0, customers: 0, returners: 0, pieces: 0, old_pieces: 0, new_pieces: 0, aged_pieces: 0, light: 0, mid: 0, heavy: 0,
      });
    }
    return out;
  }, [staff.team.blocks]);
  const nameOf = useMemo(() => new Map(staff.who.map((w) => [w.id, w.name])), [staff.who]);
  const entryOf = useMemo(() => new Map(staff.who.map((w) => [w.id, w.m.entryPct])), [staff.who]);
  const branchName = (c: string) => br.who.find((b) => b.id === c)?.name ?? c;

  const rows0 = q.data?.rows ?? [];
  const people0: Person[] = [...rows0, ...(q.data ? idleManagers.filter((m) => !rows0.some((r) => r.branch_code === m.branch_code && r.sman === m.sman)) : [])].map((r) => {
    const id = `${r.branch_code}|${r.sman}`;
    const entry = entryOf.get(id) ?? null;
    // الزبون اللي عنده البطاقتين: فاتورته تنحسب مرة وحدة (any_card). لين يتطبّق التحديث: الأكبر منهم (أقل تقدير، ما يحسبش مرتين).
    const cards = r.any_card ?? Math.max(r.level_card, r.stamp_card);
    return { ...r, id, salesman_name: nameOf.get(id) ?? r.salesman_name, entry, cards, score: scoreOf(r, cards, entry) };
  });
  // نفس الاسم في فرعين («امحمد»): نزيدوا الفرع باش الجوايز والفلوس ما يتلخبطوش.
  const people: Person[] = people0.map((p) => (people0.some((o) => o.id !== p.id && o.salesman_name === p.salesman_name)
    ? { ...p, salesman_name: `${p.salesman_name} (${branchName(p.branch_code).replace(/^\d+\s*-\s*/, "")})` } : p));
  const isShared = (p: Person) => q.data?.shared.has(p.id) ?? false;
  // «برا الجوايز» بحساب بيع (غازي وهو مريض): بيعه للفرع، لكن برا تقسيم الفرع وبرا الجوايز الشخصية والجداول.
  const extrasTop = useAwardExtras();
  // splitOut: برا تقسيم جايزة الفرع (نصيبه من برا الميزانية). outIds: برا الجوايز الشخصية زادة — المشرف العادي (غازي) مش منهم.
  const splitOut = extraSellerIds(extrasTop.data);
  const outIds = personalOutIds(extrasTop.data, managers);
  // المشرف المريض (غازي): يقعد «مشرف» في المتصدرين (قايمة المشرفين، وسراج يبان بدله) — برا الجوايز برضو.
  const sickMgrIds = extraSellerIds(extrasTop.data?.filter((x) => x.manager));
  // علامة «مشرف» للمتصدرين (amarsoft_salesmen.is_manager): نفس مشرفين الاجتماع — تتحدّث وحدها لما المدير يفتح الصفحة
  // (البائعين اللي باعوا الشهر هذا بس، ومرة وحدة لكل تغيير).
  const managerSync = staff.q.isLoading || extrasTop.isLoading || !q.data || !managers.size ? ""
    : people0.filter((p) => !q.data!.shared.has(p.id)).map((p) => `${p.id}=${managers.has(p.id) || sickMgrIds.has(p.id) ? 1 : 0}`).sort().join(",");
  const syncedRef = useRef("");
  useEffect(() => {
    if (!managerSync || syncedRef.current === managerSync) return;
    syncedRef.current = managerSync;
    void (async () => {
      const { data } = await sb.from("amarsoft_salesmen").select("branch_code, sman, is_manager");
      for (const pair of managerSync.split(",")) {
        const [id, m] = pair.split("=");
        const [code, sman] = [id.slice(0, id.indexOf("|")), id.slice(id.indexOf("|") + 1)];
        const cur = ((data ?? []) as { branch_code: string; sman: string; is_manager: boolean }[]).find((r) => r.branch_code === code && r.sman === sman);
        if (cur && cur.is_manager !== (m === "1")) await sb.from("amarsoft_salesmen").update({ is_manager: m === "1" }).eq("branch_code", code).eq("sman", sman);
      }
    })();
  }, [managerSync]);
  const emps = people.filter((p) => !isShared(p) && !outIds.has(p.id) && !managers.has(p.id));
  // المشرف اللي برا الميزانية (غازي) يقعد في جداول المشرفين — الجوايز والفلوس بس هي اللي برا.
  const mgrs = people.filter((p) => !isShared(p) && managers.has(p.id));
  const codes = [...new Set(people.map((p) => p.branch_code))].sort();
  const branches = codes.map((code) => {
    const ps = people.filter((p) => p.branch_code === code);
    const sum = (k: keyof Row) => ps.reduce((a, p) => a + N(p[k]), 0);
    const b = br.who.find((x) => x.id === code);
    return {
      // قطع فرع ثاني جت للبيعة: وزنها يطلع من الفرع اللي باعها ويرجع لفرعها (نفس حسبة الجوايز).
      code, name: branchName(code), grams: (b?.m.fair.grams ?? 0) + (q.data?.lent ?? []).reduce((a, l) => a + (l.lender === code ? l.grams : 0) - (l.branch_code === code ? l.grams : 0), 0),
      g21: b?.m.grams21 ?? 0, invoices: sum("invoices"), active: ps.filter((p) => !isShared(p) && p.invoices >= MIN_INV).length,
      with_both: sum("with_both"), level_card: sum("level_card"), stamp_card: sum("stamp_card"), cards: ps.reduce((a, p) => a + p.cards, 0),
      customers: sum("customers"), returners: sum("returners"),
      pieces: sum("pieces"), old_pieces: sum("old_pieces"), new_pieces: sum("new_pieces"), light: sum("light"), mid: sum("mid"), heavy: sum("heavy"),
      tier: q.data?.tiers.get(code), stamps: q.data?.stamps.get(code),
    };
  });
  type B = (typeof branches)[number];
  // جوايز الشهر: نفس الأرقام + التطوّر + الرد في الواتساب + التقييم.
  const waQ = useWaReplies(from, to);
  // ملف ناقص (يومين من الشهر) ما ينحسبش لأي فرع — لين يترفع الملف كامل.
  const wa = waQ.cover.complete ? waQ.result : null;
  const waPart = !wa && waQ.cover.have > 0 ? `${waQ.cover.have} من ${waQ.cover.need} يوم` : null;
  // «قبل الاجتماع — تصليحات»: فواتير تبي مراجعة (بلا زبون بسعر واطي، بلا بائع، مسبوك وكسر).
  const checks = useQuery({
    queryKey: ["meeting-checks", from, to],
    queryFn: async () => {
      const r = daysToRange(from, to);
      const { data, error } = await sb.rpc("meeting_checks", { p_start: r.start, p_end: r.end });
      if (error) throw error;
      return data as MeetingChecks;
    },
  });
  const extrasList = useAwardExtras().data;
  const evalOf = useMemo(() => {
    const m = new Map<string, number | null>();
    for (const b of staff.team.blocks) for (const l of b.lines) if (l.seller && l.person) m.set(l.seller, l.person.final);
    return m;
  }, [staff.team.blocks]);
  const awardBranches: AwardBranch[] = branches.map((b) => ({
    code: b.code, name: b.name.replace(/^\d+\s*-\s*/, ""), grams: q.data?.trend.get(b.code)?.grams ?? 0, prevGrams: q.data?.trend.get(b.code)?.prev ?? 0,
    // أرقام الفرع: كل بيعه حتى المشترك (المشترك يطلع من الموظفين بس، مش من الفرع).
    invoices: people.filter((p) => p.branch_code === b.code).reduce((a, p) => a + p.invoices, 0),
    rec: people.filter((p) => p.branch_code === b.code).reduce((a, p) => a + p.with_both, 0),
    recName: people.filter((p) => p.branch_code === b.code).reduce((a, p) => a + recOf(p).recName, 0),
    recPhone: people.filter((p) => p.branch_code === b.code).reduce((a, p) => a + recOf(p).recPhone, 0),
    onTime: br.who.find((x) => x.id === b.code)?.m.entryPct ?? null,
    waPct: wa?.branches.find((x) => x.code === b.code)?.pct ?? null,
    team: people.filter((p) => p.branch_code === b.code && !isShared(p) && !splitOut.has(p.id)).map((p) => p.salesman_name),
    cards: people.filter((p) => p.branch_code === b.code).reduce((a, p) => a + p.cards, 0),
    customers: people.filter((p) => p.branch_code === b.code).reduce((a, p) => a + p.customers, 0),
    returners: people.filter((p) => p.branch_code === b.code).reduce((a, p) => a + p.returners, 0),
    old: people.filter((p) => p.branch_code === b.code).reduce((a, p) => a + (q.data?.oldAward.get(p.id) ?? 0), 0),
    pieces: people.filter((p) => p.branch_code === b.code).reduce((a, p) => a + p.pieces, 0),
    oldShare: riseQ.data?.oldShare.get(b.code) ?? null,
    // «أكثر فرع تطوّر»: فواتيره على قد عادته، ونسب الفرع كامل الشهر هذا والثلاث شهور اللي قبل.
    prevInvoices: q.data?.trend.get(b.code)?.prevInv ?? 0, growthMix: from >= GROWTH_MIX_FROM,
    ratesNow: riseQ.data?.brNow.get(b.code) ?? null, ratesBase: riseQ.data?.brBase.get(b.code) ?? null,
  }));
  const gramsOf = (id: string) => staff.who.find((w) => w.id === id)?.m.fair.grams ?? 0;
  // «اشرف و محمد»: البيعة المشتركة اللي فيها أسماء — نصيب كل واحد يبان معاه لحاله (مش في وزنه ولا في الجوايز:
  // لو تدخل تكبّر أعلى وزن وتنقّص نصيب الوزن لكل الموظفين).
  const joint = jointShares(
    people0.filter((p) => isShared(p)).map((p) => ({ code: p.branch_code, name: p.salesman_name, grams: gramsOf(p.id) })),
    people0.filter((p) => !isShared(p)).map((p) => ({ id: p.id, code: p.branch_code, name: p.salesman_name })),
  );
  const lent = lentShares(q.data?.lent ?? [], people.filter((p) => !isShared(p)).map((p) => ({ id: p.id, code: p.branch_code })));
  const skipTeam = (id: string) => (q.data?.shared.has(id) ?? false) || outIds.has(id);
  const awardAll: AwardPerson[] = people.filter((p) => !isShared(p) && (!outIds.has(p.id) || managers.has(p.id))).map((p) => {
    const j = joint.get(p.id)?.grams ?? 0;
    const l = lent.get(p.id);
    return {
      id: p.id, name: p.salesman_name, code: p.branch_code, manager: managers.has(p.id), invoices: p.invoices,
      grams: gramsOf(p.id) - (l?.lentOut ?? 0) + (l?.lentIn ?? 0), joint: j || undefined,
      lentOut: l?.lentOut || undefined, lentIn: l?.lentIn || undefined, ...recOf(p), cards: p.cards, customers: p.customers, returners: p.returners,
      onTime: p.entry, evalFinal: evalOf.get(p.id) ?? null, old: q.data?.oldAward.get(p.id) ?? 0, pieces: p.pieces,
      oldShare: riseQ.data?.oldShare.get(p.branch_code) ?? null,
      // «أحسن مشرف»: فريقه (بلا المشترك واللي برا الجوايز) الشهر هذا قدام الثلاث شهور اللي قبل، وأضعف موظف عنده.
      ...(managers.has(p.id) && riseQ.data ? {
        teamNow: riseQ.data.teamNow.get(p.branch_code) ?? null,
        teamBase: riseQ.data.teamBase.get(p.branch_code) ?? null,
        teamFloor: teamFloor(riseQ.data.cur, p.branch_code, (id) => skipTeam(id) || managers.has(id)),
      } : {}),
    };
  });
  const awardPeople = awardAll.filter((p) => !outIds.has(p.id));
  const outsideMgrs = awardAll.filter((p) => outIds.has(p.id));
  // نستنوا نقاط الشهرين ونسبة القديم في المخزون زادة — باش الجوايز ما تبانش بالعدد وبعدها تتبدّل.
  const loading = q.isLoading || staff.q.isLoading || br.q.isLoading || riseQ.isLoading;
  const oldLabel = OLD_CHOICES.find(([d]) => d === oldDays)?.[1] ?? `${oldDays} يوم`;

  const personCols = (ranked: boolean): Col<Person>[] => [
    { key: "name", label: ranked ? "الموظف" : "المشرف", name: true, sort: (p) => p.salesman_name,
      render: (p) => <><span className="font-semibold">{p.salesman_name}</span><span className="block text-[10px] text-muted-foreground">{branchName(p.branch_code)}{p.invoices < MIN_INV ? " · فواتير قليلة" : ""}{outIds.has(p.id) ? " · برا ميزانية الجوايز" : splitOut.has(p.id) ? " · نصيبه من جايزة الفرع برا الميزانية" : ""}</span></> },
    { key: "score", label: "الجودة", sort: (p) => p.score, render: (p) => <span className={`text-base font-black ${scoreCls(p.score)}`}>{p.score ?? "—"}</span> },
    { wide: true, key: "inv", label: "فواتير", sort: (p) => p.invoices, render: (p) => <span className="font-bold">{p.invoices}</span> },
    { key: "rec", label: "سجّل الزبون", sort: (p) => ratio(p.with_both, p.invoices), render: (p) => of(p.with_both, p.invoices, true) },
    { key: "lvl", label: "بطاقة المستويات", sort: (p) => p.level_card, render: (p) => of(p.level_card, p.invoices) },
    { key: "stamp", label: "بطاقة الخمس شريات", sort: (p) => p.stamp_card, render: (p) => of(p.stamp_card, p.invoices) },
    { key: "ret", label: "زباين رجعوله", sort: (p) => p.returners, render: (p) => of(p.returners, p.customers) },
    { wide: true, key: "new", label: "زباين جدد", sort: (p) => p.customers - p.returners, render: (p) => of(p.customers - p.returners, p.customers) },
    { wide: true, key: "entry", label: "سجّلها في وقتها", sort: (p) => p.entry, render: (p) => (p.entry == null ? "—" : `${Math.round(p.entry)}%`) },
    { wide: true, key: "old", label: `قطع قديمة (+${oldLabel})`, sort: (p) => p.old_pieces, render: (p) => of(p.old_pieces, p.pieces) },
    { wide: true, key: "size", label: "خفيف · متوسط · تقيل", sort: (p) => p.light, render: (p) => <span className="text-[10px] sm:text-xs">{p.light} · {p.mid} · {p.heavy}</span> },
  ];
  const branchCols: Col<B>[] = [
    { key: "name", label: "الفرع", name: true, sort: (b) => b.code, render: (b) => <span className="font-semibold">{b.name}</span> },
    { key: "grams", label: "الوزن (جم) بلا عيار 21", sort: (b) => b.grams, render: (b) => <span className="font-bold">{Math.round(b.grams).toLocaleString("en-US")}{!!b.g21 && <span className="block text-[10px] font-normal text-primary">+{Math.round(b.g21).toLocaleString("en-US")} عيار 21</span>}</span> },
    { key: "inv", label: "فواتير", sort: (b) => b.invoices, render: (b) => <span className="font-bold">{b.invoices}</span> },
    { wide: true, key: "active", label: "بائعين ناشطين", sort: (b) => b.active, render: (b) => b.active },
    { key: "rec", label: "سجّلوا الزبون", sort: (b) => ratio(b.with_both, b.invoices), render: (b) => of(b.with_both, b.invoices, true) },
    { key: "cards", label: "بطاقة المستويات · الخمس شريات", sort: (b) => b.cards, render: (b) => <span className="font-bold">{b.level_card} · {b.stamp_card}<span className="block text-[10px] font-normal text-muted-foreground">من {b.invoices}</span></span> },
    { key: "ret", label: "زباين رجعوا", sort: (b) => b.returners, render: (b) => of(b.returners, b.customers) },
    { wide: true, key: "new", label: "زباين جدد", sort: (b) => b.customers - b.returners, render: (b) => of(b.customers - b.returners, b.customers) },
    { wide: true, key: "old", label: `قطع قديمة (+${oldLabel})`, sort: (b) => b.old_pieces, render: (b) => of(b.old_pieces, b.pieces) },
    { wide: true, key: "size", label: "خفيف · متوسط · تقيل", sort: (b) => b.light, render: (b) => <span className="text-[10px] sm:text-xs">{b.light} · {b.mid} · {b.heavy}</span> },
  ];
  const custCols: Col<B>[] = [
    { key: "name", label: "الفرع", name: true, sort: (b) => b.code, render: (b) => <span className="font-semibold">{b.name}</span> },
    ...(["gold", "silver", "bronze"] as const).map((k): Col<B> => ({
      key: k, label: { gold: "🥇 ذهبي", silver: "🥈 فضي", bronze: "🥉 برونزي" }[k], sort: (b) => b.tier?.[k] ?? null,
      render: (b) => (b.tier ? <span className="font-bold">{b.tier[k]}<span className="block text-[10px] font-normal text-muted-foreground">عندهم بطاقة {b.tier[`${k}Card`]}</span></span> : "—"),
    })),
    { key: "stamp", label: "بطاقة الخمس شريات", sort: (b) => b.stamps?.holders ?? null,
      render: (b) => (b.stamps ? <span className="font-bold">{b.stamps.holders}<span className="block text-[10px] font-normal text-muted-foreground">بدوا يجمّعوا {b.stamps.in_progress}{b.stamps.rewards_unused ? ` · هدية ما استعملوهاش ${b.stamps.rewards_unused}` : ""}</span></span> : "0") },
  ];

  return (
    <div ref={paperRef} className="mx-auto max-w-6xl space-y-3">
      <style>{"@media print { @page { size: A4 landscape; margin: 9mm; } body { background: #fff !important; } }"}</style>
      <PrintCover label={periodLabel(period)} printedAt={new Date().toLocaleString("en-GB", { timeZone: "Africa/Tripoli", dateStyle: "short", timeStyle: "short" })} />
      <Card className="min-w-0 space-y-2 p-3 print:hidden">
        <h2 className="text-lg font-bold">الاجتماع — {periodLabel(period)}</h2>
        <div className="flex flex-wrap items-center gap-2">
          <MonthPicker value={period} onChange={setPeriod} />
          <PaperButtons disabled={loading} root={paperRef} fileName={`ورق الاجتماع - ${periodLabel(period)}.pdf`} />
        </div>
        {/* ترتيب الاجتماع: كل زر يوديك لجزءه. */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="font-bold text-muted-foreground">ترتيب الاجتماع:</span>
          {AGENDA.map(([id, l], i) => (
            <button key={id} type="button" onClick={() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" })}
              className="rounded-full border bg-card px-2.5 py-1 font-semibold hover:bg-secondary">{i + 1}. {l}</button>
          ))}
        </div>
        <details className="rounded-lg border bg-muted/30 px-3 py-2">
          <summary className="cursor-pointer text-xs font-bold">كيف تنقرا الأرقام؟ — الجودة، القطع القديمة، والمشرفين</summary>
          <div className="mt-2 space-y-2">
            <p className="text-xs leading-relaxed text-muted-foreground">
              كل الأرقام أعداد: «15 من 27» يعني 15 فاتورة من 27. في التليفون تبان الأعمدة المهمة بس — كل التفاصيل على اللابتوب ولا التليفون بالعرض.
              الجوايز (فوق) فيها الفلوس ووزن كل واحد بنسبة صغيرة؛ الجداول تحت أعداد بس بلا فلوس ولا وزن لكل موظف. الترتيب بالأحسن، واضغط على أي عمود ترتّب بيه.
              <b> الجودة</b> من 100 (في الجداول): متوسط 3 حاجات — سجّل الزبون (الاسم والرقم)، بطاقة الولاء (المستويات ولا الخمس شريات)، وسجّل الفاتورة في وقتها. الزباين اللي رجعوا تبان بالعدد. الترتيب العام بالجوايز في «كل واحد وشن دار».
              <b> الفاتورة الكبيرة ما تزيدش ولا تنقّص النقاط</b>، والمشرفين لحالهم (ياخذوا البيعات الكبيرة)، و«البيعة المشتركة» تنحسب للفرع بس.
            </p>
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-muted-foreground">في الجداول، القطعة «قديمة» لو قعدت في المحل أكثر من (الجوايز دايماً سنة):</span>
              {OLD_CHOICES.map(([d, l]) => (
                <button key={d} type="button" onClick={() => setOldDays(d)} className={`rounded-full border px-2.5 py-1 font-semibold ${oldDays === d ? "border-primary bg-primary text-primary-foreground" : "bg-card"}`}>{l}</button>
              ))}
            </div>
            <p className="text-[11px] leading-relaxed text-muted-foreground">
              عن القطع القديمة: أغلب البضاعة دخلت في صيف 2025 (يونيو لأكتوبر)، وبعدها دفعات صغيرة (مارس، يوليو، سبتمبر 2026) — فنص المخزون عمره أكثر من سنة.
              بـ«6 شهور» تقريباً كل القطع تطلع قديمة وما تفرقش بين حد؛ «سنة» تفرّق بين اللي يبيع من البضاعة القديمة واللي يبيع الجديد بس.
              اسم البائع في الفواتير بدا من نوفمبر 2026 — الشهور قبله فاضية لين تتعاود المزامنة الكاملة من أمارسوفت.
            </p>
          </div>
        </details>
      </Card>

      {loading ? <div className="flex justify-center py-10"><Loader2 className="size-6 animate-spin text-primary" /></div>
        : !people.length ? <Card className="p-4 text-sm">ما فيش بائعين في فواتير الفترة هذي — اسم البائع بدا يتسجّل من نوفمبر 2026. اختار نوفمبر ولا بعده.</Card>
        : (<>
          <FixCard items={fixList({ branches: awardBranches, people: awardPeople, open: to >= tripoliToday(), noWa: !wa, waPart, checks: checks.data, extras: extrasList })} />
          <div id="m-awards" className="scroll-mt-20"><AwardsCard month={from.slice(0, 7) === to.slice(0, 7) ? from.slice(0, 7) : null} key={from} branches={awardBranches} people={awardPeople} rise={riseQ.data?.rise} label={periodLabel(period)} open={to >= tripoliToday()} noWa={!wa} waPart={waPart} /></div>
          <div id="m-everyone" className="scroll-mt-20"><EveryoneCard branches={awardBranches} people={awardPeople} outside={outsideMgrs} rise={riseQ.data?.rise} /></div>
          <Card id="m-tables" className="min-w-0 scroll-mt-20 space-y-2 p-3 print:break-before-page print:shadow-none">
            <h3 className="font-bold">الفروع</h3>
            <SortTable rows={branches} rowKey={(b) => b.code} initial="grams" cols={branchCols} />
          </Card>
          <Karat21Card from={from} to={to} branchName={(c) => branchName(c)} />
          <Card className="min-w-0 space-y-2 p-3 print:break-inside-avoid print:shadow-none">
            <h3 className="font-bold">زباين كل فرع</h3>
            <p className="text-xs text-muted-foreground">
              كم زبون يستاهل كل مستوى من مشترياته، وكم منهم عنده البطاقة فعلاً — والباقي فرصة. وبطاقة الخمس شريات لمخرّم: لكل الزباين، حتى اللي ما يوصلوش أرقام المستويات.
            </p>
            <SortTable rows={branches} rowKey={(b) => b.code} initial="gold" cols={custCols} />
          </Card>
          <Card className="min-w-0 space-y-2 p-3 print:break-before-page print:shadow-none">
            <h3 className="font-bold">الموظفين — الأحسن فوق</h3>
            <p className="text-xs text-muted-foreground">اللي عنده أقل من {MIN_INV} فواتير ما عندهش «جودة» (يبان تحت). «خفيف · متوسط · تقيل»: كم فاتورة تحت 5 جم، ومن 5 لـ 20، وفوق 20 — للمعلومة بس.</p>
            <SortTable rows={emps} rowKey={(p) => p.id} initial="score" numbered cols={personCols(true)} />
          </Card>
          {mgrs.length > 0 && (
            <Card className="min-w-0 space-y-2 p-3 print:break-inside-avoid print:shadow-none">
              <h3 className="font-bold">المشرفين — لحالهم</h3>
              <p className="text-xs text-muted-foreground">المشرفين ياخذوا البيعات الكبيرة، فما يتقارنوش بالموظفين.</p>
              <SortTable rows={mgrs} rowKey={(p) => p.id} initial="score" cols={personCols(false)} />
            </Card>
          )}
          <div id="m-how" className="scroll-mt-20">
            <HowCard items={howCounted(awardBranches, awardPeople, wa?.branches, waQ.setup?.settings?.window_min)} />
          </div>
        </>)}
    </div>
  );
}

// ===== جوايز الشهر =====
const load = <T,>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v == null ? d : (JSON.parse(v) as T); } catch { return d; } };
const save = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } };
const AWARD_LABEL: Record<AwardKey, string> = {
  branch: "أحسن فرع", improved: "أكثر فرع تطوّر", manager: "أحسن مشرف", employee: "أحسن موظف", sales: "أحسن موظف مبيعات", rising: "أكثر واحد تحسّن",
};
const fmt = (v: number) => Math.round(v).toLocaleString("en-US");

/** جوايز الشهر: الفايزين وليش، ويستحقوا الشكر (قربوا)، والفلوس وكشف الصرف. */
function AwardsCard({ branches, people, rise, label, month, open, noWa, waPart }: {
  branches: AwardBranch[]; people: AwardPerson[]; rise?: RiseMap; label: string; month: string | null; open: boolean; noWa: boolean; waPart: string | null;
}) {
  const [budget, setBudgetS] = useState(() => load("meeting.awards.budget.v2", 10000));
  const [shares, setSharesS] = useState<Record<AwardKey, number>>(() => ({ ...AWARD_SHARES, ...load("meeting.awards.shares.v2", {}) }));
  const setBudget = (v: number) => { setBudgetS(v); save("meeting.awards.budget.v2", v); };
  const setShare = (k: AwardKey, v: number) => { const n = { ...shares, [k]: v }; setSharesS(n); save("meeting.awards.shares.v2", n); };

  const awards = computeAwards(branches, people, { rise });
  const money = awardMoney(awards, budget, shares);
  // «برا الجوايز» (المحاسب والعمال): من برا الميزانية، وما يدخلوش في تقسيم جايزة الفرع.
  const extrasQ = useAwardExtras();
  const extras = extrasPay(extrasFor(extrasQ.data, month), money);
  const rewards = extras.filter((x) => x.period && x.total > 0).sort((a, b) => b.total - a.total);
  const extraRows = extras.filter((x) => x.total > 0).sort((a, b) => b.total - a.total);
  const extrasTotal = extraRows.reduce((a, x) => a + x.total, 0);
  const noEvalM = people.filter((p) => p.manager && p.evalFinal == null);
  const noEvalE = people.filter((p) => !p.manager && p.invoices >= MIN_INV && p.evalFinal == null);
  const imp = improvements(branches, people, awards, { rise });
  const { thanks, winners: winnerNotes } = thanksList(awards, { people, branches, imp });
  // اللي في «يستحقوا الشكر» ملاحظاتهم مكتوبة معاهم — ما يتعاودوش في «شن ناقص».
  const thanked = new Set(thanks.map((t) => t.name));
  const impRest = imp.filter((x) => !thanked.has(x.name));
  // كشف الصرف: كل واحد كم ياخذ في المجموع، ومن أنهي جوايز.
  const payout = new Map<string, { awards: number; from: string[] }>();
  const row = (name: string) => payout.get(name) ?? { awards: 0, from: [] };
  for (const a of money) for (const p of a.pay) {
    if (!p.amount) continue;
    const e = row(p.name);
    e.awards += p.amount; e.from.push(`${a.title} ${fmt(p.amount)}`);
    payout.set(p.name, e);
  }
  const payRows = [...payout.entries()].sort((a, b) => b[1].awards - a[1].awards);
  const paidAwards = payRows.reduce((a, [, e]) => a + e.awards, 0);
  const activeKeys = money.filter((a) => a.amount > 0).map((a) => a.key);
  const shareSum = activeKeys.reduce((a, k) => a + (shares[k] ?? 0), 0) || 1;

  return (
    <Card className="min-w-0 space-y-3 border-primary/40 bg-gold-soft p-3 print:break-before-page print:shadow-none">
      <h3 className="text-lg font-bold">🏅 جوايز {label}</h3>
      {open && <p className="rounded-lg bg-amber-500/15 p-2 text-xs font-semibold text-amber-800 dark:text-amber-300">الشهر هذا لسه ما كملش — الجوايز تتبدّل لين آخر يوم. أعلنها بعد ما يكمل.</p>}
      {noWa && <p className="rounded-lg bg-amber-500/15 p-2 text-xs font-semibold text-amber-800 dark:text-amber-300">{waPart ? `ملف الواتساب ناقص (فيه ${waPart} بس) وما انحسبش لأي فرع` : "ما فيش ملف واتساب للشهر هذا"} — «أحسن فرع» انحسب بلا سرعة الرد. ارفعه من <TabLink to="/team" tab="replies" className="underline">سرعة الرد في الواتساب</TabLink>.</p>}
      {noEvalM.length + noEvalE.length > 0 ? (
        <p className="rounded-lg bg-red-500/10 p-2 text-xs font-semibold text-red-800 dark:text-red-300 print:hidden">
          ⚠️ قبل ما تعلن: ناقصهم تقييم الشهر — {[
            noEvalM.length ? `${noEvalM.length} ${noEvalM.length === 1 ? "مشرف" : "مشرفين"}` : "",
            noEvalE.length ? `${noEvalE.length} ${noEvalE.length === 1 ? "موظف" : "موظفين"}` : "",
          ].filter(Boolean).join(" و")}. الأسماء في «قبل الاجتماع» فوق، وكمّلوهم من لوحة التقييم.
        </p>
      ) : <p className="rounded-lg bg-card/60 p-2 text-xs">✓ كل الموظفين والمشرفين اتقيّموا الشهر هذا.</p>}
      <PaperFold title="📜 قواعد الجوايز" note="كيف ينحسب كل شي: الفرع، المشرف، الموظف، الوزن، الولاء، الزبائن، والبضاعة القديمة — اضغط تقرا">
        <div className="space-y-2">
          <p className="text-xs leading-relaxed text-muted-foreground">
            قواعد ثابتة: الفرع ينقارن بعادته (نصيبه من بيع الفروع الشهر هذا قدام نصيبه المعتاد في السنة اللي فاتت — الموسم ونص الشهر يجوا على الكل فما يظلموش حد؛ كل بيع الفرع حتى المشترك، بلا المسبوك والكسر)؛ «أكثر فرع تطوّر» من 100 والفرع قدام نفسه: الوزن قدام عادته {IMP_POINTS.grams}، الفواتير قدام عادتها {IMP_POINTS.invoices}، وتحسّنه قدام الثلاث شهور اللي قبل في تسجيل الزبون {IMP_POINTS.rec}
            والولاء {IMP_POINTS.cards} و«في وقتها» {IMP_POINTS.onTime} — باش الشهر اللي ما فيهش خدمة ما يظلمش حد، ولازم يسجّل الزبون في {MIN_REC * 100}% من فواتيره؛
            النقاط دايماً أرقام كاملة: في «أحسن فرع» (من 100: التسجيل وفي وقتها والوزن والفواتير 15 لكل واحد، التطوّر والولاء 10، الزباين اللي رجعوا والجدد والقديم والواتساب 5) الأحسن في كل بند ياخذ نقاطه كاملة والباقي على قد رقمه من رقم الأحسن
            (الفرق الصغير ياخذ نقاط قليلة)، والموظفين من 100 — واللي يتعادلوا القاعدة مكتوبة جنبهم؛ وكل موظف جايزة وحدة بس، والتوزيع من الأكبر للأصغر (أحسن موظف، بعدها المبيعات، بعدها أكثر واحد تحسّن) باش الأعلى نتيجة ياخذ الأكبر.
            عدد الفواتير {Math.round(EMP_INV_SHARE * 100)}% من «أحسن موظف» (قدام الأكثر فواتير بين الموظفين). فواتير نفس الزبون عند نفس البائع في نفس اليوم تنحسب بيعة وحدة (الوزن ينحسب كله)، و«زبون رجع» يعني شرى في يوم ثاني، واسم الفرع مكان اسم الزبون ما ينحسبش تسجيل.
            <b>عيار 21 برا كل وزن في الجوايز</b> (حتى في عادة الفرع)، لأنه في حي الأندلس والجرابة بس — يبان لحاله تحت جدول الفروع.
            الوزن: {Math.round(EMP_WEIGHT_SHARE * 100)}% بس في «أحسن موظف» (الجودة هي الأساس، والبيعات الكبيرة غالباً ياخذها المشرف)،
            و{Math.round(SALES_WEIGHT_SHARE * 100)}% في «أحسن موظف مبيعات» (الفواتير أول فيها، بعدها الوزن).
            تقييم المشرف {Math.round(EMP_EVAL_SHARE * 100)}% بس في «أحسن موظف» — واللي ما اتقيّمش يبان في «قبل الاجتماع».
            📈 «أكثر واحد تحسّن»: أكثر واحد زادت نقاطه في «أحسن موظف» على الشهر اللي فات (بلا تقييم المشرف) — كل واحد ينقارن بروحه.
          </p>
          <p className="rounded-lg bg-card/60 p-2 text-xs leading-relaxed">
            🧭 <b>«أحسن مشرف» من 100، ومش نسخة من «أحسن فرع»</b>: فريقه يتقاس قدام نفسه في الثلاث شهور اللي قبل — تسجيل الزبون {MGR_POINTS.rec}،
            بطاقة الولاء {MGR_POINTS.cards}، الفاتورة في وقتها {MGR_POINTS.onTime} (كم سكّر من الفرق اللي كان ناقصه، فالفرع الضعيف اللي تحسّن ياخذ زي القوي اللي تحسّن)؛
            موظفينه تحسّنوا على الشهر اللي فات {MGR_POINTS.rise}؛ أضعف موظف عنده {MGR_POINTS.floor} (ما يخليش حد يطيح)؛ القديم على قد مخزون فرعه {MGR_POINTS.old}؛
            تقييم موظفينه ليه {MGR_POINTS.eval}؛ وبيعه هو {MGR_POINTS.ownGrams + MGR_POINTS.ownInv + MGR_POINTS.ownRec + MGR_POINTS.ownCards}
            (الوزن {MGR_POINTS.ownGrams}، الفواتير {MGR_POINTS.ownInv}، تسجيل الزبون {MGR_POINTS.ownRec}، الولاء {MGR_POINTS.ownCards}) — المشرف اللي ما يبيعش ياخذ صفر فيها.
            فواتيره هو ما تدخلش في نسب فريقه (تنحسب في بيعه بس).
            البند اللي ما عندهش رقم (موظفينه ما قيّموهش لين توا، ولا ما فيش أرقام قبل) ما ينحسبش عليه. البيعة المشتركة واللي برا الجوايز ما يدخلوش في فريقه.
          </p>
          <p className="rounded-lg bg-card/60 p-2 text-xs leading-relaxed">
            📝 <b>تسجيل الزبون بنسبة</b> (في كل الجوايز): الاسم والرقم مع بعض = الفاتورة كاملة، الاسم بس = {REC_NAME_SHARE * 100}%، الرقم بس = {REC_PHONE_SHARE * 100}%، ولا حاجة = صفر —
            باش ما يتظلمش اللي الزبون رفض يعطيه رقمه. لكن الرقم مهم (بيه بطاقة الولاء والواتساب ونعرفوا الزبون لو رجع). جنب كل واحد مكتوب كم فاتورة فيها الاسم بس — جيب رقمها.
          </p>
          <p className="rounded-lg bg-card/60 p-2 text-xs leading-relaxed">
            ⚖️ <b>الوزن وعدد الفواتير داخلين في «أحسن فرع»</b>: {VOLUME_POINTS} نقاط لكل واحد زي باقي البنود
            (الأكثر وزن ياخذ {VOLUME_POINTS}، والباقي على قد وزنه منه) — جهد الفرع اللي يبيع أكثر ينحسب، والتسجيل والوقت والواتساب والولاء معاه.
            و«التطوّر» الفرع قدام عادته: من ديسمبر 2026 نصه وزن ونصه عدد فواتير (قبل كان بالوزن بس).
          </p>
          <p className="rounded-lg bg-card/60 p-2 text-xs leading-relaxed">
            💳 <b>بطاقة الولاء داخلة في كل الجوايز</b> (فاتورة لزبون عنده بطاقة المستويات ولا الخمس شريات): نقطة من نقاط «أحسن فرع» و«أحسن مشرف»،
            جزء من «أحسن موظف»، و{Math.round(SALES_LOYALTY_SHARE * 100)}% من «أحسن موظف مبيعات»
            ({Math.round(SALES_INV_SHARE * 100)}% عدد الفواتير و{Math.round(SALES_WEIGHT_SHARE * 100)}% الوزن).
            تنحسب من الفواتير اللي فيها رقم الزبون بس (اسم بس ما يدخلش لا ليه ولا عليه)، واللي يوصل {LOYALTY_TARGET}% ببطاقة ياخذها كاملة —
            يعني الولاء ينقص بس على اللي ما يقدّمش البطاقة، وما يفرّقش بين اللي يشتغلوا عليها. اللي ما عنده ولا فاتورة برقم، ما تنحسبش عليه.
          </p>
          <p className="rounded-lg bg-card/60 p-2 text-xs leading-relaxed">
            👥 <b>كم زبون رجع وكم زبون جديد</b> داخلين بنسبة صغيرة: {CUSTOMER_POINTS} نقاط من 100 لكل واحد في «أحسن فرع»،
            و{Math.round(CUSTOMER_SHARE * 100)}% لكل واحد في «أحسن موظف» و«أحسن موظف مبيعات» (قدام الأكثر بين الموظفين). الزبون يتحسب لو رقمه مسجّل في الفاتورة.
          </p>
          <p className="rounded-lg bg-card/60 p-2 text-xs leading-relaxed">
            📦 <b>البضاعة القديمة داخلة في الجوايز «على قد مخزون كل فرع»</b>: «قديمة» = أكثر من سنة في المحل (دايماً، مهما كان الزر فوق)،
            والحسبة نسبة القديم في البيع قدام نسبة القديم في مخزون الفرع أول الشهر — كل فرع يتقاس ببضاعته (القديم 59–82% من مخزون الفروع،
            وقطع السنة ونص في حي الأندلس والنوفليين بس). {OLD_POINTS} نقاط من 100 في «أحسن فرع»،
            و{Math.round(OLD_SHARE * 100)}% في «أحسن موظف» (قدام الأحسن بين الموظفين).
            <br />🤝 <b>البيعة المشتركة</b> («اشرف و محمد») لحالها: مش في وزن موظف ولا في جوايز الموظفين — تبان مع أصحابها في «كل واحد وشن دار». لكنها تقعد في وزن الفرع وفواتيره (أحسن فرع، التطوّر).
            <br />🔁 <b>قطعة فرع ثاني</b> (جت لفرعك من فرع ثاني قبل البيعة بأسبوع ولا أقل، وانباعت عندك): وزنها يقعد للفرع اللي كانت عنده ويتقسم بالتساوي على موظفينه،
            والفرع اللي باعها ما ياخذش وزنها — الفاتورة نفسها (العدد، الزبون، الولاء، الوقت) تقعد للبياع. القطع اللي تحوّلت من زمان تقعد للفرع اللي باعها.
          </p>
        </div>
      </PaperFold>

      <div className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-3">
        {money.map((a) => (
          <div key={a.key} className="min-w-0 space-y-1 rounded-xl border bg-card p-3 print:break-inside-avoid">
            <p className="text-xs font-semibold text-muted-foreground">{a.icon} {a.title}</p>
            <p className="text-lg font-black leading-tight">{a.winner ?? "—"}{a.branch && a.branch !== a.winner ? <span className="text-xs font-normal text-muted-foreground"> · {a.branch}</span> : null}</p>
            <p className="text-xs leading-relaxed">{a.why}</p>
            {a.runnerUp && <p className="text-[11px] text-muted-foreground">الثاني: {a.runnerUp}</p>}
            {a.amount > 0 && (
              <p className="border-t pt-1 text-sm font-bold text-emerald-700 dark:text-emerald-400">
                {fmt(a.amount)} د.ل{a.pay.length > 1 ? ` — ${a.pay.length} أشخاص: ${a.pay.map((p) => `${p.name} ${fmt(p.amount)}`).join("، ")}` : ""}
              </p>
            )}
            {extras.filter((x) => x.from.some((f) => f.key === a.key)).map((x) => (
              <p key={x.id} className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                + {x.name} {fmt(x.from.find((f) => f.key === a.key)!.amount)} د.ل <span className="font-normal text-muted-foreground">(برا الميزانية)</span>
              </p>
            ))}
          </div>
        ))}
      </div>


      {rewards.length > 0 && (
        <div className="space-y-1.5 rounded-xl border bg-card p-3 print:break-inside-avoid">
          <h4 className="font-bold">🎁 مكافآت الشهر — للي ما خذوش جايزة</h4>
          {rewards.map((x) => (
            <div key={x.id} className="border-t pt-1.5 text-sm">
              <p className="flex items-baseline justify-between gap-2">
                <span className="min-w-0 font-semibold">{x.name} <span className="text-xs font-normal text-muted-foreground">{branches.find((b) => b.code === x.code)?.name}</span></span>
                <b className="shrink-0 tabular-nums text-emerald-700 dark:text-emerald-400">{fmt(x.total)} د.ل</b>
              </p>
              {x.reason && <p className="text-xs leading-relaxed text-muted-foreground">{x.reason}</p>}
            </div>
          ))}
        </div>
      )}

      {thanks.length > 0 && (
        <div className="space-y-1.5 rounded-xl border bg-card p-3">
          <h4 className="font-bold">🙏 يستحقوا الشكر — ما خذوش جايزة لكن قربوا ولا تعبوا</h4>
          <p className="text-xs text-muted-foreground">
            رقمهم {Math.round(CLOSE_RATIO * 100)}% من رقم الفايز على الأقل، ولا باعوا أكثر وزن — اشكرهم قدام الكل، وقولهم ملاحظاتهم:
            <span className="font-semibold text-red-700 dark:text-red-400"> ✗ شن ناقص</span> و<span className="font-semibold text-emerald-800 dark:text-emerald-300">→ شن كان يخلّيهم يربحوا</span>.
          </p>
          {thanks.map((t) => (
            <div key={t.name} className="space-y-0.5 border-t pt-1.5 text-sm">
              <p className="font-semibold">{t.name}{t.branch && t.branch !== t.name ? <span className="text-xs font-normal text-muted-foreground"> · {t.branch}</span> : null}</p>
              {t.notes.map((n) => <p key={n} className={`text-xs ${n.startsWith("🏋️") ? "font-semibold text-emerald-800 dark:text-emerald-300" : "text-muted-foreground"}`}>{n}</p>)}
              {t.problems.map((pr) => <p key={pr} className="text-xs text-red-700 dark:text-red-400">✗ {pr}</p>)}
              {t.toWin.map((w) => <p key={w} className="text-xs text-emerald-800 dark:text-emerald-300">→ باش يربح {w}</p>)}
            </div>
          ))}
        </div>
      )}

      {winnerNotes.length > 0 && (
        <PaperFold title={`📝 ملاحظات للي خذوا جايزة — ${winnerNotes.length}`} note="قربوا من جايزة ثانية — اضغط تفتح">
          <div className="space-y-1.5 rounded-xl border bg-card p-3">
            <h4 className="hidden font-bold print:block">📝 ملاحظات للي خذوا جايزة — قربوا من جايزة ثانية</h4>
            <p className="text-xs text-muted-foreground">خذوا جايزة (هم ولا فرعهم)، وكانوا قريبين من جايزة ثانية — باش يعرفوا شن ناقصهم.</p>
            {winnerNotes.map((t) => (
              <div key={t.name} className="border-t pt-1.5 text-sm">
                <p className="font-semibold">
                  {t.name}{t.branch && t.branch !== t.name ? <span className="text-xs font-normal text-muted-foreground"> · {t.branch}</span> : null}
                  <span className="mr-1 rounded-full bg-emerald-500/15 px-1.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">خذا: {t.won.join("، ")}</span>
                </p>
                {t.notes.map((n) => <p key={n} className="text-xs text-muted-foreground">{n}</p>)}
              </div>
            ))}
          </div>
        </PaperFold>
      )}

      {impRest.length > 0 && (
        <PaperFold title={`📋 شن ناقص اللي ما ربحوش — ${impRest.length}`} note="لكل فرع ومشرف وموظف: شن ناقصه وكيف يربح — اضغط تفتح">
          <div className="space-y-2 rounded-xl border bg-card p-3">
            <h4 className="hidden font-bold print:block">📋 شن ناقص اللي ما ربحوش</h4>
            <p className="text-xs leading-relaxed text-muted-foreground">
              لكل فرع ومشرف وموظف ما خذاش جايزته: <span className="font-semibold text-red-700 dark:text-red-400">✗ نقاط الضعف بالأرقام</span>
              (⚠️ = عنده 2 وفوق — يحتاج يتحسّن)، و<span className="font-semibold text-emerald-800 dark:text-emerald-300">→ باش يربح</span>: الهدف اللي كان يخلّيه ياخذ الجايزة الشهر هذا، بنفس الحسبة بالضبط.
              {thanked.size > 0 && " اللي في «يستحقوا الشكر» ملاحظاتهم فوق معاهم."}
            </p>
            {(["branch", "manager", "employee"] as const).map((kind) => {
              const xs = impRest.filter((x) => x.kind === kind);
              if (!xs.length) return null;
              return (
                <div key={kind} className="space-y-1.5">
                  <p className="text-sm font-bold text-muted-foreground">{{ branch: "الفروع", manager: "المشرفين", employee: "الموظفين" }[kind]}</p>
                  <div className="grid grid-cols-1 gap-2 lg:grid-cols-2 print:grid-cols-2">
                    {xs.map((x) => (
                      <div key={`${x.kind}|${x.name}|${x.branch}`} className={`min-w-0 space-y-1 rounded-lg border p-2 ${x.weak ? "border-red-300 bg-red-50/60 dark:border-red-900 dark:bg-red-950/20" : ""}`}>
                        <p className="flex flex-wrap items-center gap-1 text-sm font-semibold">
                          {x.weak ? "⚠️ " : ""}{x.name}{x.branch ? <span className="text-xs font-normal text-muted-foreground">· {x.branch}</span> : null}
                          {x.weak && <span className="rounded-full bg-red-500/15 px-1.5 text-[10px] font-bold text-red-700 dark:text-red-300">يحتاج يتحسّن</span>}
                          {x.got.length > 0 && <span className="rounded-full bg-emerald-500/15 px-1.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">خذا: {x.got.join("، ")}</span>}
                        </p>
                        {x.problems.map((pr) => <p key={pr} className="text-xs text-red-700 dark:text-red-400">✗ {pr}</p>)}
                        {!x.problems.length && <p className="text-xs text-muted-foreground">ما فيش نقاط ضعف واضحة — قريب.</p>}
                        {x.toWin.map((t) => <p key={t} className="text-xs text-emerald-800 dark:text-emerald-300">→ باش يربح {t}</p>)}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </PaperFold>
      )}

      <p className="hidden text-sm print:block">
        <b>ميزانية المكافآت {fmt(budget)} د.ل</b> — تتقسم على الجوايز اللي فيها فايز:{" "}
        {AWARD_KEYS.filter((k) => activeKeys.includes(k)).map((k) => `${AWARD_LABEL[k]} ${shares[k]}%`).join(" · ")}. جايزة الفرع بالتساوي على بياعين فريقه؛
        المحاسب والعمال من برا الميزانية (في كشف الصرف).
      </p>
      <PaperFold screenOnly title={`⚙️ الميزانية و«برا الجوايز» — ${fmt(budget)} د.ل`} note="تقسيم الميزانية على الجوايز، والمحاسب والعمال (من برا الميزانية)">
        <div className="space-y-2 rounded-xl border bg-card p-3 print:hidden">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-bold">ميزانية المكافآت</span>
            <Input type="number" inputMode="numeric" min={0} value={budget || ""} className="h-9 w-32"
              onChange={(e) => setBudget(Math.max(0, Number(e.target.value) || 0))} />
            <span className="text-sm">د.ل</span>
          </div>
          <p className="text-[11px] text-muted-foreground">تتقسم على الجوايز اللي فيها فايز بالنسب هذي (لو جايزة ما فيهاش فايز، نصيبها يتوزّع على الباقيين). جايزة الفرع بالتساوي على بياعين فريقه (المحاسب والعمال برا — تحت).</p>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {AWARD_KEYS.map((k) => (
              <label key={k} className="flex items-center justify-between gap-1 rounded-lg border px-2 py-1 text-xs">
                <span className="min-w-0 truncate">{AWARD_LABEL[k]}</span>
                <span className="flex items-center gap-0.5">
                  <input type="number" min={0} max={100} step={0.5} value={shares[k]} onChange={(e) => setShare(k, Math.max(0, Number(e.target.value) || 0))}
                    className="h-7 w-12 rounded border bg-background px-1 text-center tabular-nums" />%
                </span>
              </label>
            ))}
          </div>
          {Math.abs(shareSum - 100) > 0.01 && <p className="text-[11px] text-amber-700 dark:text-amber-400">مجموع النسب {shareSum}% — تتقسم على مجموعها (كأنها من {shareSum}).</p>}
        </div>

        <div>
          <AwardExtrasEditor extras={extrasFor(extrasQ.data, month)} branches={branches.map((b) => ({ code: b.code, name: b.name }))}
            totals={new Map(extras.map((x) => [x.id, x.total]))} />
        </div>
      </PaperFold>

      {(payRows.length > 0 || extraRows.length > 0) && (
        <PaperFold title={`💵 كشف الصرف — ${fmt(paidAwards + extrasTotal)} د.ل`} note={`${payRows.length + extraRows.length} واحد: كل واحد قداش ومن أنهي جايزة — اضغط تفتح`}>
          <div className="space-y-1.5 rounded-xl border bg-card p-3 print:break-inside-avoid">
            <h4 className="hidden font-bold print:block">💵 كشف الصرف</h4>
            <table className="w-full table-fixed text-sm">
              <thead>
                <tr className="text-[11px] text-muted-foreground">
                  <th className="w-[26%] py-1 text-right font-semibold">الاسم</th><th className="text-right font-semibold">من أنهي جايزة</th>
                  <th className="w-[20%] font-semibold">المجموع</th>
                </tr>
              </thead>
              <tbody>
                {payRows.map(([name, e]) => (
                  <tr key={name} className="border-t">
                    <td className="py-1.5 font-semibold">{name}</td>
                    <td className="text-xs text-muted-foreground">{e.from.join(" · ") || "—"}</td>
                    <td className="text-center font-bold tabular-nums text-emerald-700 dark:text-emerald-400">{fmt(e.awards)}</td>
                  </tr>
                ))}
                <tr className="border-t-2 font-bold">
                  <td className="py-1.5">{extraRows.length ? "من الميزانية" : "المجموع"}</td><td />
                  <td className="text-center tabular-nums">{fmt(paidAwards)} د.ل</td>
                </tr>
                {extraRows.map((x) => (
                  <tr key={x.id} className="border-t">
                    <td className="py-1.5 font-semibold">{x.name}</td>
                    <td className="text-xs text-muted-foreground">{x.from.map((f) => `${f.title} ${fmt(f.amount)}`).join(" · ")} — برا الميزانية</td>
                    <td className="text-center font-bold tabular-nums text-emerald-700 dark:text-emerald-400">{fmt(x.total)}</td>
                  </tr>
                ))}
                {extraRows.length > 0 && (
                  <>
                    <tr className="border-t font-bold">
                      <td className="py-1.5">برا الميزانية</td><td />
                      <td className="text-center tabular-nums">{fmt(extrasTotal)} د.ل</td>
                    </tr>
                    <tr className="border-t-2 font-black">
                      <td className="py-1.5">الكل</td><td />
                      <td className="text-center tabular-nums">{fmt(paidAwards + extrasTotal)} د.ل</td>
                    </tr>
                  </>
                )}
              </tbody>
            </table>
            {Math.abs(paidAwards - budget) > 0 && Math.abs(paidAwards - budget) < 20 && <p className="text-[11px] text-muted-foreground">فرق {fmt(Math.abs(paidAwards - budget))} د.ل من التقريب.</p>}
          </div>
        </PaperFold>
      )}
    </Card>
  );
}

/** «كل واحد وشن دار»: كل فرع ومشرف وموظف — حتى اللي ما ربحوش ولا فواتيرهم قليلة — بترتيبه وأحسن حاجة دارها. */
function EveryoneCard({ branches, people, outside, rise }: { branches: AwardBranch[]; people: AwardPerson[]; outside: AwardPerson[]; rise?: RiseMap }) {
  const awards = computeAwards(branches, people, { rise });
  // برا الميزانية: يبان بنقاطه بين المشرفين، بلا ترتيب — ونقاط الباقيين وترتيبهم ما يتأثروش بيه.
  const names = new Set(outside.map((p) => p.name));
  const outRows = outside.length ? everyone(branches, [...people, ...outside], awards, { rise })
    .filter((x) => x.kind === "manager" && names.has(x.name))
    .map((x) => ({ ...x, rank: null, won: [], medals: [], note: `برا ميزانية الجوايز — ياخذ نصيبه لحاله لو فرعه ربح. شغله: ${x.score}` })) : [];
  const list = [...everyone(branches, people, awards, { rise }), ...outRows];
  const groups = [
    { kind: "branch", title: "الفروع", how: "بنقاط «أحسن فرع»." },
    { kind: "manager", title: "المشرفين", how: "بنقاط «أحسن مشرف»: تطوّر فريقهم قدام عادته وتحسّن موظفينهم، أضعف موظف، القديم، بيعهم هم، وتقييم موظفينهم — وميدالياتهم على شغلهم هم وعلى فريقهم." },
    { kind: "employee", title: "الموظفين",
      how: "الترتيب العام = متوسط «أحسن موظف» و«أحسن موظف مبيعات»، كل وحدة قدام الأحسن فيها — الجودة والكمية مع بعض." },
  ] as const;
  return (
    <Card className="min-w-0 space-y-3 p-3 print:break-before-page print:shadow-none">
      <h3 className="text-lg font-bold">🌟 كل واحد وشن دار — الترتيب الكامل</h3>
      <PaperFold title="ℹ️ كيف ينقرا الترتيب؟" note="🥇🥈🥉، القطع القديمة، والبيعة المشتركة">
        <p className="text-xs leading-relaxed text-muted-foreground">
          ما فيش حد يتنسى: كل واحد بترتيبه بنفس حسبة الجوايز، و🥇🥈🥉 في كل حاجة كان فيها من الأوائل (الموظفين: الثلاثة الأوائل؛ الفروع والمشرفين: الأول بس)،
          وتحتها أرقامه كلها. «قطع قديمة» هنا = أكثر من سنة (نفس الجوايز)، و🤝 البيعة المشتركة مكتوبة لحالها.
        </p>
      </PaperFold>
      {groups.map((g) => {
        const xs = list.filter((x) => x.kind === g.kind);
        if (!xs.length) return null;
        return (
          <div key={g.kind} className="space-y-1.5">
            <p className="text-sm font-bold">{g.title} <span className="text-xs font-normal text-muted-foreground">— {g.how}</span></p>
            <div className="grid grid-cols-1 gap-2 lg:grid-cols-2 print:grid-cols-2">
              {xs.map((x) => (
                <div key={`${x.kind}|${x.name}`} className="min-w-0 space-y-1 rounded-lg border p-2">
                  <p className="flex flex-wrap items-center gap-1 text-sm font-semibold">
                    <span className="rounded-full bg-primary/15 px-1.5 text-xs font-black tabular-nums">{x.rank ?? "—"}</span>
                    {x.name}{x.branch ? <span className="text-xs font-normal text-muted-foreground">· {x.branch}</span> : null}
                    {x.won.length > 0 && <span className="rounded-full bg-emerald-500/15 px-1.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">خذا: {x.won.join("، ")}</span>}
                  </p>
                  {x.rank != null && <p className="text-xs font-semibold">{x.score}</p>}
                  {x.note && <p className="text-xs text-amber-700 dark:text-amber-400">{x.note}</p>}
                  {x.medals.length > 0 && <p className="flex flex-wrap gap-1">{x.medals.map((m) => <span key={m} className="rounded-md bg-gold-soft px-1.5 py-0.5 text-[11px]">{m}</span>)}</p>}
                  <p className="text-[11px] leading-relaxed text-muted-foreground">{x.line}</p>
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </Card>
  );
}

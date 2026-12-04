// «للاجتماع»: صفحة تتعرض قدام الموظفين — بلا فلوس وبلا أوزان لكل موظف، والأرقام أعداد واضحة (مش نسب):
// كم فاتورة، كم فيها الزبون مسجّل، كم لزبون عنده بطاقة المستويات ولا بطاقة الخمس شريات، كم زبون رجع،
// ونوع اللي يبيعه (قطع قديمة/جديدة، خفيفة/متوسطة/تقيلة). كل جدول يترتّب بأي عمود.
// العدل: النقاط من النسب (مش من الوزن ولا الفلوس)، فالفاتورة الكبيرة ما تزيدش ولا تنقّص حد. والمشرفين في
// جدول لحالهم — ياخذوا البيعات الكبيرة، فما يتقارنوش بالموظفين. الحسابات المشتركة («بيعة مشتركة») في الفرع بس.
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import MonthPicker from "@/components/MonthPicker";
import SortTable, { type Col } from "@/components/SortTable";
import { daysToRange, periodDays, periodLabel, prevMonth, sb, tripoliToday, type Period } from "@/lib/amarsoft";
import { loadWeights, useStaffNumbers } from "@/pages/StaffEval";
import { Input } from "@/components/ui/input";
import { useWaReplies } from "@/components/team/WhatsAppReplies";
import {
  AWARD_KEYS, AWARD_SHARES, MIN_REC, awardMoney, computeAwards, thanksList, type AwardBranch, type AwardKey, type AwardPerson,
} from "@/lib/awards";

/** أقل عدد فواتير باش يدخل الترتيب. */
const MIN_INV = 5;
const OLD_CHOICES: [number, string][] = [[180, "6 شهور"], [365, "سنة"], [540, "سنة ونص"]];

type Row = {
  branch_code: string; sman: string; salesman_name: string; invoices: number; with_name: number; with_phone: number; with_both: number;
  level_card: number; stamp_card: number; customers: number; returners: number; pieces: number; old_pieces: number; new_pieces: number;
  aged_pieces: number; light: number; mid: number; heavy: number;
};
type Stamps = { branch_code: string; holders: number; in_progress: number; rewards_unused: number; rewards_received: number };
type Tier = { gold: number; silver: number; bronze: number; goldCard: number; silverCard: number; bronzeCard: number };
type Person = Row & { id: string; entry: number | null; score: number | null; cards: number };

const N = (v: unknown) => Number(v ?? 0);
const ratio = (a: number, b: number) => (b > 0 ? a / b : null);
/** النقاط من 100: متوسط 4 حاجات تبيّن شغل الموظف نفسه — مش وزن ولا فلوس. «زباين رجعوله» تدخل لو عنده 5 زباين
 *  على الأقل (زبون رجع من 2 = 50% — رقم يكبّر بلا سبب). */
function scoreOf(r: Row, entry: number | null) {
  const parts = [ratio(r.with_both, r.invoices), ratio(r.level_card + r.stamp_card, r.invoices), r.customers >= MIN_INV ? ratio(r.returners, r.customers) : null,
    entry == null ? null : entry / 100].filter((x): x is number => x != null);
  return r.invoices >= MIN_INV && parts.length ? Math.round((parts.reduce((a, b) => a + b, 0) / parts.length) * 100) : null;
}
/** «15 من 27» — العدد كبير، والمجموع صغير تحته. */
const of = (a: number, b: number, good?: boolean) => (
  <span className={b && a === 0 ? "font-bold text-red-600" : good && b && a / b >= 0.7 ? "font-bold text-emerald-600" : "font-bold"}>
    {a}<span className="block text-[10px] font-normal text-muted-foreground">من {b}</span>
  </span>
);
const scoreCls = (s: number | null) => (s == null ? "text-muted-foreground" : s >= 60 ? "text-emerald-600" : s < 35 ? "text-red-600" : "text-amber-600");

export default function MeetingBoard() {
  const [period, setPeriod] = useState<Period>(() => { const t = tripoliToday(); return Number(t.slice(8, 10)) <= 10 ? `m:${prevMonth(t.slice(0, 7))}` : "month"; });
  const [oldDays, setOldDays] = useState(365);
  const { from, to } = periodDays(period);
  const weights = useMemo(loadWeights, []);
  // الوزن والفواتير لكل فرع، والتسجيل في وقته، والمشرفين (من ربط البائع بالموظف) — من نفس حسبة «أرقام البائعين».
  const staff = useStaffNumbers(period, "staff", "all", weights);
  const br = useStaffNumbers(period, "branches", "all", weights);

  const q = useQuery({
    queryKey: ["meeting-staff", from, to, oldDays],
    queryFn: async () => {
      const r = daysToRange(from, to);
      const [rows, stamps, levels, shared, trend, fridays] = await Promise.all([
        sb.rpc("meeting_staff", { p_start: r.start, p_end: r.end, p_old_days: oldDays }),
        sb.rpc("meeting_stamps"),
        sb.rpc("loyalty_levels"),
        sb.from("amarsoft_salesmen").select("branch_code, sman").eq("shared", true),
        sb.rpc("meeting_branch_trend", { p_start: r.start, p_end: r.end }),
        sb.rpc("meeting_fridays", { p_start: r.start, p_end: r.end }),
      ]);
      if (rows.error) throw rows.error;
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
        fridays: ((fridays.data ?? []) as { day: string; branch_code: string; sman: string; shared: boolean }[]),
        trend: new Map(((trend.data ?? []) as { branch_code: string; grams: number; prev_grams: number }[]).map((t) => [t.branch_code, { grams: N(t.grams), prev: N(t.prev_grams) }])),
        shared: new Set(((shared.data ?? []) as { branch_code: string; sman: string }[]).map((s) => `${s.branch_code}|${s.sman}`)),
      };
    },
  });

  const managers = useMemo(() => {
    const s = new Set<string>();
    for (const b of staff.team.blocks) for (const l of b.lines) if (l.role === "manager" && l.seller) s.add(l.seller);
    return s;
  }, [staff.team.blocks]);
  const nameOf = useMemo(() => new Map(staff.who.map((w) => [w.id, w.name])), [staff.who]);
  const entryOf = useMemo(() => new Map(staff.who.map((w) => [w.id, w.m.entryPct])), [staff.who]);
  const branchName = (c: string) => br.who.find((b) => b.id === c)?.name ?? c;

  const people0: Person[] = (q.data?.rows ?? []).map((r) => {
    const id = `${r.branch_code}|${r.sman}`;
    const entry = entryOf.get(id) ?? null;
    return { ...r, id, salesman_name: nameOf.get(id) ?? r.salesman_name, entry, cards: r.level_card + r.stamp_card, score: scoreOf(r, entry) };
  });
  // نفس الاسم في فرعين («امحمد»): نزيدوا الفرع باش الجوايز والفلوس ما يتلخبطوش.
  const people: Person[] = people0.map((p) => (people0.some((o) => o.id !== p.id && o.salesman_name === p.salesman_name)
    ? { ...p, salesman_name: `${p.salesman_name} (${branchName(p.branch_code).replace(/^\d+\s*-\s*/, "")})` } : p));
  const isShared = (p: Person) => q.data?.shared.has(p.id) ?? false;
  const emps = people.filter((p) => !isShared(p) && !managers.has(p.id));
  const mgrs = people.filter((p) => !isShared(p) && managers.has(p.id));
  const codes = [...new Set(people.map((p) => p.branch_code))].sort();
  const branches = codes.map((code) => {
    const ps = people.filter((p) => p.branch_code === code);
    const sum = (k: keyof Row) => ps.reduce((a, p) => a + N(p[k]), 0);
    const b = br.who.find((x) => x.id === code);
    return {
      code, name: branchName(code), grams: b?.m.grams ?? 0, invoices: sum("invoices"), active: ps.filter((p) => !isShared(p) && p.invoices >= MIN_INV).length,
      with_both: sum("with_both"), level_card: sum("level_card"), stamp_card: sum("stamp_card"), customers: sum("customers"), returners: sum("returners"),
      pieces: sum("pieces"), old_pieces: sum("old_pieces"), new_pieces: sum("new_pieces"), light: sum("light"), mid: sum("mid"), heavy: sum("heavy"),
      tier: q.data?.tiers.get(code), stamps: q.data?.stamps.get(code),
    };
  });
  type B = (typeof branches)[number];
  // جوايز الشهر: نفس الأرقام + التطوّر + الرد في الواتساب + التقييم.
  const wa = useWaReplies(from, to).result;
  const evalOf = useMemo(() => {
    const m = new Map<string, number | null>();
    for (const b of staff.team.blocks) for (const l of b.lines) if (l.seller && l.person) m.set(l.seller, l.person.final);
    return m;
  }, [staff.team.blocks]);
  const awardBranches: AwardBranch[] = branches.map((b) => ({
    code: b.code, name: b.name.replace(/^\d+\s*-\s*/, ""), grams: q.data?.trend.get(b.code)?.grams ?? 0, prevGrams: q.data?.trend.get(b.code)?.prev ?? 0,
    invoices: people.filter((p) => p.branch_code === b.code && !isShared(p)).reduce((a, p) => a + p.invoices, 0),
    rec: people.filter((p) => p.branch_code === b.code && !isShared(p)).reduce((a, p) => a + p.with_both, 0),
    onTime: br.who.find((x) => x.id === b.code)?.m.entryPct ?? null,
    waPct: wa?.branches.find((x) => x.code === b.code)?.pct ?? null,
    team: people.filter((p) => p.branch_code === b.code && !isShared(p)).map((p) => p.salesman_name),
  }));
  const awardPeople: AwardPerson[] = people.filter((p) => !isShared(p)).map((p) => ({
    id: p.id, name: p.salesman_name, code: p.branch_code, manager: managers.has(p.id), invoices: p.invoices,
    grams: staff.who.find((w) => w.id === p.id)?.m.grams ?? 0, rec: p.with_both, cards: p.cards, customers: p.customers, returners: p.returners,
    onTime: p.entry, evalFinal: evalOf.get(p.id) ?? null,
  }));
  // يوم الجمعة: كل جمعة فتح فيها فرع، ومرشّحين فريقه (اللي باع فيها معلّم من الأول).
  const fridayDays: FridayDay[] = useMemo(() => {
    const fr = q.data?.fridays ?? [];
    const keys = [...new Set(fr.map((f) => `${f.day}|${f.branch_code}`))].sort();
    return keys.map((k) => {
      const [day, code] = k.split("|");
      const sold = new Set(fr.filter((f) => f.day === day && f.branch_code === code && !f.shared).map((f) => `${f.branch_code}|${f.sman}`));
      return {
        day, code, branch: branchName(code).replace(/^\d+\s*-\s*/, ""),
        candidates: people.filter((p) => p.branch_code === code && !isShared(p)).map((p) => ({ id: p.id, name: p.salesman_name, sold: sold.has(p.id) })),
      };
    });
  }, [q.data, people.map((p) => p.id + p.salesman_name).join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const loading = q.isLoading || staff.q.isLoading || br.q.isLoading;
  const oldLabel = OLD_CHOICES.find(([d]) => d === oldDays)?.[1] ?? `${oldDays} يوم`;

  const personCols = (ranked: boolean): Col<Person>[] => [
    { key: "name", label: ranked ? "الموظف" : "المشرف", name: true, sort: (p) => p.salesman_name,
      render: (p) => <><span className="font-semibold">{p.salesman_name}</span><span className="block text-[10px] text-muted-foreground">{branchName(p.branch_code)}{p.invoices < MIN_INV ? " · فواتير قليلة" : ""}</span></> },
    { key: "score", label: "النقاط", sort: (p) => p.score, render: (p) => <span className={`text-base font-black ${scoreCls(p.score)}`}>{p.score ?? "—"}</span> },
    { wide: true, key: "inv", label: "فواتير", sort: (p) => p.invoices, render: (p) => <span className="font-bold">{p.invoices}</span> },
    { key: "rec", label: "سجّل الزبون", sort: (p) => ratio(p.with_both, p.invoices), render: (p) => of(p.with_both, p.invoices, true) },
    { key: "lvl", label: "بطاقة المستويات", sort: (p) => p.level_card, render: (p) => of(p.level_card, p.invoices) },
    { key: "stamp", label: "بطاقة الخمس شريات", sort: (p) => p.stamp_card, render: (p) => of(p.stamp_card, p.invoices) },
    { key: "ret", label: "زباين رجعوله", sort: (p) => p.returners, render: (p) => of(p.returners, p.customers) },
    { wide: true, key: "entry", label: "سجّلها في وقتها", sort: (p) => p.entry, render: (p) => (p.entry == null ? "—" : `${Math.round(p.entry)}%`) },
    { wide: true, key: "old", label: `قطع قديمة (+${oldLabel})`, sort: (p) => p.old_pieces, render: (p) => of(p.old_pieces, p.pieces) },
    { wide: true, key: "size", label: "خفيف · متوسط · تقيل", sort: (p) => p.light, render: (p) => <span className="text-[10px] sm:text-xs">{p.light} · {p.mid} · {p.heavy}</span> },
  ];
  const branchCols: Col<B>[] = [
    { key: "name", label: "الفرع", name: true, sort: (b) => b.code, render: (b) => <span className="font-semibold">{b.name}</span> },
    { key: "grams", label: "الوزن (جم)", sort: (b) => b.grams, render: (b) => <span className="font-bold">{Math.round(b.grams).toLocaleString("en-US")}</span> },
    { key: "inv", label: "فواتير", sort: (b) => b.invoices, render: (b) => <span className="font-bold">{b.invoices}</span> },
    { wide: true, key: "active", label: "بائعين ناشطين", sort: (b) => b.active, render: (b) => b.active },
    { key: "rec", label: "سجّلوا الزبون", sort: (b) => ratio(b.with_both, b.invoices), render: (b) => of(b.with_both, b.invoices, true) },
    { key: "cards", label: "بطاقة المستويات · الخمس شريات", sort: (b) => b.level_card + b.stamp_card, render: (b) => <span className="font-bold">{b.level_card} · {b.stamp_card}<span className="block text-[10px] font-normal text-muted-foreground">من {b.invoices}</span></span> },
    { key: "ret", label: "زباين رجعوا", sort: (b) => b.returners, render: (b) => of(b.returners, b.customers) },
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
    <div className="mx-auto max-w-6xl space-y-3">
      <Card className="min-w-0 space-y-2 p-3">
        <h2 className="text-lg font-bold">للاجتماع — {periodLabel(period)}</h2>
        <p className="text-xs leading-relaxed text-muted-foreground">
          كل الأرقام أعداد: «15 من 27» يعني 15 فاتورة من 27. في التليفون تبان الأعمدة المهمة بس — كل التفاصيل على اللابتوب ولا التليفون بالعرض. <b>ما فيهاش فلوس ولا وزن لكل موظف</b>. الترتيب بالأحسن، واضغط على أي عمود ترتّب بيه.
          <b> النقاط</b> من 100: متوسط 4 حاجات — سجّل الزبون (الاسم والرقم)، استعمل بطاقة (المستويات ولا الخمس شريات)، عنده زباين رجعوله، وسجّل الفاتورة في وقتها.
          <b> الفاتورة الكبيرة ما تزيدش ولا تنقّص النقاط</b>، والمشرفين لحالهم (ياخذوا البيعات الكبيرة)، و«البيعة المشتركة» تنحسب للفرع بس.
        </p>
        <MonthPicker value={period} onChange={setPeriod} />
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-muted-foreground">القطعة «قديمة» لو قعدت في المحل أكثر من:</span>
          {OLD_CHOICES.map(([d, l]) => (
            <button key={d} type="button" onClick={() => setOldDays(d)} className={`rounded-full border px-2.5 py-1 font-semibold ${oldDays === d ? "border-primary bg-primary text-primary-foreground" : "bg-card"}`}>{l}</button>
          ))}
        </div>
        <p className="text-[11px] leading-relaxed text-muted-foreground">
          عن القطع القديمة: أغلب البضاعة دخلت في صيف 2025 (يونيو لأكتوبر)، وبعدها دفعات صغيرة (مارس، يوليو، سبتمبر 2026) — فنص المخزون عمره أكثر من سنة.
          بـ«6 شهور» تقريباً كل القطع تطلع قديمة وما تفرقش بين حد؛ «سنة» تفرّق بين اللي يبيع من البضاعة القديمة واللي يبيع الجديد بس.
          اسم البائع في الفواتير بدا من نوفمبر 2026 — الشهور قبله فاضية لين تتعاود المزامنة الكاملة من أمارسوفت.
        </p>
      </Card>

      {loading ? <div className="flex justify-center py-10"><Loader2 className="size-6 animate-spin text-primary" /></div>
        : !people.length ? <Card className="p-4 text-sm">ما فيش بائعين في فواتير الفترة هذي — اسم البائع بدا يتسجّل من نوفمبر 2026. اختار نوفمبر ولا بعده.</Card>
        : (<>
          <AwardsCard key={from} branches={awardBranches} people={awardPeople} label={periodLabel(period)} open={to >= tripoliToday()} noWa={!wa} fridays={fridayDays} monthKey={from.slice(0, 7)} />
          <Card className="min-w-0 space-y-2 p-3">
            <h3 className="font-bold">الفروع</h3>
            <SortTable rows={branches} rowKey={(b) => b.code} initial="grams" cols={branchCols} />
          </Card>
          <Card className="min-w-0 space-y-2 p-3">
            <h3 className="font-bold">زباين كل فرع</h3>
            <p className="text-xs text-muted-foreground">
              كم زبون يستاهل كل مستوى من مشترياته، وكم منهم عنده البطاقة فعلاً — والباقي فرصة. وبطاقة الخمس شريات لمخرّم: لكل الزباين، حتى اللي ما يوصلوش أرقام المستويات.
            </p>
            <SortTable rows={branches} rowKey={(b) => b.code} initial="gold" cols={custCols} />
          </Card>
          <Card className="min-w-0 space-y-2 p-3">
            <h3 className="font-bold">الموظفين — الأحسن فوق</h3>
            <p className="text-xs text-muted-foreground">اللي عنده أقل من {MIN_INV} فواتير ما عندهش نقاط (يبان تحت). «خفيف · متوسط · تقيل»: كم فاتورة تحت 5 جم، ومن 5 لـ 20، وفوق 20 — للمعلومة بس.</p>
            <SortTable rows={emps} rowKey={(p) => p.id} initial="score" numbered cols={personCols(true)} />
          </Card>
          {mgrs.length > 0 && (
            <Card className="min-w-0 space-y-2 p-3">
              <h3 className="font-bold">المشرفين — لحالهم</h3>
              <p className="text-xs text-muted-foreground">المشرفين ياخذوا البيعات الكبيرة، فما يتقارنوش بالموظفين.</p>
              <SortTable rows={mgrs} rowKey={(p) => p.id} initial="score" cols={personCols(false)} />
            </Card>
          )}
        </>)}
    </div>
  );
}

// ===== جوايز الشهر =====
type FridayDay = { day: string; code: string; branch: string; candidates: { id: string; name: string; sold: boolean }[] };
const load = <T,>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v == null ? d : (JSON.parse(v) as T); } catch { return d; } };
const save = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } };
/** مكافأة الجمعة خاصة وبرّا ميزانية الجوايز: فتحوا يوم الجمعة مرة وحدة (27 نوفمبر 2026) — تطلع وحدها في الشهر هذا بس،
 *  وفي غيره بالزر. مبلغ واحد لكل اللي خدموا (كلهم ضحّوا بنفس اليوم). */
const FRIDAY_ONCE_MONTH = "2026-11";
const AWARD_LABEL: Record<AwardKey, string> = {
  branch: "أحسن فرع", improved: "أكثر فرع تطوّر", manager: "أحسن مشرف", employee: "أحسن موظف", invoices: "أحسن فواتير", sales: "أحسن موظف مبيعات",
};
const fmt = (v: number) => Math.round(v).toLocaleString("en-US");
const dayTxt = (d: string) => `${Number(d.slice(8, 10))}/${Number(d.slice(5, 7))}`;

/** جوايز الشهر: الفايزين وليش، ويستحقوا الشكر (قربوا)، جايزة الجمعة (مرة وحدة)، والفلوس وكشف الصرف. */
function AwardsCard({ branches, people, label, open, noWa, fridays, monthKey }: {
  branches: AwardBranch[]; people: AwardPerson[]; label: string; open: boolean; noWa: boolean; fridays: FridayDay[]; monthKey: string;
}) {
  const [budget, setBudgetS] = useState(() => load("meeting.awards.budget.v2", 10000));
  const [shares, setSharesS] = useState<Record<AwardKey, number>>(() => ({ ...AWARD_SHARES, ...load("meeting.awards.shares.v2", {}) }));
  const friKey = `meeting.fri.${monthKey}`;
  const [friOn, setFriOnS] = useState<boolean>(() => load(`${friKey}.on`, monthKey === FRIDAY_ONCE_MONTH));
  const [friSel, setFriSelS] = useState<Record<string, boolean>>(() => load(`${friKey}.sel`, {}));
  const setBudget = (v: number) => { setBudgetS(v); save("meeting.awards.budget.v2", v); };
  const setShare = (k: AwardKey, v: number) => { const n = { ...shares, [k]: v }; setSharesS(n); save("meeting.awards.shares.v2", n); };
  const setFriOn = (v: boolean) => { setFriOnS(v); save(`${friKey}.on`, v); };
  const [friAmount, setFriAmountS] = useState<number>(() => load(`${friKey}.amount`, 0));
  const setFriAmount = (v: number) => { setFriAmountS(v); save(`${friKey}.amount`, v); };
  const isOn = (d: FridayDay, c: { id: string; sold: boolean }) => friSel[`${d.day}|${c.id}`] ?? c.sold;
  const toggleFri = (d: FridayDay, c: { id: string; sold: boolean }) => { const n = { ...friSel, [`${d.day}|${c.id}`]: !isOn(d, c) }; setFriSelS(n); save(`${friKey}.sel`, n); };

  const hasFriday = fridays.length > 0;
  // مكافأة الجمعة: كم جمعة خدم كل واحد (المرة هذي وحدة) × المبلغ — برّا الميزانية.
  const friDays = new Map<string, number>();
  if (friOn) for (const d of fridays) for (const c of d.candidates) if (isOn(d, c)) friDays.set(c.name, (friDays.get(c.name) ?? 0) + 1);
  const friTotal = [...friDays.values()].reduce((a, n) => a + n * friAmount, 0);
  const awards = computeAwards(branches, people);
  const money = awardMoney(awards, budget, shares);
  const thanks = thanksList(awards);
  // كشف الصرف: كل واحد كم ياخذ من الجوايز، ومن الجمعة لحالها، والمجموع.
  const payout = new Map<string, { awards: number; friday: number; from: string[] }>();
  const row = (name: string) => payout.get(name) ?? { awards: 0, friday: 0, from: [] };
  for (const a of money) for (const p of a.pay) {
    if (!p.amount) continue;
    const e = row(p.name);
    e.awards += p.amount; e.from.push(`${a.title} ${fmt(p.amount)}`);
    payout.set(p.name, e);
  }
  if (friAmount > 0) for (const [name, n] of friDays) { const e = row(name); e.friday += n * friAmount; payout.set(name, e); }
  const payRows = [...payout.entries()].sort((a, b) => (b[1].awards + b[1].friday) - (a[1].awards + a[1].friday));
  const paidAwards = payRows.reduce((a, [, e]) => a + e.awards, 0);
  const activeKeys = money.filter((a) => a.amount > 0).map((a) => a.key);
  const shareSum = activeKeys.reduce((a, k) => a + (shares[k] ?? 0), 0) || 1;

  return (
    <Card className="min-w-0 space-y-3 border-primary/40 bg-gold-soft p-3">
      <h3 className="text-lg font-bold">🏅 جوايز {label}</h3>
      {open && <p className="rounded-lg bg-amber-500/15 p-2 text-xs font-semibold text-amber-800 dark:text-amber-300">الشهر هذا لسه ما كملش — الجوايز تتبدّل لين آخر يوم. أعلنها بعد ما يكمل.</p>}
      {noWa && <p className="rounded-lg bg-amber-500/15 p-2 text-xs font-semibold text-amber-800 dark:text-amber-300">ما فيش ملف واتساب للشهر هذا — «أحسن فرع» انحسب بلا سرعة الرد. ارفعه من «المحلات ← سرعة الرد».</p>}
      <p className="rounded-lg bg-card/60 p-2 text-xs">قبل ما تعلن: تأكد إن كل الموظفين والمشرفين اتقيّموا الشهر هذا (لوحة التقييم ← «مين اتقيّم ومين لا») — التقييم داخل في «أحسن موظف» و«أحسن مشرف».</p>
      <p className="text-xs leading-relaxed text-muted-foreground">
        قواعد ثابتة: الفرع ينقارن بنفسه (الشهر قدام متوسط الثلاث شهور اللي قبله، بلا بيعات الجملة)؛ «أكثر فرع تطوّر» لازم يسجّل الزبون في {MIN_REC * 100}% من فواتيره؛
        المشرفين ينقارنوا ببعض بس؛ مبيعات الموظف بعدد الفواتير مش بالوزن؛ وكل موظف جايزة وحدة بس.
      </p>

      <div className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-3">
        {money.map((a) => (
          <div key={a.key} className="min-w-0 space-y-1 rounded-xl border bg-card p-3">
            <p className="text-xs font-semibold text-muted-foreground">{a.icon} {a.title}</p>
            <p className="text-lg font-black leading-tight">{a.winner ?? "—"}{a.branch && a.branch !== a.winner ? <span className="text-xs font-normal text-muted-foreground"> · {a.branch}</span> : null}</p>
            <p className="text-xs leading-relaxed">{a.why}</p>
            {a.runnerUp && <p className="text-[11px] text-muted-foreground">الثاني: {a.runnerUp}</p>}
            {a.amount > 0 && (
              <p className="border-t pt-1 text-sm font-bold text-emerald-700 dark:text-emerald-400">
                {fmt(a.amount)} د.ل{a.pay.length > 1 ? ` — ${a.pay.length} أشخاص: ${a.pay.map((p) => `${p.name} ${fmt(p.amount)}`).join("، ")}` : ""}
              </p>
            )}
          </div>
        ))}
      </div>

      {hasFriday && (
        <div className="space-y-2 rounded-xl border bg-card p-3">
          <label className="flex items-center gap-2 text-sm font-bold">
            <input type="checkbox" className="size-5" checked={friOn} onChange={(e) => setFriOn(e.target.checked)} />
            🕌 مكافأة فتح يوم الجمعة — خاصة، برّا ميزانية الجوايز
          </label>
          <p className="text-xs text-muted-foreground">
            فتحوا يوم جمعة (يوم عطلتهم) — <b>مبلغ واحد لكل اللي خدموا</b>، بلا فرق في البيع ولا الفرع، لأن الكل ضحّى بنفس اليوم.
            المعلّمين هم اللي باعوا فيها — <b>علّم اللي جا وما باعش</b>، ولا شيل اللي ما جاش.
          </p>
          {friOn && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="font-semibold">لكل واحد</span>
              <Input type="number" inputMode="numeric" min={0} value={friAmount || ""} placeholder="مثلاً 200" className="h-9 w-28"
                onChange={(e) => setFriAmount(Math.max(0, Number(e.target.value) || 0))} />
              <span>د.ل</span>
              <span className="font-bold text-emerald-700 dark:text-emerald-400">
                {friDays.size} موظف{friAmount ? ` × ${fmt(friAmount)} = ${fmt(friTotal)} د.ل` : ""}
              </span>
            </div>
          )}
          {friOn && fridays.map((d) => (
            <div key={`${d.day}|${d.code}`} className="flex flex-wrap items-center gap-1.5 text-sm">
              <span className="w-28 shrink-0 font-semibold">الجمعة {dayTxt(d.day)} · {d.branch}</span>
              {d.candidates.map((c) => (
                <label key={c.id} className={`flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs ${isOn(d, c) ? "border-primary bg-primary/10 font-semibold" : "text-muted-foreground"}`}>
                  <input type="checkbox" className="size-3.5" checked={isOn(d, c)} onChange={() => toggleFri(d, c)} />{c.name}
                </label>
              ))}
            </div>
          ))}
        </div>
      )}

      {thanks.length > 0 && (
        <div className="space-y-1.5 rounded-xl border bg-card p-3">
          <h4 className="font-bold">🙏 يستحقوا الشكر — قربوا من الجايزة</h4>
          <p className="text-xs text-muted-foreground">رقمهم {Math.round(0.7 * 100)}% من رقم الفايز على الأقل — قولهم قدام الكل إنهم قريبين، وشن ناقصهم للشهر الجاي.</p>
          {thanks.map((t) => (
            <div key={t.name} className="border-t pt-1.5 text-sm">
              <p className="font-semibold">{t.name}{t.branch && t.branch !== t.name ? <span className="text-xs font-normal text-muted-foreground"> · {t.branch}</span> : null}</p>
              {t.notes.map((n) => <p key={n} className="text-xs text-muted-foreground">{n}</p>)}
            </div>
          ))}
        </div>
      )}

      <div className="space-y-2 rounded-xl border bg-card p-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-bold">ميزانية المكافآت</span>
          <Input type="number" inputMode="numeric" min={0} value={budget || ""} className="h-9 w-32"
            onChange={(e) => setBudget(Math.max(0, Number(e.target.value) || 0))} />
          <span className="text-sm">د.ل</span>
        </div>
        <p className="text-[11px] text-muted-foreground">تتقسم على الجوايز اللي فيها فايز بالنسب هذي (لو جايزة ما فيهاش فايز، نصيبها يتوزّع على الباقيين). جايزة الفرع بالتساوي على فريقه كامل.</p>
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

      {payRows.length > 0 && (
        <div className="space-y-1.5 rounded-xl border bg-card p-3">
          <h4 className="font-bold">💵 كشف الصرف</h4>
          <table className="w-full table-fixed text-sm">
            <thead>
              <tr className="text-[11px] text-muted-foreground">
                <th className="w-[26%] py-1 text-right font-semibold">الاسم</th><th className="text-right font-semibold">من أنهي جايزة</th>
                {friTotal > 0 && <th className="w-[15%] font-semibold">الجمعة</th>}<th className="w-[18%] font-semibold">المجموع</th>
              </tr>
            </thead>
            <tbody>
              {payRows.map(([name, e]) => (
                <tr key={name} className="border-t">
                  <td className="py-1.5 font-semibold">{name}</td>
                  <td className="text-xs text-muted-foreground">{e.from.join(" · ") || "—"}</td>
                  {friTotal > 0 && <td className="text-center tabular-nums">{e.friday ? fmt(e.friday) : "—"}</td>}
                  <td className="text-center font-bold tabular-nums text-emerald-700 dark:text-emerald-400">{fmt(e.awards + e.friday)}</td>
                </tr>
              ))}
              <tr className="border-t-2 font-bold">
                <td className="py-1.5">المجموع</td><td className="text-xs">الجوايز {fmt(paidAwards)}</td>
                {friTotal > 0 && <td className="text-center tabular-nums">{fmt(friTotal)}</td>}
                <td className="text-center tabular-nums">{fmt(paidAwards + friTotal)} د.ل</td>
              </tr>
            </tbody>
          </table>
          {Math.abs(paidAwards - budget) > 0 && Math.abs(paidAwards - budget) < 20 && <p className="text-[11px] text-muted-foreground">فرق {fmt(Math.abs(paidAwards - budget))} د.ل في الجوايز من التقريب.</p>}
        </div>
      )}
    </Card>
  );
}

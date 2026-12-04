// «للاجتماع»: صفحة تتعرض قدام الموظفين — بلا فلوس وبلا أوزان لكل موظف. لكل فرع: وزنه وفواتيره وبائعينه
// الناشطين وزباينه (ذهبي/فضي/برونزي). لكل موظف: نسب بس — يسجّل الزبون، يستعمل الولاء، عنده زباين راجعين،
// يسجّل الفاتورة في وقتها، ونوع اللي يبيعه (قطع قديمة، خفيفة ولا تقيلة) للمعلومة.
// العدل: النقاط من النسب (مش من الوزن ولا الفلوس)، فالفاتورة الكبيرة ما تزيدش ولا تنقّص حد. والمشرفين في
// جدول لحالهم — ياخذوا البيعات الكبيرة، فما يتقارنوش بالموظفين.
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import MonthPicker from "@/components/MonthPicker";
import { periodDays, periodLabel, prevMonth, sb, tripoliToday, type Period } from "@/lib/amarsoft";
import { loadWeights, useStaffNumbers, type M, type Who } from "@/pages/StaffEval";

/** أقل عدد فواتير باش يدخل الترتيب (أقل من هكي النسب ما تعنيش حاجة). */
const MIN_INV = 5;
const r0 = (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? null : Math.round(v));
const pctTxt = (v: number | null | undefined) => (r0(v) == null ? "—" : `${r0(v)}%`);
const returningPct = (m: M) => (m.newCust + m.repeatCust ? (m.repeatCust / (m.newCust + m.repeatCust)) * 100 : null);
const oldPct = (m: M) => (m.pieces ? (m.oldPieces / m.pieces) * 100 : null);
const midPct = (m: M) => (m.invoices ? (m.mid / m.invoices) * 100 : null);

/** النقاط من 100: متوسط النسب اللي تبيّن شغل الموظف نفسه (بلا وزن ولا فلوس). */
function fairScore(m: M) {
  const parts = [m.custPct, m.cardPct, returningPct(m), m.entryPct].filter((x): x is number => x != null && Number.isFinite(x));
  return parts.length ? Math.round(parts.reduce((a, b) => a + b, 0) / parts.length) : null;
}
const cls = (v: number | null, good: number, bad: number) => (v == null ? "text-muted-foreground" : v >= good ? "text-emerald-600 font-bold" : v < bad ? "text-red-600 font-bold" : "text-amber-600");

type Tier = { code: string | null; gold: number; silver: number; bronze: number; goldCard: number; silverCard: number; bronzeCard: number };
function useTiers() {
  return useQuery({
    queryKey: ["meeting-tiers"],
    queryFn: async () => {
      const { data } = await sb.rpc("loyalty_levels");
      const m = new Map<string, Tier>();
      for (const r of (data ?? []) as { branch_code: string | null; deserved: string; has_card: boolean }[]) {
        if (!r.branch_code) continue;
        const t = m.get(r.branch_code) ?? { code: r.branch_code, gold: 0, silver: 0, bronze: 0, goldCard: 0, silverCard: 0, bronzeCard: 0 };
        if (r.deserved === "gold" || r.deserved === "silver" || r.deserved === "bronze") {
          t[r.deserved]++;
          if (r.has_card) t[`${r.deserved}Card` as "goldCard"]++;
        }
        m.set(r.branch_code, t);
      }
      return m;
    },
  });
}

export default function MeetingBoard() {
  // الشهر اللي فات في أول الشهر (البائعين في الفواتير من نوفمبر 2026).
  const [period, setPeriod] = useState<Period>(() => { const t = tripoliToday(); return Number(t.slice(8, 10)) <= 10 ? `m:${prevMonth(t.slice(0, 7))}` : "month"; });
  const weights = useMemo(loadWeights, []);
  const staff = useStaffNumbers(period, "staff", "all", weights);
  const br = useStaffNumbers(period, "branches", "all", weights);
  const tiers = useTiers();
  const { from, to } = periodDays(period);

  // المشرفين: من ربط البائع بالموظف في التطبيق.
  const managers = useMemo(() => {
    const s = new Set<string>();
    for (const b of staff.team.blocks) for (const l of b.lines) if (l.role === "manager" && l.seller) s.add(l.seller);
    return s;
  }, [staff.team.blocks]);
  const codeOf = (w: Who) => w.id.split("|")[0];
  const people = staff.who.filter((w) => w.m.invoices > 0);
  const emps = people.filter((w) => !managers.has(w.id)).map((w) => ({ w, s: w.m.invoices >= MIN_INV ? fairScore(w.m) : null }))
    .sort((a, b) => (b.s ?? -1) - (a.s ?? -1) || b.w.m.invoices - a.w.m.invoices);
  const mgrs = people.filter((w) => managers.has(w.id)).map((w) => ({ w, s: fairScore(w.m) }));
  const branches = [...br.who].sort((a, b) => a.id.localeCompare(b.id));
  const loading = staff.q.isLoading || br.q.isLoading;
  const noSellers = !loading && branches.length > 0 && !people.length;

  return (
    <div className="mx-auto max-w-6xl space-y-3">
      <Card className="min-w-0 space-y-2 p-3">
        <h2 className="text-lg font-bold">للاجتماع — {periodLabel(period)}</h2>
        <p className="text-xs leading-relaxed text-muted-foreground">
          صفحة تتعرض قدام الكل: <b>ما فيهاش فلوس ولا وزن لكل موظف</b> — نسب بس. النقاط من 4 حاجات تبيّن شغل الموظف نفسه:
          يسجّل الزبون (الاسم والرقم)، يستعمل بطاقة الولاء، عنده زباين يرجعوله، ويسجّل الفاتورة في وقتها.
          <b> الفاتورة الكبيرة ما تزيدش ولا تنقّص النقاط</b>، والمشرفين في جدول لحالهم (هم ياخذوا البيعات الكبيرة).
        </p>
        <MonthPicker value={period} onChange={setPeriod} />
        <p className="text-[11px] text-muted-foreground">{from} → {to}. اسم البائع في الفواتير بدا من نوفمبر 2026 — الشهور قبله ما فيهاش موظفين لين تتعاود المزامنة الكاملة.</p>
      </Card>

      {loading ? <div className="flex justify-center py-10"><Loader2 className="size-6 animate-spin text-primary" /></div> : (<>
        {/* الفروع */}
        <Card className="min-w-0 space-y-2 p-3">
          <h3 className="font-bold">الفروع</h3>
          <table className="w-full table-fixed text-[11px] sm:text-sm">
            <thead>
              <tr className="text-[10px] text-muted-foreground sm:text-xs [&>th]:px-0.5 [&>th]:py-1 [&>th]:align-bottom [&>th]:font-semibold [&>th]:leading-tight">
                <th className="w-[22%] text-right">الفرع</th><th>الوزن (جم)</th><th>فواتير</th><th>بائعين ناشطين</th>
                <th>يسجّل الزبون</th><th>الولاء</th><th>زباين راجعين</th><th>قطع قديمة</th>
              </tr>
            </thead>
            <tbody>
              {branches.map((b) => {
                const active = people.filter((w) => codeOf(w) === b.id && w.m.invoices >= MIN_INV).length;
                return (
                  <tr key={b.id} className="border-t text-center tabular-nums [&>td]:px-0.5 [&>td]:py-1.5">
                    <td className="text-right font-semibold">{b.name}</td>
                    <td>{Math.round(b.m.grams).toLocaleString("en-US")}</td>
                    <td>{b.m.invoices}</td>
                    <td>{active}</td>
                    <td className={cls(b.m.custPct, 70, 40)}>{pctTxt(b.m.custPct)}</td>
                    <td className={cls(b.m.cardPct, 30, 10)}>{pctTxt(b.m.cardPct)}</td>
                    <td>{pctTxt(returningPct(b.m))}</td>
                    <td>{pctTxt(oldPct(b.m))}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>

        {/* زباين الولاء في كل فرع */}
        <Card className="min-w-0 space-y-2 p-3">
          <h3 className="font-bold">زباين كل فرع حسب المستوى</h3>
          <p className="text-xs text-muted-foreground">كم زبون يستاهل كل مستوى (من مشترياته)، وكم منهم عنده بطاقة فعلاً — الباقي فرصة: كلّموهم وعطوهم بطاقتهم.</p>
          <table className="w-full table-fixed text-[11px] sm:text-sm">
            <thead>
              <tr className="text-[10px] text-muted-foreground sm:text-xs [&>th]:px-0.5 [&>th]:py-1 [&>th]:font-semibold">
                <th className="w-[22%] text-right">الفرع</th><th>🥇 ذهبي</th><th>🥈 فضي</th><th>🥉 برونزي</th><th>عندهم بطاقة</th>
              </tr>
            </thead>
            <tbody>
              {branches.map((b) => {
                const t = tiers.data?.get(b.id);
                const all = t ? t.gold + t.silver + t.bronze : 0;
                const cards = t ? t.goldCard + t.silverCard + t.bronzeCard : 0;
                const cell = (n: number, c: number) => <>{n}<span className="block text-[10px] text-muted-foreground">بطاقة {c}</span></>;
                return (
                  <tr key={b.id} className="border-t text-center tabular-nums [&>td]:px-0.5 [&>td]:py-1.5">
                    <td className="text-right font-semibold">{b.name}</td>
                    <td>{t ? cell(t.gold, t.goldCard) : "—"}</td>
                    <td>{t ? cell(t.silver, t.silverCard) : "—"}</td>
                    <td>{t ? cell(t.bronze, t.bronzeCard) : "—"}</td>
                    <td className={cls(all ? (cards / all) * 100 : null, 30, 10)}>{all ? `${cards} من ${all}` : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>

        {noSellers ? (
          <Card className="p-4 text-sm">ما فيش بائعين في فواتير الشهر هذا — اسم البائع بدا يتسجّل من نوفمبر 2026. اختار نوفمبر ولا بعده.</Card>
        ) : (<>
          <StaffTable title="الموظفين — الترتيب بالنقاط" rows={emps} codeOf={codeOf} branchName={(c) => branches.find((b) => b.id === c)?.name ?? c} ranked
            note={`اللي عنده أقل من ${MIN_INV} فواتير يبان تحت بلا ترتيب. «نوع البيع» للمعلومة بس وما يدخلش في النقاط: كم في المية من فواتيره خفيفة/متوسطة/تقيلة، وكم من قطعه قديمة (أكثر من 6 شهور في المحل).`} />
          {mgrs.length > 0 && <StaffTable title="المشرفين — لحالهم" rows={mgrs} codeOf={codeOf} branchName={(c) => branches.find((b) => b.id === c)?.name ?? c}
            note="المشرفين ياخذوا البيعات الكبيرة، فما يتقارنوش بالموظفين — نفس النسب لكل مشرف." />}
        </>)}
      </>)}
    </div>
  );
}

function StaffTable({ title, note, rows, codeOf, branchName, ranked }: {
  title: string; note: string; rows: { w: Who; s: number | null }[]; codeOf: (w: Who) => string; branchName: (c: string) => string; ranked?: boolean;
}) {
  let rank = 0;
  return (
    <Card className="min-w-0 space-y-2 p-3">
      <h3 className="font-bold">{title}</h3>
      <p className="text-xs leading-relaxed text-muted-foreground">{note}</p>
      <table className="w-full table-fixed text-[11px] sm:text-sm">
        <thead>
          <tr className="text-[10px] text-muted-foreground sm:text-xs [&>th]:px-0.5 [&>th]:py-1 [&>th]:align-bottom [&>th]:font-semibold [&>th]:leading-tight">
            <th className="w-[24%] text-right">الموظف</th><th>النقاط</th><th>يسجّل الزبون</th><th>الولاء</th><th>زباين راجعين</th><th>في وقتها</th>
            <th className="w-[17%]">نوع البيع<span className="block font-normal">خفيف · متوسط · تقيل</span></th><th>قطع قديمة</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ w, s }) => {
            const m = w.m;
            const few = m.invoices < MIN_INV;
            if (ranked && !few) rank++;
            return (
              <tr key={w.id} className={`border-t text-center tabular-nums [&>td]:px-0.5 [&>td]:py-1.5 ${few ? "opacity-60" : ""}`}>
                <td className="break-words text-right">
                  {ranked && !few && <span className="text-[10px] text-muted-foreground">{rank}. </span>}
                  <span className="font-semibold">{w.name}</span>
                  <span className="block text-[10px] text-muted-foreground">{branchName(codeOf(w))} · {m.invoices} فاتورة{few ? " (قليل)" : ""}</span>
                </td>
                <td className={`text-base ${cls(s, 60, 35)}`}>{s ?? "—"}</td>
                <td className={cls(m.custPct, 70, 40)}>{pctTxt(m.custPct)}</td>
                <td className={cls(m.cardPct, 30, 10)}>{pctTxt(m.cardPct)}</td>
                <td>{pctTxt(returningPct(m))}<span className="block text-[10px] text-muted-foreground">{m.repeatCust} زبون</span></td>
                <td className={cls(m.entryPct, 80, 50)}>{pctTxt(m.entryPct)}</td>
                <td className="text-[10px] sm:text-xs">{pctTxt(m.lightPct)} · {pctTxt(midPct(m))} · {pctTxt(m.heavyPct)}</td>
                <td>{pctTxt(oldPct(m))}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Card>
  );
}

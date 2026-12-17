// «الحضور»: الإدارة ترفع ملفات البصمة من كل فرع (Excel «إجمالي بطاقة الوقت»)، وتشوف لكل موظف: حضر، حضر بلا
// بصمة (عنده فواتير ذاك اليوم)، غاب، تأخّر، خرج بدري، بصمة ناقصة — والخصم (قواعد الإعدادات + خصم يدوي).
// وتقدر تحط لأي يوم: إجازة، مرضية، عطلة، عذر (يلغي خصم اليوم)، خصم بمبلغ، ولا ملاحظة.
import { Fragment, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Fingerprint, Loader2, Printer, Save, Trash2, Upload, Wallet, X } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import MonthPicker from "@/components/MonthPicker";
import { useAuth } from "@/hooks/useAuth";
import { periodDays, periodLabel, prevMonth, sb, tripoliToday, type Period } from "@/lib/amarsoft";
import {
  ADJ_LABEL, DAY_LABEL, DEFAULT_SETTINGS, guessBranch, guessSeller, notPunching, parseTimecard, payrollRow, personMonth, readXlsx,
  type PayEntry,
  type AdjKind, type Adjust, type AttDay, type AttPerson, type AttSettings, type BranchRef, type DayResult, type PersonMonth,
  type SellerRef, type Timecard,
} from "@/lib/attendance";

const DOW = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const SEL = "h-8 rounded-md border border-input bg-background px-1 text-xs";
const money = (n: number) => (n ? `${Math.round(n).toLocaleString("en-US")} د.ل` : "—");
const mins = (m: number) => (m >= 60 ? `${Math.floor(m / 60)}س ${m % 60}د` : `${m}د`);
const short = (name: string) => (name.split(" - ")[1] ?? name);

function useSetup() {
  return useQuery({
    queryKey: ["att-setup"],
    queryFn: async () => {
      const [people, settings, branches, sellers] = await Promise.all([
        sb.from("att_people").select("*").order("branch_code").order("name"),
        sb.from("att_settings").select("*").maybeSingle(),
        sb.from("branches").select("code, name").eq("is_active", true).order("code"),
        sb.from("amarsoft_salesmen").select("branch_code, sman, name, shared").order("branch_code").order("sman"),
      ]);
      for (const r of [people, settings, branches, sellers]) if (r.error) throw r.error;
      return {
        people: (people.data ?? []) as AttPerson[],
        settings: { ...DEFAULT_SETTINGS, ...(settings.data ?? {}) } as AttSettings,
        branches: ((branches.data ?? []) as BranchRef[]).filter((b) => b.code),
        sellers: (sellers.data ?? []) as SellerRef[],
      };
    },
  });
}

export default function Attendance() {
  const [period, setPeriod] = useState<Period>(() => { const t = tripoliToday(); return Number(t.slice(8, 10)) <= 10 ? `m:${prevMonth(t.slice(0, 7))}` : "month"; });
  const { from, to } = periodDays(period);
  const setup = useSetup();
  const data = useQuery({
    queryKey: ["att-data", from, to],
    queryFn: async () => {
      const [days, adj, sales] = await Promise.all([
        sb.from("att_days").select("person_id, day, punches, partial").gte("day", from).lte("day", to).limit(5000),
        sb.from("att_adjust").select("id, person_id, day, kind, amount, note").gte("day", from).lte("day", to).limit(5000),
        sb.rpc("att_sales_days", { p_from: from, p_to: to }),
      ]);
      for (const r of [days, adj, sales]) if (r.error) throw r.error;
      const salesBy = new Map<string, Map<string, number>>();
      for (const s of (sales.data ?? []) as { seller: string; day: string; invoices: number }[]) {
        const m = salesBy.get(s.seller) ?? new Map<string, number>();
        m.set(s.day, Number(s.invoices));
        salesBy.set(s.seller, m);
      }
      return { days: (days.data ?? []) as AttDay[], adj: (adj.data ?? []) as Adjust[], salesBy };
    },
  });

  const rows = useMemo(() => {
    if (!setup.data || !data.data) return null;
    const { people, settings } = setup.data;
    return people.filter((p) => p.active).map((p) => personMonth(p, data.data.days.filter((d) => d.person_id === p.id), settings,
      (p.seller && data.data.salesBy.get(p.seller)) || new Map(), data.data.adj.filter((a) => a.person_id === p.id)));
  }, [setup.data, data.data]);
  const withData = rows?.filter((r) => r.days.length) ?? [];
  const branchName = (code: string) => short(setup.data?.branches.find((b) => b.code === code)?.name ?? code);
  const { roles } = useAuth();
  const month = from.slice(0, 7) === to.slice(0, 7) ? from.slice(0, 7) : null;

  return (
    <div className="mx-auto max-w-6xl space-y-3">
      <UploadCard setup={setup.data} />
      <Card className="space-y-2 p-3">
        <MonthPicker value={period} onChange={setPeriod} />
        <p className="text-xs text-muted-foreground">
          الدوام {setup.data?.settings.shift_start ?? "…"}–{setup.data?.settings.shift_end ?? "…"}، والسماح {setup.data?.settings.grace_min ?? "…"} دقيقة،
          وراحة يوم {DOW[setup.data?.settings.off_dow ?? 5]}. «حضر بلا بصمة»: ما بصمش لكن عنده فواتير ذاك اليوم. اضغط على أي موظف تشوف أيامه وتحط إجازة ولا عذر ولا خصم.
        </p>
      </Card>
      {(setup.isLoading || data.isLoading) && <Card className="p-4 text-center text-sm text-muted-foreground"><Loader2 className="mx-auto size-5 animate-spin" /></Card>}
      {(setup.error || data.error) && <Card className="p-4 text-sm text-destructive">{((setup.error ?? data.error) as Error).message}</Card>}
      {rows && !withData.length && <Card className="p-4 text-center text-sm text-muted-foreground">ما فيش بصمات محمّلة لـ {periodLabel(period)} — ارفع ملفات الفروع فوق.</Card>}
      {withData.length > 0 && <Summary rows={withData} branchName={branchName} label={periodLabel(period)} />}
      {[...new Set(withData.map((r) => r.person.branch_code))].sort().map((code) => (
        <BranchTable key={code} title={branchName(code)} rows={withData.filter((r) => r.person.branch_code === code)} />
      ))}
      {roles.includes("admin") && rows && setup.data && month && (
        <Payroll rows={rows.filter((r) => r.days.length || r.person.salary)} settings={setup.data.settings} month={month} label={periodLabel(period)} branchName={branchName} />
      )}
      {setup.data && <PeopleCard setup={setup.data} />}
      {setup.data && <SettingsCard settings={setup.data.settings} />}
    </div>
  );
}

function Summary({ rows, branchName, label }: { rows: PersonMonth[]; branchName: (c: string) => string; label: string }) {
  const noPunch = rows.filter(notPunching);
  // اللي ما يبصمش: أيامه بلا بصمة ولا فواتير مش غياب مأكد — يبانوا في «ما يبصموش» بس.
  const absent = rows.filter((r) => r.absent >= 3 && !notPunching(r)).sort((a, b) => b.absent - a.absent);
  const late = rows.filter((r) => r.late >= 5).sort((a, b) => b.lateMin - a.lateMin);
  const total = rows.reduce((a, r) => a + r.total, 0);
  const who = (r: PersonMonth) => `${r.person.name} (${branchName(r.person.branch_code)})`;
  return (
    <Card className="space-y-1.5 border-primary/40 bg-gold-soft p-3 text-sm">
      <h2 className="font-bold">الحضور — {label}</h2>
      {noPunch.length > 0 && <p>🖐️ <b>ما يبصموش</b> (بصموا في أقل من نص الأيام — غيابهم مش مأكد): {noPunch.map((r) => `${who(r)} ${r.punchPct ?? 0}%`).join("، ")}.</p>}
      {absent.length > 0 && <p>🚫 <b>غياب بلا بصمة ولا فواتير</b>: {absent.map((r) => `${who(r)} ${r.absent} يوم`).join("، ")}.</p>}
      {late.length > 0 && <p>⏰ <b>تأخير</b>: {late.map((r) => `${who(r)} ${r.late} مرة (${mins(Math.round(r.lateMin / r.late))} في المتوسط)`).join("، ")}.</p>}
      <p>💸 الخصم كامل: <b>{money(total)}</b>{total === 0 && " — حط مبالغ الخصم في «قواعد الخصم» تحت، ولا خصم يدوي لكل يوم."}</p>
    </Card>
  );
}

/** كشف المرتبات للإدارة بس: نفس ملف Excel اللي كانوا يعبّوه باليد — الغياب والتأخير من البصمات، والإضافي
 *  والاستقطاعات والسلفة تتكتب هنا لكل شهر. اضغط على موظف تشوف أيامه (منين جا الغياب والتأخير). */
function Payroll({ rows, settings, month, label, branchName }: {
  rows: PersonMonth[]; settings: AttSettings; month: string; label: string; branchName: (c: string) => string;
}) {
  const qc = useQueryClient();
  const [open, setOpen] = useState<string | null>(null);
  const entries = useQuery({
    queryKey: ["att-payroll", month],
    queryFn: async () => {
      const { data, error } = await sb.from("att_payroll").select("person_id, extra, deduct, advance, note").eq("month", month);
      if (error) throw error;
      const m = new Map<string, PayEntry>();
      for (const r of (data ?? []) as (PayEntry & { person_id: string })[]) m.set(r.person_id, { extra: Number(r.extra), deduct: Number(r.deduct), advance: Number(r.advance), note: r.note });
      return m;
    },
  });
  const save = useMutation({
    mutationFn: async (v: { person_id: string } & PayEntry) => {
      const { error } = await sb.from("att_payroll").upsert({ ...v, month, updated_at: new Date().toISOString() });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["att-payroll", month] }),
    onError: (e: Error) => toast.error(e.message),
  });
  const list = [...rows].sort((a, b) => a.person.branch_code.localeCompare(b.person.branch_code) || a.person.name.localeCompare(b.person.name, "ar"));
  const pays = list.map((r) => ({ r, p: payrollRow(r, settings, entries.data?.get(r.person.id)) }));
  const sum = (k: "salary" | "absentDed" | "lateDed" | "other" | "extra" | "deduct" | "advance" | "net") => pays.reduce((a, x) => a + x.p[k], 0);
  const noSalary = pays.filter((x) => !x.p.salary).map((x) => x.r.person.name);
  const num = (v: string) => Math.max(0, Number(v.replace(/[^\d.]/g, "")) || 0);
  const edit = (r: PersonMonth, k: "extra" | "deduct" | "advance", v: number) => {
    const cur = entries.data?.get(r.person.id) ?? { extra: 0, deduct: 0, advance: 0, note: null };
    if (cur[k] !== v) save.mutate({ person_id: r.person.id, ...cur, [k]: v });
  };
  const TH = "px-1.5 py-1.5 text-center text-[11px] font-semibold text-muted-foreground";
  const TD = "px-1.5 py-1.5 text-center tabular-nums";
  const cell = (r: PersonMonth, k: "extra" | "deduct" | "advance", v: number) => (
    <td className="p-1" onClick={(e) => e.stopPropagation()}>
      <Input key={`${r.person.id}-${k}-${v}`} defaultValue={v || ""} inputMode="decimal" placeholder="0" className="mx-auto h-8 w-20 text-center text-xs"
        onBlur={(e) => edit(r, k, num(e.target.value))} />
    </td>
  );
  return (
    <Card className="min-w-0 overflow-hidden p-0">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/40 px-3 py-2">
        <h3 className="flex items-center gap-1.5 font-bold"><Wallet className="size-4 text-primary" />كشف المرتبات — {label}</h3>
        <Button size="sm" variant="outline" className="h-8 gap-1 print:hidden" onClick={() => window.print()}><Printer className="size-4" />طباعة</Button>
      </div>
      <p className="px-3 pt-2 text-xs text-muted-foreground">
        للإدارة بس. خصم يوم الغياب <b>{money(settings.absent_fee) === "—" ? "يوم من المرتب" : money(settings.absent_fee)}</b>، وخصم التأخير <b>{settings.late_fee ? money(settings.late_fee) + " للمرة" : "ما فيش"}</b> (تتبدّل من «قواعد الخصم» تحت).
        الغياب والتأخير من البصمات، والإضافي والاستقطاعات والسلفة اكتبهم هنا لكل شهر. اللي ما يبصمش غيابه مش مأكد فما ينخصمش آلي.
        اضغط على أي موظف تشوف أيامه.
      </p>
      {noSalary.length > 0 && <p className="px-3 pt-1 text-xs font-semibold text-amber-700 dark:text-amber-400">ناقص المرتب: {noSalary.join("، ")} — حطه في «الموظفين في الجهاز» تحت.</p>}
      <div className="overflow-x-auto p-2">
        <table className="w-full min-w-[900px] text-sm">
          <thead><tr className="border-b">
            <th className={`${TH} text-right`}>الموظف</th><th className={TH}>المرتب</th><th className={TH}>أيام الغياب</th><th className={TH}>خصم الغياب</th>
            <th className={TH}>مرات التأخير</th><th className={TH}>خصم التأخير</th><th className={TH}>خصم ثاني</th>
            <th className={TH}>إضافي</th><th className={TH}>استقطاعات</th><th className={TH}>سلفة</th><th className={TH}>الصافي</th>
          </tr></thead>
          <tbody>
            {pays.map(({ r, p }) => (
              <Fragment key={r.person.id}>
                <tr className="cursor-pointer border-b hover:bg-muted/30" onClick={() => setOpen(open === r.person.id ? null : r.person.id)}>
                  <td className="px-2 py-1.5 text-right">
                    <span className="flex items-center gap-1 font-semibold"><ChevronDown className={`size-3.5 shrink-0 transition-transform ${open === r.person.id ? "rotate-180" : ""}`} />{r.person.name}</span>
                    <span className="block text-[10px] text-muted-foreground">{branchName(r.person.branch_code)}</span>
                  </td>
                  <td className={TD}>{money(p.salary)}</td>
                  <td className={TD}>{p.absentDays || "—"}</td>
                  <td className={`${TD} ${p.absentDed ? "text-destructive" : ""}`}>{p.absentSure ? money(p.absentDed) : p.absentDays ? <span className="text-[10px] text-muted-foreground">مش مأكد — ما انخصمش</span> : "—"}</td>
                  <td className={TD}>{p.lateDays || "—"}</td>
                  <td className={TD}>{money(p.lateDed)}</td>
                  <td className={TD}>{money(p.other)}</td>
                  {cell(r, "extra", p.extra)}
                  {cell(r, "deduct", p.deduct)}
                  {cell(r, "advance", p.advance)}
                  <td className={`${TD} font-bold`}>{p.salary ? money(p.net) : "—"}</td>
                </tr>
                {open === r.person.id && <tr><td colSpan={11} className="bg-muted/20 p-2"><DaysList m={r} /></td></tr>}
              </Fragment>
            ))}
            <tr className="border-t-2 font-bold">
              <td className="px-2 py-1.5 text-right">الإجمالي ({pays.length})</td>
              <td className={TD}>{money(sum("salary"))}</td><td className={TD} /><td className={TD}>{money(sum("absentDed"))}</td>
              <td className={TD} /><td className={TD}>{money(sum("lateDed"))}</td><td className={TD}>{money(sum("other"))}</td>
              <td className={TD}>{money(sum("extra"))}</td><td className={TD}>{money(sum("deduct"))}</td><td className={TD}>{money(sum("advance"))}</td>
              <td className={TD}>{money(sum("net"))}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function BranchTable({ title, rows }: { title: string; rows: PersonMonth[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const TH = "px-1.5 py-1.5 text-center text-[11px] font-semibold text-muted-foreground";
  const TD = "px-1.5 py-1.5 text-center tabular-nums";
  return (
    <Card className="min-w-0 overflow-hidden p-0">
      <h3 className="border-b bg-muted/40 px-3 py-2 font-bold">🏪 {title}</h3>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-sm">
          <thead><tr className="border-b">
            <th className={`${TH} text-right`}>الموظف</th><th className={TH}>أيام الشغل</th><th className={TH}>بصم وحضر</th><th className={TH}>حضر بلا بصمة</th>
            <th className={TH}>غياب</th><th className={TH}>تأخير</th><th className={TH}>خروج بدري</th><th className={TH}>بصمة ناقصة</th>
            <th className={TH}>إجازة · عذر</th><th className={TH}>ساعات</th><th className={TH}>الخصم</th>
          </tr></thead>
          <tbody>
            {rows.map((r) => (
              <Fragment key={r.person.id}>
                <tr className="cursor-pointer border-b hover:bg-muted/30" onClick={() => setOpen(open === r.person.id ? null : r.person.id)}>
                  <td className="px-2 py-1.5 text-right">
                    <span className="flex items-center gap-1 font-semibold"><ChevronDown className={`size-3.5 shrink-0 transition-transform ${open === r.person.id ? "rotate-180" : ""}`} />{r.person.name}</span>
                    {notPunching(r) && <span className="mt-0.5 inline-block rounded bg-amber-500/20 px-1.5 text-[10px] font-semibold text-amber-800 dark:text-amber-300">ما يبصمش — بصم {r.punchPct ?? 0}% من الأيام</span>}
                    {!r.person.seller && <span className="block text-[10px] text-muted-foreground">مش مربوط ببائع — الغياب بالبصمة بس</span>}
                  </td>
                  <td className={TD}>{r.work}</td>
                  <td className={TD}>{r.present}</td>
                  <td className={`${TD} ${r.nopunch ? "text-amber-700 dark:text-amber-400" : ""}`}>{r.nopunch || "—"}</td>
                  <td className={`${TD} ${r.absent ? (notPunching(r) ? "text-muted-foreground" : "font-bold text-destructive") : ""}`}>
                    {r.absent || "—"}{r.absent > 0 && notPunching(r) && <span className="block text-[10px]">مش مأكد</span>}
                  </td>
                  <td className={TD}>{r.late ? <>{r.late}<span className="block text-[10px] text-muted-foreground">{mins(r.lateMin)}</span></> : "—"}</td>
                  <td className={TD}>{r.early || "—"}</td>
                  <td className={TD}>{r.missing || "—"}</td>
                  <td className={TD}>{r.leave || r.excused ? <>{r.leave > 0 && <span className="block">إجازة {r.leave}</span>}{r.excused > 0 && <span className="block">عذر {r.excused}</span>}</> : "—"}</td>
                  <td className={TD}>{r.hours ? Math.round(r.hours) : "—"}{r.offWorked > 0 && <span className="block text-[10px] text-emerald-700 dark:text-emerald-400">+{r.offWorked} يوم راحة</span>}</td>
                  <td className={`${TD} font-bold`}>{money(r.total)}{r.manual > 0 && <span className="block text-[10px] font-normal text-muted-foreground">يدوي {money(r.manual)}</span>}</td>
                </tr>
                {open === r.person.id && <tr><td colSpan={11} className="bg-muted/20 p-2"><DaysList m={r} /></td></tr>}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

const KIND_TONE: Record<DayResult["kind"], string> = {
  ok: "", nopunch: "text-amber-700 dark:text-amber-400", absent: "font-bold text-destructive", off: "text-muted-foreground", leave: "text-sky-700 dark:text-sky-400", open: "text-muted-foreground",
};

function DaysList({ m }: { m: PersonMonth }) {
  const [adding, setAdding] = useState<string | null>(null);
  const qc = useQueryClient();
  const del = useMutation({
    mutationFn: async (id: number) => { const { error } = await sb.from("att_adjust").delete().eq("id", id); if (error) throw error; },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["att-data"] }),
    onError: (e: Error) => toast.error(e.message),
  });
  const notes = (d: DayResult) => {
    const out: string[] = [];
    if (d.late) out.push(`تأخير ${mins(d.late)}`);
    if (d.early) out.push(`خرج بدري ${mins(d.early)}`);
    if (d.missing) out.push(d.missing === "out" ? "ما بصمش خروج" : "ما بصمش دخول");
    if (d.sales) out.push(`${d.sales} فاتورة`);
    return out.join(" · ");
  };
  return (
    <div className="space-y-1">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-xs">
          <thead><tr className="text-muted-foreground">
            <th className="p-1 text-right">اليوم</th><th className="p-1">البصمات</th><th className="p-1">الحالة</th><th className="p-1 text-right">التفاصيل</th>
            <th className="p-1">الخصم</th><th className="p-1 text-right">إجازة · عذر · خصم</th>
          </tr></thead>
          <tbody>
            {m.days.map((d) => (
              <Fragment key={d.day}>
                <tr className={`border-t ${d.kind === "off" && !d.workedOff ? "opacity-50" : ""} ${d.workedOff ? "bg-emerald-500/10" : ""}`}>
                  <td className="whitespace-nowrap p-1">{d.day.slice(8)}/{d.day.slice(5, 7)} <span className="text-muted-foreground">{DOW[d.dow]}</span></td>
                  <td className="p-1 text-center tabular-nums" dir="ltr">{d.punches.join("  ") || "—"}</td>
                  <td className={`p-1 text-center ${KIND_TONE[d.kind]}`}>{d.excused && d.kind === "absent" ? "غياب بعذر" : d.workedOff ? "خدم يوم الراحة" : DAY_LABEL[d.kind]}</td>
                  <td className="p-1">{notes(d)}</td>
                  <td className="p-1 text-center tabular-nums">{d.fee + d.manual ? money(d.fee + d.manual) : ""}</td>
                  <td className="p-1">
                    <div className="flex flex-wrap items-center gap-1">
                      {d.adj.map((a) => (
                        <span key={a.id} className="inline-flex items-center gap-0.5 rounded bg-sky-500/15 px-1.5 py-0.5">
                          {ADJ_LABEL[a.kind]}{a.amount ? ` ${a.amount} د.ل` : ""}{a.note ? ` — ${a.note}` : ""}
                          {a.id != null && <button type="button" className="text-muted-foreground hover:text-destructive" onClick={() => del.mutate(a.id!)} aria-label="امسح"><X className="size-3" /></button>}
                        </span>
                      ))}
                      <button type="button" className="rounded border border-dashed px-1.5 text-muted-foreground hover:border-primary hover:text-primary" onClick={() => setAdding(adding === d.day ? null : d.day)}>+</button>
                    </div>
                  </td>
                </tr>
                {adding === d.day && <tr><td colSpan={6} className="p-1"><AddAdjust personId={m.person.id} day={d.day} onDone={() => setAdding(null)} /></td></tr>}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function AddAdjust({ personId, day, onDone }: { personId: string; day: string; onDone: () => void }) {
  const [kind, setKind] = useState<AdjKind>("excused");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const qc = useQueryClient();
  const save = useMutation({
    mutationFn: async () => {
      const amt = kind === "deduct" ? Number(amount) : null;
      if (kind === "deduct" && !(amt! > 0)) throw new Error("اكتب مبلغ الخصم");
      const { error } = await sb.from("att_adjust").insert({ person_id: personId, day, kind, amount: amt, note: note.trim() || null });
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["att-data"] }); onDone(); },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <div className="flex flex-wrap items-center gap-1.5 rounded-md border bg-background p-1.5">
      <select value={kind} onChange={(e) => setKind(e.target.value as AdjKind)} className={SEL}>
        {(Object.keys(ADJ_LABEL) as AdjKind[]).map((k) => <option key={k} value={k}>{ADJ_LABEL[k]}</option>)}
      </select>
      {kind === "deduct" && <Input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="المبلغ د.ل" className="h-8 w-24 text-xs" />}
      <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="السبب (اختياري)" className="h-8 w-48 text-xs" />
      <Button size="sm" className="h-8" disabled={save.isPending} onClick={() => save.mutate()}><Save className="size-3.5" />حفظ</Button>
      <span className="text-[11px] text-muted-foreground">
        {kind === "excused" ? "يلغي خصم اليوم (تأخير ولا غياب ولا بصمة)." : kind === "deduct" ? "خصم بمبلغ فوق الخصم الأوتوماتيكي." : kind === "note" ? "ملاحظة بس." : "اليوم ما ينحسبش لا غياب ولا تأخير."}
      </span>
    </div>
  );
}

// ───────────── رفع الملفات ─────────────

type Parsed = { file: string; card: Timecard; branch: string | null };

function UploadCard({ setup }: { setup: ReturnType<typeof useSetup>["data"] }) {
  const ref = useRef<HTMLInputElement>(null);
  const [parsed, setParsed] = useState<Parsed[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const qc = useQueryClient();

  const onFiles = async (files: FileList) => {
    if (!setup) return;
    try {
      setBusy("نقرا في الملفات…");
      const out: Parsed[] = [];
      for (const f of Array.from(files)) {
        const card = parseTimecard(readXlsx(new Uint8Array(await f.arrayBuffer())));
        const guesses = new Set(card.people.map((p) => guessBranch(p.dept, f.name, setup.branches)));
        out.push({ file: f.name, card, branch: guesses.size === 1 ? [...guesses][0] : null });
      }
      setParsed(out);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
      if (ref.current) ref.current.value = "";
    }
  };

  const save = async () => {
    if (!setup || !parsed) return;
    if (parsed.some((p) => !p.branch)) { toast.error("اختار الفرع لكل ملف"); return; }
    try {
      setBusy("نحفظ…");
      let added = 0, days = 0;
      for (const p of parsed) {
        const known = new Map(setup.people.filter((x) => x.branch_code === p.branch).map((x) => [x.device_name, x]));
        const fresh = p.card.people.filter((c) => !known.has(c.deviceName));
        if (fresh.length) {
          const { data, error } = await sb.from("att_people").insert(fresh.map((c) => ({
            branch_code: p.branch, device_name: c.deviceName, device_id: c.deviceId, name: c.deviceName,
            seller: guessSeller(c.deviceName, p.branch, setup.sellers),
          }))).select("*");
          if (error) throw error;
          for (const x of (data ?? []) as AttPerson[]) known.set(x.device_name, x);
          added += fresh.length;
        }
        // يوم التصدير وما بعده: لسه ما كملش.
        const cut = p.card.exportedAt?.slice(0, 10) ?? "9999-12-31";
        const rows = p.card.people.flatMap((c) => c.days.filter((d) => d.day <= cut).map((d) => ({
          person_id: known.get(c.deviceName)!.id, day: d.day, punches: d.punches, partial: d.day >= cut, uploaded_at: new Date().toISOString(),
        })));
        for (let i = 0; i < rows.length; i += 500) {
          const { error } = await sb.from("att_days").upsert(rows.slice(i, i + 500), { onConflict: "person_id,day" });
          if (error) throw error;
        }
        days += rows.length;
      }
      toast.success(`اتحفظ: ${days} يوم${added ? `، و${added} موظف جديد` : ""}`);
      setParsed(null);
      qc.invalidateQueries({ queryKey: ["att-setup"] }); qc.invalidateQueries({ queryKey: ["att-data"] });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card className="space-y-2 p-3">
      <h2 className="flex items-center gap-1.5 font-bold"><Fingerprint className="size-5 text-primary" />الحضور والغياب من جهاز البصمة</h2>
      <p className="text-xs leading-relaxed text-muted-foreground">
        من جهاز البصمة في كل فرع: «إجمالي بطاقة الوقت — الحساب حسب الشخص» Excel لشهر، وارفع ملفات الفروع كلها مع بعض. لو رفعت نفس الأيام مرة ثانية، تتبدّل بالجديد.
        ما ناخذوش حالة الجهاز (كل جهاز مظبوط بشكل): ناخذوا البصمات ونحسبوا بالدوام والقواعد اللي تحت.
      </p>
      <input ref={ref} type="file" multiple accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="hidden" onChange={(e) => e.target.files?.length && onFiles(e.target.files)} />
      <div className="flex flex-wrap items-center gap-2">
        <Button disabled={!!busy || !setup} onClick={() => ref.current?.click()}>{busy && !parsed ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />}{busy && !parsed ? busy : "ارفع ملفات البصمة"}</Button>
      </div>
      {parsed && setup && (
        <div className="space-y-2 rounded-md border p-2">
          {parsed.map((p, i) => {
            const known = new Set(setup.people.filter((x) => x.branch_code === p.branch).map((x) => x.device_name));
            return (
              <div key={p.file} className="space-y-1 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <b className="truncate">{p.file}</b>
                  <select value={p.branch ?? ""} onChange={(e) => setParsed(parsed.map((x, j) => (j === i ? { ...x, branch: e.target.value || null } : x)))} className={`${SEL} ${p.branch ? "" : "border-destructive"}`}>
                    <option value="">— الفرع؟ —</option>
                    {setup.branches.map((b) => <option key={b.code} value={b.code}>{b.name}</option>)}
                  </select>
                  <span className="text-muted-foreground">{p.card.from} → {p.card.to}{p.card.exportedAt ? ` · صدّروه ${p.card.exportedAt.replace("T", " ")}` : ""}</span>
                </div>
                <p className="text-muted-foreground">
                  {p.card.people.map((c) => {
                    const punched = c.days.filter((d) => d.punches.length).length;
                    return `${c.deviceName}${known.has(c.deviceName) ? "" : " (جديد)"} — بصم ${punched} يوم`;
                  }).join(" · ")}
                </p>
              </div>
            );
          })}
          <div className="flex gap-2">
            <Button size="sm" disabled={!!busy} onClick={save}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}{busy ?? "احفظ"}</Button>
            <Button size="sm" variant="ghost" onClick={() => setParsed(null)}>إلغاء</Button>
          </div>
        </div>
      )}
    </Card>
  );
}

// ───────────── الموظفين ─────────────

function PeopleCard({ setup }: { setup: NonNullable<ReturnType<typeof useSetup>["data"]> }) {
  const [open, setOpen] = useState(false);
  const qc = useQueryClient();
  const save = useMutation({
    mutationFn: async (p: Partial<AttPerson> & { id: string }) => {
      const { id, ...rest } = p;
      const { error } = await sb.from("att_people").update(rest).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["att-setup"] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => { const { error } = await sb.from("att_people").delete().eq("id", id); if (error) throw error; },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["att-setup"] }); qc.invalidateQueries({ queryKey: ["att-data"] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  const num = (v: string) => (v.trim() === "" ? null : Number(v));
  const time = (v: string) => (/^\d{1,2}:\d{2}$/.test(v.trim()) ? v.trim().padStart(5, "0") : null);
  return (
    <Card className="min-w-0 p-3">
      <button type="button" className="flex w-full items-center justify-between font-bold" onClick={() => setOpen(!open)}>
        الموظفين في البصمة ({setup.people.length}) <ChevronDown className={`size-4 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="mt-2 space-y-1">
          <p className="text-xs text-muted-foreground">
            الاسم اللي يبان، والبائع في أمارسوفت (منه نعرفوا إنه حضر لو ما بصمش)، والمرتب (لو الغياب يتخصم بيوم من المرتب)، ودوام خاص لو دوامه غير. «مش نشط» يخفيه.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-xs">
              <thead><tr className="text-muted-foreground"><th className="p-1 text-right">في الجهاز</th><th className="p-1">الاسم</th><th className="p-1">الفرع</th><th className="p-1">البائع</th><th className="p-1">المرتب</th><th className="p-1">دوام خاص</th><th className="p-1">نشط</th><th /></tr></thead>
              <tbody>
                {setup.people.map((p) => (
                  <tr key={p.id} className="border-t">
                    <td className="p-1">{p.device_name}</td>
                    <td className="p-1"><Input defaultValue={p.name} className="h-8 w-32 text-xs" onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== p.name && save.mutate({ id: p.id, name: e.target.value.trim() })} /></td>
                    <td className="p-1">
                      <select value={p.branch_code} onChange={(e) => save.mutate({ id: p.id, branch_code: e.target.value })} className={SEL}>
                        {setup.branches.map((b) => <option key={b.code} value={b.code}>{short(b.name)}</option>)}
                      </select>
                    </td>
                    <td className="p-1">
                      <select value={p.seller ?? ""} onChange={(e) => save.mutate({ id: p.id, seller: e.target.value || null })} className={SEL}>
                        <option value="">— مش بائع —</option>
                        {setup.sellers.filter((s) => s.branch_code === p.branch_code && !s.shared).map((s) => <option key={s.sman} value={`${s.branch_code}|${s.sman}`}>{s.name}</option>)}
                      </select>
                    </td>
                    <td className="p-1"><Input defaultValue={p.salary ?? ""} inputMode="decimal" placeholder="د.ل" className="h-8 w-20 text-xs" onBlur={(e) => num(e.target.value) !== p.salary && save.mutate({ id: p.id, salary: num(e.target.value) })} /></td>
                    <td className="p-1">
                      <div className="flex items-center gap-1" dir="ltr">
                        <Input defaultValue={p.shift_start ?? ""} placeholder="11:30" className="h-8 w-16 text-xs" onBlur={(e) => time(e.target.value) !== p.shift_start && save.mutate({ id: p.id, shift_start: time(e.target.value) })} />
                        <Input defaultValue={p.shift_end ?? ""} placeholder="22:00" className="h-8 w-16 text-xs" onBlur={(e) => time(e.target.value) !== p.shift_end && save.mutate({ id: p.id, shift_end: time(e.target.value) })} />
                      </div>
                    </td>
                    <td className="p-1 text-center"><input type="checkbox" className="size-4" checked={p.active} onChange={(e) => save.mutate({ id: p.id, active: e.target.checked })} /></td>
                    <td className="p-1">
                      <button type="button" className="text-muted-foreground hover:text-destructive" aria-label="امسح الموظف وبصماته"
                        onClick={() => window.confirm(`تمسح ${p.name} وكل بصماته؟`) && remove.mutate(p.id)}><Trash2 className="size-4" /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Card>
  );
}

// ───────────── القواعد ─────────────

function SettingsCard({ settings }: { settings: AttSettings }) {
  const [open, setOpen] = useState(false);
  const [s, setS] = useState(settings);
  const qc = useQueryClient();
  const save = useMutation({
    mutationFn: async () => {
      const { error } = await sb.from("att_settings").update({ ...s, id: undefined }).eq("id", true);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("اتحفظ"); qc.invalidateQueries({ queryKey: ["att-setup"] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  const field = (k: keyof AttSettings, label: string, hint?: string) => (
    <label className="space-y-0.5 text-xs">
      <span className="block font-semibold">{label}</span>
      <Input value={String(s[k])} dir={typeof s[k] === "string" ? "ltr" : undefined} inputMode={typeof s[k] === "number" ? "decimal" : undefined} className="h-8 text-xs"
        onChange={(e) => setS({ ...s, [k]: typeof DEFAULT_SETTINGS[k] === "number" ? Number(e.target.value) || 0 : e.target.value })} />
      {hint && <span className="block text-[10px] text-muted-foreground">{hint}</span>}
    </label>
  );
  return (
    <Card className="p-3">
      <button type="button" className="flex w-full items-center justify-between font-bold" onClick={() => setOpen(!open)}>
        الدوام وقواعد الخصم <ChevronDown className={`size-4 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="mt-2 space-y-2">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {field("shift_start", "أول الدوام", "مثلاً 11:30")}
            {field("shift_end", "آخر الدوام", "مثلاً 22:00")}
            {field("grace_min", "السماح بالدقايق", "قبلها ما ينحسبش تأخير")}
            <label className="space-y-0.5 text-xs">
              <span className="block font-semibold">يوم الراحة</span>
              <select value={s.off_dow} onChange={(e) => setS({ ...s, off_dow: Number(e.target.value) })} className={`${SEL} w-full`}>
                {DOW.map((d, i) => <option key={d} value={i}>{d}</option>)}
              </select>
            </label>
            {field("late_fee", "خصم التأخير (د.ل للمرة)")}
            {field("early_fee", "خصم الخروج البدري (د.ل للمرة)")}
            {field("miss_fee", "خصم البصمة الناقصة (د.ل للمرة)", "ولا اليوم اللي حضر فيه بلا بصمة")}
            {field("absent_fee", "خصم الغياب (د.ل لليوم)", "0 = يوم من المرتب")}
            {field("work_days", "أيام الشغل في الشهر", "لحسبة يوم من المرتب")}
          </div>
          <p className="text-[11px] text-muted-foreground">
            توا الدوام {settings.shift_start}–{settings.shift_end}. الخصم 0 = ما فيش خصم أوتوماتيكي، والخصم اليدوي لكل يوم يبقى.
          </p>
          <Button size="sm" disabled={save.isPending} onClick={() => save.mutate()}><Save className="size-4" />احفظ</Button>
        </div>
      )}
    </Card>
  );
}

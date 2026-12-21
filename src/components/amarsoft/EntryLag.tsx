// «التسجيل في أمارسوفت»: كل فرع — قداش من فواتيره تسجّلت وقت البيع، وقداش تسجّلت بعدين.
// في فروع يكتبوا الفاتورة على ورق ويستنّوا راجل المنظومة يجي يسجّلها: التاريخ يقعد تاريخ الورقة، لكن الوقت يطلع
// وقت التسجيل (ولهذا كانت «ذروة» الجرابة الساعة 3 — وقت ما يسجّل فيهم ورا بعض). والفواتير ما تبانش في مبيعات
// اليوم، والقطع تقعد «في المخزون» في أمارسوفت لين تتسجّل.
// كل فرع: «التفاصيل» تفتح فواتيره (يوم يوم) بحالة كل وحدة وسببها — باش يبان لو ظالمينهم (المنظومة طاحت، ولا السجل ما وصلش).
// النسبة من الفواتير المعروفة بس: «مش معروف» (سجل أمارسوفت ما وصلش) و«معفية» (المنظومة طاحت، موافق عليها) ما تنحسبش؛ «بضاعة بلا كود» الموافق عليها تنحسب في وقتها.
// المصدر: سجل مستندات أمارسوفت (امتى كل فاتورة انضافت فعلاً) — amarsoft_entry_lag / amarsoft_entry_sessions.
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import MonthPicker from "@/components/MonthPicker";
import { sb, branchLabel, formatTripoli, periodDays, periodLabel, type Period } from "@/lib/amarsoft";

type Lag = {
  branch_code: string; invoices: number; on_time: number; same_day_late: number; same_day_batch: number; late: number; unknown: number;
  avg_late_days: number | null; max_late_days: number | null; sessions: number; usual_hour: number | null; last_added_at: string | null;
  excused: number; log_last: string | null;
};
type EntryInv = {
  invoice_no: string; invoice_date: string; invoice_time: string | null; salesman: string; added_at: string | null; late_days: number | null;
  run_size: number | null; status: "on_time" | "same_day" | "late" | "excused" | "no_log"; excuse: string | null;
  customer: string | null; grams: number | null; value_ld: number | null;
  /** وقتها من وصولها لينا (سجل أمارسوفت ما وصلش) — يطابق السجل في «يومها ولا بعده». */
  from_arrival: boolean;
};
const ST: Record<EntryInv["status"], { label: string; cls: string }> = {
  on_time: { label: "في وقتها", cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" },
  same_day: { label: "نفس اليوم بعدين", cls: "bg-amber-500/15 text-amber-700 dark:text-amber-400" },
  late: { label: "في يوم بعده", cls: "bg-red-500/15 text-red-700 dark:text-red-400" },
  excused: { label: "معفية", cls: "bg-sky-500/15 text-sky-700 dark:text-sky-400" },
  no_log: { label: "مش معروف", cls: "bg-zinc-500/15 text-zinc-600 dark:text-zinc-400" },
};
const EXCUSE: Record<string, string> = { down: "المنظومة طاحت", nocode: "بضاعة بلا كود", nocode_auto: "القطعة تكوّدت بعد البيع", other: "سبب ثاني" };
/** الأيام اللي السجل فيها واقف (آخر حاجة وصلت من الفرع قبل أكثر من يوم). */
const logStale = (iso: string | null) => !iso || Date.now() - new Date(iso).getTime() > 26 * 3600_000;
type Session = {
  branch_code: string; started_at: string; ended_at: string; invoices: number; late: number; same_day: number;
  from_date: string; to_date: string; max_late_days: number; machine: string | null;
};

const hl = (h: number) => `${((h + 11) % 12) + 1} ${h < 12 ? "الصبح" : h < 14 ? "الظهر" : h < 18 ? "العشية" : "الليل"}`;
const tm = (iso: string) => new Intl.DateTimeFormat("ar-LY", { timeZone: "Africa/Tripoli", hour: "numeric", minute: "2-digit" }).format(new Date(iso));
const dm = (ymd: string) => `${Number(ymd.slice(8, 10))}/${Number(ymd.slice(5, 7))}`;
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

export default function EntryLag() {
  const [period, setPeriod] = useState<Period>("month");
  const [branch, setBranch] = useState<string | "all">("all");
  const { from, to } = periodDays(period);

  const lag = useQuery({
    queryKey: ["entry-lag", from, to],
    queryFn: async () => {
      const { data, error } = await sb.rpc("amarsoft_entry_lag", { p_start: from, p_end: to });
      if (error) throw error;
      return ((data ?? []) as Lag[]).map((r) => ({ ...r, invoices: +r.invoices, on_time: +r.on_time, same_day_late: +r.same_day_late, same_day_batch: +r.same_day_batch, late: +r.late, unknown: +r.unknown, sessions: +r.sessions, excused: +r.excused }));
    },
  });
  const sessions = useQuery({
    queryKey: ["entry-sessions"],
    queryFn: async () => {
      const { data, error } = await sb.rpc("amarsoft_entry_sessions", { p_branch: null, p_days: 45 });
      if (error) throw error;
      return (data ?? []) as Session[];
    },
  });
  const shown = (sessions.data ?? []).filter((s) => (branch === "all" || s.branch_code === branch) && (+s.late > 0 || +s.same_day > 1));

  return (
    <div className="space-y-3">
      <Card className="p-3 text-sm space-y-1">
        <p className="font-bold">الفواتير تتسجّل في أمارسوفت وقت البيع ولا بعدين؟</p>
        <p className="text-[12px] text-muted-foreground">
          لما الفرع يكتب الفاتورة على ورق ويستنّى اللي يسجّلها في المنظومة: <b>التاريخ</b> يقعد تاريخ الورقة،
          لكن <b>الوقت</b> يطلع وقت التسجيل. ولين تتسجّل، مبيعات اليوم تبان ناقصة والقطع تقعد «في المخزون» في أمارسوفت.
        </p>
        <p className="text-[12px] text-muted-foreground">
          <b>كيف نعرفوا؟</b> من سجل أمارسوفت: امتى انضافت الفاتورة وامتى انطبعت. <b className="text-emerald-700 dark:text-emerald-400">في وقتها</b> = تسجّلت
          يوم البيع (من ديسمبر 2026 الطباعة مش شرط — الطابعة توقف مرات). <b className="text-amber-700 dark:text-amber-400">نفس اليوم بعدين</b> = قبل ديسمبر بس:
          تسجّلت يوم البيع لكن ما انطبعتش. <b className="text-red-700 dark:text-red-400">في يوم بعده</b> = تاريخها قبل يوم تسجيلها.
          «أوقات البيع» تحسب «في وقتها» بس.
        </p>
        <p className="text-[12px] text-muted-foreground">
          <b className="text-sky-700 dark:text-sky-400">معفية</b> = المنظومة طاحت والإدارة وافقت — ما تنحسبش لا ليهم ولا عليهم. «بضاعة بلا كود» اللي توافق عليها تنحسب <b>في وقتها</b> (كتبوها في الورق لين جت الكودات).{" "}
          لو سجل أمارسوفت ما وصلش، ناخذوا وقت وصول الفاتورة لينا (توصل بعد ~9 دقايق من إدخالها — جرّبناها على 345 فاتورة وطابقت السجل كلها).
          <b>مش معروف</b> = لا سجل ولا وقت وصول (قبل ديسمبر بس) — ما تنحسبش لا ليهم ولا عليهم، والنسبة من الفواتير المعروفة بس.
        </p>
        <p className="text-[12px]">
          📴 المنظومة طاحت في فرع؟ الأيام اللي توافق عليها ما تنحسبش في «في وقتها» لا ليهم ولا عليهم —{" "}
          <Link to="/phone-sale?down=1" className="text-primary underline">التبليغات والأيام المقترحة</Link>.
        </p>
      </Card>

      <div className="grid grid-cols-2 gap-1.5">
        {(["week", "month"] as Period[]).map((p) => (
          <Button key={p} size="sm" variant={period === p ? "default" : "outline"} onClick={() => setPeriod(p)}>{periodLabel(p)}</Button>
        ))}
      </div>
      <MonthPicker value={period} onChange={setPeriod} allowYear />

      {lag.isLoading ? <div className="flex justify-center py-8"><Loader2 className="size-5 animate-spin text-primary" /></div>
        : lag.error ? <Card className="p-4 text-sm text-destructive">ما قدرناش نجيبو البيانات: {(lag.error as Error).message}</Card>
        : !lag.data?.length ? <Card className="p-4 text-center text-sm text-muted-foreground">ما فيش فواتير في الفترة هذي.</Card>
        : (
        <div className="space-y-2">
          {lag.data.map((r) => {
            const known = r.invoices - r.unknown - r.excused;
            const ok = pct(r.on_time, known);
            const tone = ok >= 80 ? "text-emerald-700 dark:text-emerald-400" : ok >= 50 ? "text-amber-700 dark:text-amber-400" : "text-red-700 dark:text-red-400";
            const seg = (n: number, cls: string) => n > 0 && <div className={cls} style={{ width: `${(n / r.invoices) * 100}%` }} />;
            return (
              <Card key={r.branch_code} className="p-3 space-y-2">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="font-bold">{branchLabel(r.branch_code)}</p>
                  <p className={`text-xl font-black tabular-nums ${tone}`}>{known ? `${ok}%` : "—"}<span className="text-xs font-normal text-muted-foreground"> في وقتها</span></p>
                </div>
                <div className="flex h-2.5 overflow-hidden rounded-full bg-muted">
                  {seg(r.on_time, "bg-emerald-500")}{seg(r.same_day_late, "bg-amber-400")}{seg(r.late, "bg-red-500")}{seg(r.excused, "bg-sky-500")}{seg(r.unknown, "bg-zinc-400")}
                </div>
                <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-[12px]">
                  <span><span className="inline-block size-2 rounded-full bg-emerald-500" /> في وقتها: <b>{r.on_time}</b></span>
                  <span><span className="inline-block size-2 rounded-full bg-red-500" /> في يوم بعده: <b>{r.late}</b></span>
                  <span><span className="inline-block size-2 rounded-full bg-amber-400" /> نفس اليوم بعدين: <b>{r.same_day_late}</b>{r.same_day_batch > 0 && <span className="text-muted-foreground"> ({r.same_day_batch} دفعة)</span>}</span>
                  {r.excused > 0 && <span><span className="inline-block size-2 rounded-full bg-sky-500" /> معفية: <b>{r.excused}</b></span>}
                  {r.unknown > 0 && <span><span className="inline-block size-2 rounded-full bg-zinc-400" /> مش معروف: <b>{r.unknown}</b></span>}
                </div>
                {logStale(r.log_last) && (
                  <p className="rounded-md bg-amber-500/10 p-2 text-[12px] text-amber-800 dark:text-amber-300">
                    ⚠️ سجل أمارسوفت ما وصلش من الفرع هذا من {formatTripoli(r.log_last)} (المزامنة الكاملة واقفة على السيرفر) — فواتيره تنحسب من وقت وصولها (مضبوطة)، لكن المخزون والزباين ما يتحدّثوش.
                  </p>
                )}
                {r.late + r.same_day_late > 0 && (
                  <p className="text-[12px] text-muted-foreground">
                    {r.late > 0 && <>في يوم بعده: متوسط <b>{r.avg_late_days}</b> يوم، أكبر تأخير <b>{r.max_late_days}</b> يوم · </>}
                    تسجّلوا في <b>{r.sessions}</b> جلسة{r.usual_hour != null && <>، عادةً حوالي الساعة <b>{hl(r.usual_hour)}</b></>}
                  </p>
                )}
                <p className="text-[11px] text-muted-foreground">
                  النسبة من {known} فاتورة معروفة{known < r.invoices && ` (من ${r.invoices})`} · آخر تسجيل: {formatTripoli(r.last_added_at)}
                </p>
                <BranchInvoices code={r.branch_code} from={from} to={to} />
              </Card>
            );
          })}
        </div>
      )}

      <Card className="p-3 space-y-2">
        <p className="font-bold">جلسات التسجيل المتأخر (آخر 45 يوم)</p>
        <p className="text-[11px] text-muted-foreground">كل جلسة = فواتير تسجّلت ورا بعض. تورّيك امتى تسجّلوا، كم فاتورة، ومن أي أيام كانوا.</p>
        <div className="flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
          <Button size="sm" className="h-7 shrink-0 text-xs" variant={branch === "all" ? "default" : "outline"} onClick={() => setBranch("all")}>كل الفروع</Button>
          {[...new Set((sessions.data ?? []).map((s) => s.branch_code))].sort().map((b) => (
            <Button key={b} size="sm" className="h-7 shrink-0 text-xs" variant={branch === b ? "default" : "outline"} onClick={() => setBranch(b)}>{branchLabel(b)}</Button>
          ))}
        </div>
        {sessions.isLoading ? <div className="flex justify-center py-4"><Loader2 className="size-5 animate-spin text-primary" /></div>
          : !shown.length ? <p className="py-3 text-center text-sm text-muted-foreground">ما فيش تسجيل متأخر.</p> : (
          <div className="max-h-[60vh] divide-y overflow-y-auto rounded-lg border">
            {shown.slice(0, 120).map((s) => (
              <div key={`${s.branch_code}-${s.started_at}`} className="p-2 text-sm">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-semibold">{branchLabel(s.branch_code)}</span>
                  <span className="shrink-0 text-[11px] text-muted-foreground">{formatTripoli(s.started_at)}{s.invoices > 1 && ` ← ${tm(s.ended_at)}`}</span>
                </div>
                <p className="text-[12px]">
                  <b>{s.invoices}</b> فاتورة{+s.late > 0 && +s.late < +s.invoices && ` (${s.late} من أيام قبل)`}{+s.same_day > 0 && ` · ${s.same_day} نفس اليوم من غير طباعة`} من{" "}
                  {s.from_date === s.to_date ? <b>{dm(s.from_date)}</b> : <><b>{dm(s.from_date)}</b> لـ <b>{dm(s.to_date)}</b></>}
                  {+s.max_late_days > 0 && <> · تأخير لين <b>{s.max_late_days}</b> يوم</>}{s.machine && <span className="text-muted-foreground"> · جهاز {s.machine}</span>}
                </p>
                <BranchInvoices code={s.branch_code} from={s.from_date} to={s.to_date} between={{ start: s.started_at, end: s.ended_at }} label="شوف فواتير الجلسة" />
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

/** «التفاصيل»: فواتير الفرع يوم يوم — حالة كل وحدة وسببها (مسكّرة، تتجاب لما تنفتح). */
function BranchInvoices({ code, from, to, between, label }: {
  code: string; from: string; to: string;
  /** جلسة: الفواتير اللي تسجّلت بين الوقتين بس. */
  between?: { start: string; end: string }; label?: string;
}) {
  const [open, setOpen] = useState(false);
  const q = useQuery({
    queryKey: ["entry-invoices", code, from, to, between?.start ?? ""],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await sb.rpc("amarsoft_entry_invoices", { p_branch: code, p_start: from, p_end: to });
      if (error) throw error;
      const rows = (data ?? []) as EntryInv[];
      if (!between) return rows;
      const [a, b] = [new Date(between.start).getTime() - 1000, new Date(between.end).getTime() + 1000];
      return rows.filter((r) => r.added_at && new Date(r.added_at).getTime() >= a && new Date(r.added_at).getTime() <= b);
    },
  });
  const days = new Map<string, EntryInv[]>();
  for (const r of q.data ?? []) days.set(r.invoice_date, [...(days.get(r.invoice_date) ?? []), r]);
  const why = (r: EntryInv) => {
    const batch = (r.run_size ?? 0) >= 3 ? ` — مع ${r.run_size! - 1} فواتير ثانية ورا بعض (غالباً من الورق)` : "";
    switch (r.status) {
      case "on_time": if (r.excuse === "nocode_auto") return "القطعة تكوّدت بعد البيع (انباعت قبل الباركود) — تنحسب في وقتها وحدها";
        if (r.excuse === "nocode") return "بضاعة بلا كود — وافقت عليها، تنحسب في وقتها";
        return r.from_arrival ? `وصلت يومها ${r.added_at ? tm(r.added_at) : ""} (من وقت وصولها — سجل أمارسوفت ما وصلش)` : `تسجّلت يومها ${r.added_at ? tm(r.added_at) : ""}`;
      case "same_day": return `تسجّلت يومها ${r.added_at ? tm(r.added_at) : ""} لكن ما انطبعتش${batch}`;
      case "late": return `تسجّلت بعد ${r.late_days} يوم (${formatTripoli(r.added_at)})${r.from_arrival ? " — من وقت وصولها" : batch}`;
      case "excused": return `${EXCUSE[r.excuse ?? "down"] ?? "معفية"} — وافقت عليها، ما تنحسبش`;
      default: return "سجل أمارسوفت ما وصلش — ما نعرفوش امتى تسجّلت، ما تنحسبش";
    }
  };
  return (
    <div>
      <Button size="sm" variant="ghost" className="h-7 px-2 text-xs text-primary" onClick={() => setOpen((v) => !v)}>
        {open ? "سكّر التفاصيل" : label ?? "التفاصيل: كل فاتورة وسببها"}
      </Button>
      {open && (q.isLoading ? <div className="flex justify-center py-3"><Loader2 className="size-4 animate-spin text-primary" /></div>
        : q.error ? <p className="text-xs text-destructive">{(q.error as Error).message}</p>
        : !days.size ? <p className="text-xs text-muted-foreground">ما فيش فواتير.</p> : (
        <div className="mt-1 max-h-[60vh] space-y-2 overflow-y-auto">
          {[...days].map(([d, list]) => {
            const bad = list.filter((r) => r.status === "late" || r.status === "same_day").length;
            return (
              <div key={d} className="rounded-lg border p-2">
                <div className="flex items-baseline justify-between gap-2 text-[12px]">
                  <b>{dm(d)}</b>
                  <span className="text-muted-foreground">{list.length} فاتورة{bad > 0 && <span className="text-red-700 dark:text-red-400"> · {bad} متأخرة</span>}</span>
                </div>
                {bad >= 2 && (
                  <p className="text-[11px] text-muted-foreground">
                    المنظومة طاحت يومها ولا بضاعة بلا كود؟ المشرف يبلّغ من{" "}
                    <Link to="/phone-sale?down=1" className="text-primary underline">«بيع من التلفون»</Link> وانت توافق.
                  </p>
                )}
                <div className="mt-1 divide-y">
                  {list.map((r) => (
                    <div key={r.invoice_no} className="py-1 text-[12px]">
                      <div className="flex items-center justify-between gap-2">
                        <span>فاتورة <b>{r.invoice_no}</b> · {dm(r.invoice_date)}{r.invoice_time ? ` ${r.invoice_time.slice(0, 5)}` : ""} · {r.salesman}</span>
                        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] ${ST[r.status].cls}`}>{ST[r.status].label}</span>
                      </div>
                      <p className="text-[11px]">
                        {r.customer ?? "بلا اسم زبون"}{r.grams != null && ` · ${Number(r.grams).toLocaleString("en-US")} جم`}{r.value_ld != null && ` · ${Number(r.value_ld).toLocaleString("en-US")} د.ل`}
                      </p>
                      <p className="text-[11px] text-muted-foreground">{why(r)}</p>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

/** سطر فوق «اليوم»: الفروع اللي أغلب فواتيرها تتسجّل بعدين — مبيعاتهم اليوم تبان ناقصة. */
export function LateEntryNote() {
  const today = periodDays("today").to;
  const q = useQuery({
    queryKey: ["entry-lag-note", today],
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const from = new Date(`${today}T12:00:00Z`); from.setUTCDate(from.getUTCDate() - 30);
      const { data, error } = await sb.rpc("amarsoft_entry_lag", { p_start: from.toISOString().slice(0, 10), p_end: today });
      if (error) throw error;
      // من المعروفة بس (بلا «مش معروف» و«معفية»).
      const kn = (r: Lag) => +r.invoices - +r.unknown - +r.excused;
      return ((data ?? []) as Lag[]).filter((r) => kn(r) >= 10 && (kn(r) - +r.on_time) / kn(r) > 0.3);
    },
  });
  if (!q.data?.length) return null;
  return (
    <Card className="mb-2 p-2.5 text-[12px] border-amber-300 bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
      مبيعات اليوم ناقصة في{" "}
      {q.data.map((r, i) => <span key={r.branch_code}>{i > 0 && "، "}<b>{branchLabel(r.branch_code)}</b> ({Math.round(((+r.invoices - +r.unknown - +r.excused - +r.on_time) / (+r.invoices - +r.unknown - +r.excused)) * 100)}% تتسجّل بعدين)</span>)}
      : يكتبوا على ورق ويسجّلوا في أمارسوفت بعد ما يمشي الزبون.{" "}
      <Link to="/shops?tab=entry" className="underline">التفاصيل</Link>
    </Card>
  );
}

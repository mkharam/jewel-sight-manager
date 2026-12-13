// تقييم سراج (الزيارة): يدور بين الفروع، فيقيّم أي موظف في أي فرع — اليوم، ولا أمس لو فاته.
// للإدارة بس (سراج حسابه إدارة). في الفرع اللي هو مشرفه (ديسمبر 2026: القادسية، غازي مريض) تقييمه ينحسب برضو تقييم
// المشرف اليومي — visit_eval_submit يسجّله by_manager. رابطه بروحه (/visit-eval) يتبعت لسراج، ونفسه في «التقييم ← تسجيل ← تقييم سراج».
// لحاله: جدول visit_evaluations، ما يدخلش في درجة التقييم ولا الجوايز. نفس الـ12 بند متاع المشرف.
// تحت: «تفاصيل أكثر» — متوسط كل موظف في الشهر من الزيارات (مسكّر، يتفتح بالضغط). نفسها في لوحة التقييم.
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ChevronDown, ClipboardCheck, Copy, Loader2, UserCheck, UserX } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/useAuth";
import { businessToday } from "@/lib/dates";
import { ABSENCE_REASONS, EMPLOYEE_CRITERIA, SCALE, addDaysYmd, db, dayLabel, grade, monthLabel, monthStart, type EvalStaff } from "@/lib/evaluation";

export type VisitEval = {
  id: string; day: string; evaluator: string; subject_id: string; scores: Record<string, number>; overall: number | null;
  strengths: string | null; improvements: string | null; notes: string | null; absent: boolean; absence_reason: string | null;
};
type Entry = { scores: Record<string, number>; strengths: string; improvements: string; notes: string; absent: boolean; reason: string };
const blank = (): Entry => ({ scores: {}, strengths: "", improvements: "", notes: "", absent: false, reason: "" });
const f1 = (v: number | null | undefined) => (v == null ? "—" : v.toFixed(1));

/** الصفحة بروحها (الرابط اللي يتبعت لسراج). */
export default function VisitEval() {
  const { roles, rolesLoading } = useAuth();
  if (rolesLoading) return <div className="flex justify-center py-16"><Loader2 className="size-6 animate-spin text-primary" /></div>;
  if (!roles.includes("admin")) return <Card className="max-w-md mx-auto p-6 text-center text-muted-foreground">هذي الصفحة للإدارة وسراج بس.</Card>;
  return (
    <div className="max-w-2xl mx-auto space-y-4">
      <div className="hub-title">
        <h1 className="text-2xl font-bold flex items-center gap-2"><ClipboardCheck className="size-7 text-primary" />تقييم سراج</h1>
        <p className="text-sm text-muted-foreground">قيّم أي موظف في أي فرع تكون فيه — اليوم، ولا أمس لو فاتك. لحاله، ما يدخلش في درجة المشرف ولا الجوايز.</p>
      </div>
      <VisitEvalForm />
    </div>
  );
}

/** الاستمارة — في الصفحة بروحها وفي «التقييم ← تسجيل». للإدارة بس (اللي يناديها يشيّك). */
export function VisitEvalForm() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const today = businessToday();
  const yesterday = addDaysYmd(today, -1);
  const [day, setDay] = useState(today);
  const [branch, setBranch] = useState<string>("all");
  const [open, setOpen] = useState<string | null>(null);
  const [entries, setEntries] = useState<Record<string, Entry>>({});

  const from = [monthStart(today), yesterday].sort()[0];
  const { data, isLoading } = useQuery({
    queryKey: ["visit-eval", from],
    enabled: !!user,
    queryFn: async () => {
      const [staff, evals] = await Promise.all([
        db.from("eval_staff").select("id, name, role, branch_id, active, branch:branches(name)").eq("active", true).eq("role", "employee").order("name"),
        db.from("visit_evaluations").select("*").gte("day", from).order("day"),
      ]);
      if (staff.error) throw staff.error;
      if (evals.error) throw evals.error;
      return {
        staff: ((staff.data ?? []) as (EvalStaff & { branch: { name: string } | null })[]).map((s) => ({ ...s, branch_name: s.branch?.name ?? null })),
        evals: (evals.data ?? []) as VisitEval[],
      };
    },
  });

  // الفروع اللي هو مشرفها (eval_staff بنفس حسابه): تقييمه فيها ينحسب تقييم المشرف اليومي (السيرفر يسجّله).
  const { data: ownBranches = [] } = useQuery({
    queryKey: ["visit-eval-own", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data } = await db.from("eval_staff").select("branch_id").eq("profile_id", user!.id).eq("role", "manager").eq("active", true);
      return ((data ?? []) as { branch_id: string | null }[]).map((x) => x.branch_id).filter(Boolean) as string[];
    },
  });
  const mine = useMemo(() => (data?.evals ?? []).filter((e) => e.evaluator === user?.id), [data, user?.id]);
  const onDay = useMemo(() => new Map(mine.filter((e) => e.day === day).map((e) => [e.subject_id, e])), [mine, day]);
  const doneOn = (d: string) => mine.filter((e) => e.day === d).length;
  const branches = useMemo(() => [...new Set((data?.staff ?? []).map((s) => s.branch_name ?? "بدون فرع"))].sort(), [data]);
  const shown = (data?.staff ?? []).filter((s) => branch === "all" || (s.branch_name ?? "بدون فرع") === branch);
  const groups = useMemo(() => {
    const m = new Map<string, EvalStaff[]>();
    for (const s of shown) { const k = s.branch_name ?? "بدون فرع"; m.set(k, [...(m.get(k) ?? []), s]); }
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [shown]);

  const key = (id: string) => `${day}|${id}`;
  const entry = (id: string): Entry => {
    if (entries[key(id)]) return entries[key(id)];
    const e = onDay.get(id);
    return e ? { scores: { ...e.scores }, strengths: e.strengths ?? "", improvements: e.improvements ?? "", notes: e.notes ?? "", absent: e.absent, reason: e.absence_reason ?? "" } : blank();
  };
  const setEntry = (id: string, patch: Partial<Entry>) => setEntries((s) => ({ ...s, [key(id)]: { ...entry(id), ...patch } }));
  // آخر تقييم زيارة ليه (قبل اليوم المختار) — لزر «نفس آخر تقييم».
  const lastOf = (id: string) => [...mine].reverse().find((e) => e.subject_id === id && e.day < day && !e.absent);

  const save = useMutation({
    mutationFn: async (s: EvalStaff) => {
      const e = entry(s.id);
      const { error } = await db.rpc("visit_eval_submit", {
        p: e.absent
          ? { day, subject_id: s.id, absent: true, absence_reason: e.reason.trim() }
          : { day, subject_id: s.id, scores: e.scores, strengths: e.strengths, improvements: e.improvements, notes: e.notes },
      });
      if (error) throw error;
      return s;
    },
    onSuccess: (s) => {
      toast.success(`اتسجّل تقييم ${s.name} — ${dayLabel(day, today)}`);
      setEntries((x) => { const y = { ...x }; delete y[key(s.id)]; return y; });
      setOpen(null);
      qc.invalidateQueries({ queryKey: ["visit-eval"] });
    },
    onError: (e) => toast.error((e as Error).message),
  });

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2">
        {[today, yesterday].map((d) => (
          <Button key={d} variant={day === d ? "default" : "outline"} className="h-12 text-base font-bold" onClick={() => { setDay(d); setOpen(null); }}>
            {dayLabel(d, today)}<span className="text-xs font-normal opacity-80">({doneOn(d)} قيّمتهم)</span>
          </Button>
        ))}
      </div>

      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
        {["all", ...branches].map((b) => (
          <Button key={b} size="sm" variant={branch === b ? "default" : "outline"} className="shrink-0" onClick={() => setBranch(b)}>{b === "all" ? "كل الفروع" : b}</Button>
        ))}
      </div>

      {isLoading || !data ? (
        <div className="flex justify-center py-16"><Loader2 className="size-6 animate-spin text-primary" /></div>
      ) : groups.map(([b, list]) => (
        <div key={b} className="space-y-2">
          <p className="text-sm font-semibold text-muted-foreground">{b} · {list.filter((s) => onDay.has(s.id)).length}/{list.length}</p>
          {list[0]?.branch_id && ownBranches.includes(list[0].branch_id) && (
            <p className="rounded-lg bg-primary/10 p-2 text-xs leading-relaxed">👔 انت مشرف الفرع هذا: تقييمك هنا ينحسب تقييم المشرف اليومي (يدخل في درجتهم).</p>
          )}
          {list.map((s) => {
            const done = onDay.get(s.id);
            const isOpen = open === s.id;
            const e = entry(s.id);
            const answered = EMPLOYEE_CRITERIA.filter((c) => e.scores[c.key]).length;
            const ready = e.absent ? !!e.reason.trim() : answered === EMPLOYEE_CRITERIA.length;
            const last = lastOf(s.id);
            return (
              <Card key={s.id} className="overflow-hidden">
                <button className="w-full flex items-center justify-between gap-2 p-3 text-right" onClick={() => setOpen(isOpen ? null : s.id)}>
                  <span className="font-bold">{done && <CheckCircle2 className="ml-1 inline size-4 text-emerald-600" />}{s.name}</span>
                  <span className="flex items-center gap-2 text-xs">
                    {done?.absent ? <span className="rounded-full bg-destructive/15 px-2 py-0.5 font-bold text-destructive">غايب</span>
                      : done ? <span className={`font-bold ${grade(done.overall).text}`}>{f1(done.overall)}</span>
                      : <span className="text-muted-foreground">ما تقيّمش</span>}
                    <ChevronDown className={`size-4 transition-transform ${isOpen ? "rotate-180" : ""}`} />
                  </span>
                </button>
                {isOpen && (
                  <div className="px-3 pb-3 space-y-3">
                    <div className="grid grid-cols-2 gap-1.5">
                      <Button size="sm" variant={e.absent ? "outline" : "default"} onClick={() => setEntry(s.id, { absent: false })}><UserCheck className="size-4" />حاضر — قيّمه</Button>
                      <Button size="sm" variant={e.absent ? "destructive" : "outline"} onClick={() => setEntry(s.id, { absent: true })}><UserX className="size-4" />غايب</Button>
                    </div>
                    {e.absent ? (
                      <div className="space-y-2">
                        <div className="flex flex-wrap gap-1.5">
                          {ABSENCE_REASONS.map((r) => <Button key={r} size="sm" variant={e.reason === r ? "default" : "outline"} onClick={() => setEntry(s.id, { reason: r })}>{r}</Button>)}
                        </div>
                        <Textarea placeholder="ولا اكتب السبب" rows={2} value={(ABSENCE_REASONS as readonly string[]).includes(e.reason) ? "" : e.reason}
                          onChange={(ev) => setEntry(s.id, { reason: ev.target.value })} />
                      </div>
                    ) : (<>
                      {answered === 0 && last && (
                        <Button size="sm" variant="outline" className="w-full" onClick={() => setEntry(s.id, { scores: { ...last.scores } })}>
                          <Copy className="size-4" />نفس آخر تقييم ({dayLabel(last.day, today)}) — بدّل بس اللي تغيّر
                        </Button>
                      )}
                      {EMPLOYEE_CRITERIA.map((c) => (
                        <div key={c.key}>
                          <p className="text-sm font-semibold mb-1">{c.label}</p>
                          <div className="grid grid-cols-5 gap-1">
                            {SCALE.map((x) => {
                              const on = e.scores[c.key] === x.v;
                              return (
                                <button key={x.v} onClick={() => setEntry(s.id, { scores: { ...e.scores, [c.key]: x.v } })}
                                  className={`rounded-lg py-1.5 flex flex-col items-center border ${on ? `${x.cls} text-white border-transparent` : "bg-card border-border"}`}>
                                  <span className="text-base font-bold leading-none">{x.v}</span>
                                  <span className="text-[9px] leading-tight mt-0.5">{x.label}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                      <Textarea placeholder="نقاط القوة" rows={2} value={e.strengths} onChange={(ev) => setEntry(s.id, { strengths: ev.target.value })} />
                      <Textarea placeholder="شن يحتاج يتحسّن" rows={2} value={e.improvements} onChange={(ev) => setEntry(s.id, { improvements: ev.target.value })} />
                      <Textarea placeholder="ملاحظات (اختياري)" rows={2} value={e.notes} onChange={(ev) => setEntry(s.id, { notes: ev.target.value })} />
                    </>)}
                    <Button className="w-full h-12 text-base" disabled={!ready || save.isPending} onClick={() => save.mutate(s)}>
                      {save.isPending ? <Loader2 className="size-5 animate-spin" />
                        : !ready ? (e.absent ? "اكتب سبب الغياب" : `كمّل البنود (${answered}/${EMPLOYEE_CRITERIA.length})`)
                        : done ? `عدّل تقييم ${dayLabel(day, today)}` : `سجّل تقييم ${dayLabel(day, today)}`}
                    </Button>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      ))}

      {data && <VisitMonthCard staff={data.staff} month={monthStart(today)} />}
    </div>
  );
}

/** متوسط كل موظف في الشهر من تقييمات الزيارة — مسكّر، يتفتح بالضغط. */
export function VisitMonthCard({ staff, month }: { staff: EvalStaff[]; month: string }) {
  const [show, setShow] = useState(false);
  const { data: evals = [], isLoading } = useQuery({
    queryKey: ["visit-eval", "month", month],
    enabled: show,
    queryFn: async () => {
      const next = addDaysYmd(`${month.slice(0, 7)}-28`, 5).slice(0, 7) + "-01";
      const { data, error } = await db.from("visit_evaluations").select("subject_id, overall, absent").gte("day", month).lt("day", next);
      if (error) throw error;
      return (data ?? []) as Pick<VisitEval, "subject_id" | "overall" | "absent">[];
    },
  });
  const rows = staff.map((s) => {
    const es = evals.filter((e) => e.subject_id === s.id);
    const scored = es.filter((e) => !e.absent && e.overall != null);
    return { s, n: scored.length, absent: es.filter((e) => e.absent).length,
      avg: scored.length ? scored.reduce((a, e) => a + Number(e.overall), 0) / scored.length : null };
  }).filter((r) => r.n || r.absent).sort((a, b) => (b.avg ?? -1) - (a.avg ?? -1));
  return (
    <Card className="overflow-hidden">
      <button className="w-full flex items-center justify-between p-3 text-right" onClick={() => setShow(!show)}>
        <span className="font-bold">تفاصيل أكثر: تقييم سراج في {monthLabel(month)}</span>
        <span className="flex items-center gap-2 text-xs text-muted-foreground">{rows.length} موظف<ChevronDown className={`size-4 transition-transform ${show ? "rotate-180" : ""}`} /></span>
      </button>
      {show && (
        <div className="px-3 pb-3">
          {isLoading ? <Loader2 className="mx-auto size-5 animate-spin text-primary" /> : !rows.length ? <p className="text-sm text-muted-foreground">ما فيش تقييمات من سراج في الشهر هذا لين توا.</p> : (
            <table className="w-full text-sm">
              <thead><tr className="text-xs text-muted-foreground"><th className="text-right font-normal py-1">الموظف</th><th className="font-normal">المتوسط</th><th className="font-normal">مرات</th><th className="font-normal">غياب</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.s.id} className="border-t">
                    <td className="py-1.5">{r.s.name}<span className="block text-[11px] text-muted-foreground">{r.s.branch_name ?? ""}</span></td>
                    <td className={`text-center font-bold ${grade(r.avg).text}`}>{f1(r.avg)}</td>
                    <td className="text-center">{r.n}</td>
                    <td className="text-center">{r.absent || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </Card>
  );
}

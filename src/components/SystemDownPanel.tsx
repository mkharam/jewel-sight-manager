// «المنظومة طاحت»: أمارسوفت يفصل في بعض الفروع، فيكتبوا الفواتير في الورق ويدخّلوها بعدين.
// المشرف (مشرف فرع ولا مشرف عام) يختار من فواتير فرعه اللي فيها شك (آخر 7 أيام) والإدارة توافق ولا ترفض.
// الموظف ما يشوفش التبليغ حالياً (المالك: «خليها للمشرف بس»).
// الموافق عليه: الفواتير المختارة بس (entry_outages.invoices؛ فاضية = اليوم كامل، تبليغ الإدارة) ما تنحسبش في «في وقتها» لا ليهم ولا عليهم (بالتاريخ، لأن وقت أمارسوفت وقت الإدخال).
// مكانه: صفحة «بيع من التلفون» (نفس المشكلة — البيع لما أمارسوفت مش متاح). الإدارة تشوف برضو أيام مقترحة وحدها: فواتير دخلت بعد يومها ولا مع بعض دفعة. القاعدة: entry_outage_* و _amarsoft_entry.
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { Check, ChevronDown, Loader2, WifiOff, X } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { useAuth } from "@/hooks/useAuth";
import { businessToday } from "@/lib/dates";
import { addDaysYmd, db, dayLabel } from "@/lib/evaluation";
import { BRANCH_NAMES, formatTripoli } from "@/lib/amarsoft";

type Outage = { branch_code: string; day: string; note: string | null; status: "pending" | "approved" | "rejected"; source: string; invoices: string[] | null };
type Suspect = { branch_code: string; day: string; trn_no: string; invoice_time: string | null; added_at: string; salesman: string; late: boolean; status: Outage["status"] | null; picked: boolean };
type Day = { branch_code: string; day: string; invoices: number; late: number; batched: number; status: Outage["status"] | null; source: string | null; note: string | null; picked: number | null };

const STATUS: Record<Outage["status"], { label: string; cls: string }> = {
  pending: { label: "تستنى الإدارة", cls: "bg-amber-500/15 text-amber-700 dark:text-amber-400" },
  approved: { label: "موافق عليه ✓", cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" },
  rejected: { label: "مرفوض", cls: "bg-destructive/15 text-destructive" },
};
const errText = (e: unknown) => (e as { message?: string })?.message ?? "صار خطأ";

/** في صفحة «بيع من التلفون» (مسكّر، يتفتح بالضغط؛ ?down=1 يفتحه). */
export default function SystemDownPanel() {
  const { roles } = useAuth();
  const isAdmin = roles.includes("admin");
  const canReport = isAdmin || roles.includes("manager") || roles.includes("supervisor");
  const [params] = useSearchParams();
  const [open, setOpen] = useState(params.has("down"));
  if (!canReport) return null;
  return (
    <Card className="p-3 space-y-3 border-amber-500/40">
      <button type="button" className="flex w-full items-center justify-between gap-2 text-start" onClick={() => setOpen((v) => !v)}>
        <span className="flex items-center gap-2 font-semibold"><WifiOff className="size-5 text-amber-600" />المنظومة طاحت؟</span>
        <ChevronDown className={`size-4 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <>
          <p className="text-sm text-muted-foreground">
            لو أمارسوفت فصل وكتبتوا فواتير في الورق، علّمهم تحت. لما الإدارة توافق، الفواتير هذي بس ما تنحسبش في «في وقتها» — لا ليكم ولا عليكم.
          </p>
          <ReportCard isAdmin={isAdmin} />
          {isAdmin ? <AdminReview /> : <MyBranch />}
        </>
      )}
    </Card>
  );
}

function ReportCard({ isAdmin }: { isAdmin: boolean }) {
  return isAdmin ? <AdminReport /> : <SupervisorReport />;
}

/** الإدارة: تبلّغ على يوم كامل لأي فرع (يتسجّل موافق عليه). */
function AdminReport() {
  const qc = useQueryClient();
  const today = businessToday();
  const days = Array.from({ length: 14 }, (_, i) => addDaysYmd(today, -i));
  const [day, setDay] = useState(today);
  const [note, setNote] = useState("");
  const [branch, setBranch] = useState("03");
  const send = useMutation({
    mutationFn: async () => {
      const { error } = await db.rpc("entry_outage_report", { p_day: day, p_note: note || null, p_branch: branch });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("تسجّل وموافق عليه");
      setNote("");
      qc.invalidateQueries({ queryKey: ["entry-outages"] });
    },
    onError: (e) => toast.error(errText(e)),
  });
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {["01", "02", "03", "05"].map((c) => (
          <Button key={c} size="sm" variant={branch === c ? "default" : "outline"} onClick={() => setBranch(c)}>{BRANCH_NAMES[c]}</Button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        {days.map((d) => (
          <Button key={d} size="sm" variant={day === d ? "default" : "outline"} onClick={() => setDay(d)}>
            {dayLabel(d, today)}
          </Button>
        ))}
      </div>
      <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="ملاحظة (اختياري)" rows={2} maxLength={300} />
      <Button className="w-full" disabled={send.isPending} onClick={() => send.mutate()}>
        {send.isPending ? <Loader2 className="size-4 animate-spin" /> : <WifiOff className="size-4" />}
        المنظومة طاحت — {dayLabel(day, today)} (اليوم كامل)
      </Button>
    </div>
  );
}

/**
 * المشرف: فواتير فرعه آخر 7 أيام اللي فيها شك (دخلت بعد يومها ولا دفعة)، يختار منها اللي فعلاً تسجّلت في
 * الورق — بس هذي ما تنحسبش في «في وقتها»، والباقي يقعد ينحسب عادي (المالك: اليوم كامل ظلم).
 */
function SupervisorReport() {
  const qc = useQueryClient();
  const today = businessToday();
  const [note, setNote] = useState("");
  // المختارة: من التبليغ اللي يستنى (picked) لين يبدّلها.
  const [sel, setSel] = useState<Set<string> | null>(null);
  const q = useQuery({
    queryKey: ["entry-outages", "suspects", today],
    queryFn: async () => {
      const { data, error } = await db.rpc("entry_outage_suspects", { p_from: addDaysYmd(today, -7), p_to: today });
      if (error) throw error;
      return (data ?? []) as Suspect[];
    },
  });
  const rows = q.data ?? [];
  const key = (r: Suspect) => `${r.day}|${r.trn_no}`;
  const open = (r: Suspect) => r.status == null || r.status === "pending";
  const picked = sel ?? new Set(rows.filter((r) => r.picked && open(r)).map(key));
  const toggle = (ks: string[], on: boolean) => {
    const next = new Set(picked);
    ks.forEach((k) => (on ? next.add(k) : next.delete(k)));
    setSel(next);
  };
  const send = useMutation({
    mutationFn: async () => {
      const byDay = new Map<string, string[]>();
      for (const k of picked) {
        const [d, n] = k.split("|");
        byDay.set(d, [...(byDay.get(d) ?? []), n]);
      }
      for (const [d, inv] of byDay) {
        const { error } = await db.rpc("entry_outage_report", { p_day: d, p_note: note || null, p_invoices: inv });
        if (error) throw error;
      }
      return picked.size;
    },
    onSuccess: (n) => {
      toast.success(`وصل التبليغ على ${n} فاتورة — يستنى موافقة الإدارة`);
      setNote("");
      setSel(null);
      qc.invalidateQueries({ queryKey: ["entry-outages"] });
    },
    onError: (e) => toast.error(errText(e)),
  });

  if (q.isLoading) return <Loader2 className="size-5 animate-spin mx-auto text-primary" />;
  if (q.error) return <p className="text-sm text-destructive">{errText(q.error)}</p>;
  const byDay = new Map<string, Suspect[]>();
  for (const r of rows) byDay.set(r.day, [...(byDay.get(r.day) ?? []), r]);
  return (
    <div className="space-y-3">
      <MyBranchName />
      {!byDay.size ? (
        <p className="text-sm text-muted-foreground">ما فيش فواتير فيها شك آخر أسبوع — كلها دخلت في وقتها.</p>
      ) : (
        <div className="rounded-lg border border-amber-500/40 p-3 space-y-2">
          <h2 className="font-semibold">فواتير فيها شك ({rows.length})</h2>
          <p className="text-xs text-muted-foreground">
            دخلت في أمارسوفت بعد يومها، ولا برشا مع بعض دفعة وحدة. علّم بس اللي فعلاً تكتبت في الورق لما المنظومة طاحت — هذي بس ما تنحسبش، والباقي ينحسب عادي.
          </p>
          {[...byDay].map(([d, list]) => {
            const editable = list.filter(open);
            const allOn = editable.length > 0 && editable.every((r) => picked.has(key(r)));
            return (
              <div key={d} className="rounded-md border p-2 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">{dayLabel(d, today)} — {list.length} فاتورة</span>
                  {list[0].status && list[0].status !== "pending"
                    ? <span className={`rounded-full px-2 py-0.5 text-xs whitespace-nowrap ${STATUS[list[0].status].cls}`}>{STATUS[list[0].status].label}</span>
                    : <Button size="sm" variant="ghost" onClick={() => toggle(editable.map(key), !allOn)}>{allOn ? "شيل الكل" : "اختار الكل"}</Button>}
                </div>
                {list.map((r) => (
                  <label key={r.trn_no} className={`flex items-start gap-2 text-xs ${open(r) ? "cursor-pointer" : "opacity-70"}`}>
                    <Checkbox className="mt-0.5" disabled={!open(r)} checked={open(r) ? picked.has(key(r)) : r.picked}
                      onCheckedChange={(v) => toggle([key(r)], v === true)} />
                    <span>
                      <span className="font-medium text-foreground">فاتورة {r.trn_no}</span>
                      {r.invoice_time ? ` (${r.invoice_time.slice(0, 5)})` : ""} · {r.salesman} · دخلت {formatTripoli(r.added_at)} ·{" "}
                      <span className="text-amber-700 dark:text-amber-400">{r.late ? "بعد يومها" : "دفعة"}</span>
                    </span>
                  </label>
                ))}
              </div>
            );
          })}
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="ملاحظة (اختياري): من الساعة كم لكم، شن صار…" rows={2} maxLength={300} />
          <Button className="w-full" disabled={send.isPending || picked.size === 0} onClick={() => send.mutate()}>
            {send.isPending ? <Loader2 className="size-4 animate-spin" /> : <WifiOff className="size-4" />}
            {picked.size ? `المنظومة طاحت — بلّغ على ${picked.size} فاتورة` : "علّم الفواتير الأول"}
          </Button>
        </div>
      )}
    </div>
  );
}

/** المشرف: فرع حسابه — التبليغ يمشي عليه وحده. */
function MyBranchName() {
  const { profile } = useAuth();
  const branchId = profile?.branch_id ?? null;
  const { data: name } = useQuery({
    queryKey: ["branch-name", branchId],
    enabled: !!branchId,
    staleTime: Infinity,
    queryFn: async () => {
      const { data, error } = await db.from("branches").select("name").eq("id", branchId).maybeSingle();
      if (error) throw error;
      return (data?.name as string | undefined) ?? null;
    },
  });
  if (!branchId) return <p className="text-sm text-destructive">حسابك مش مربوط بفرع — اسأل الإدارة.</p>;
  return <p className="text-sm">فرعك: <span className="font-semibold">{name ?? "…"}</span></p>;
}

/** المشرف: تبليغات فرعه آخر 30 يوم. */
function MyBranch() {
  const from = addDaysYmd(businessToday(), -30);
  const q = useQuery({
    queryKey: ["entry-outages", "mine", from],
    queryFn: async () => {
      const { data, error } = await db.from("entry_outages").select("branch_code, day, note, status, source, invoices").gte("day", from).order("day", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Outage[];
    },
  });
  if (q.isLoading) return <Loader2 className="size-5 animate-spin mx-auto text-primary" />;
  if (!q.data?.length) return <p className="text-sm text-muted-foreground text-center">ما فيش تبليغات آخر شهر.</p>;
  return (
    <div className="rounded-lg border p-3 space-y-2">
      <h2 className="font-semibold">تبليغات فرعك</h2>
      {q.data.map((o) => (
        <div key={o.branch_code + o.day} className="flex items-center justify-between gap-2 text-sm border-b last:border-0 py-1.5">
          <span>{dayLabel(o.day, businessToday())} — {o.invoices ? `${o.invoices.length} فاتورة` : "اليوم كامل"}{o.note ? <span className="text-muted-foreground"> — {o.note}</span> : null}</span>
          <span className={`rounded-full px-2 py-0.5 text-xs whitespace-nowrap ${STATUS[o.status].cls}`}>{STATUS[o.status].label}</span>
        </div>
      ))}
    </div>
  );
}

/** الإدارة: التبليغات + الأيام المقترحة وحدها، آخر 30 يوم. */
function AdminReview() {
  const qc = useQueryClient();
  const to = businessToday();
  const from = addDaysYmd(to, -30);
  const q = useQuery({
    queryKey: ["entry-outages", "days", from, to],
    queryFn: async () => {
      const { data, error } = await db.rpc("entry_outage_days", { p_from: from, p_to: to });
      if (error) throw error;
      return (data ?? []) as Day[];
    },
  });
  const decide = useMutation({
    mutationFn: async (v: { branch: string; day: string; ok: boolean }) => {
      const { error } = await db.rpc("entry_outage_decide", { p_branch: v.branch, p_day: v.day, p_approve: v.ok });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["entry-outages"] }),
    onError: (e) => toast.error(errText(e)),
  });
  if (q.isLoading) return <Loader2 className="size-5 animate-spin mx-auto text-primary" />;
  if (q.error) return <p className="text-sm text-destructive text-center">{errText(q.error)}</p>;
  const rows = q.data ?? [];
  const open = rows.filter((r) => r.status == null || r.status === "pending");
  const done = rows.filter((r) => r.status === "approved" || r.status === "rejected");
  const Row = ({ r }: { r: Day }) => (
    <div className="border-b last:border-0 py-2 space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="font-medium">{BRANCH_NAMES[r.branch_code] ?? r.branch_code} — {dayLabel(r.day, businessToday())}</span>
        {r.status && <span className={`rounded-full px-2 py-0.5 text-xs whitespace-nowrap ${STATUS[r.status].cls}`}>{r.source === "report" && r.status === "pending" ? "بلّغوا" : STATUS[r.status].label}</span>}
      </div>
      <p className="text-xs text-muted-foreground">
        {r.invoices} فاتورة: {r.late > 0 && `${r.late} دخلت بعد يومها`}{r.late > 0 && r.batched > 0 && " · "}{r.batched > 0 && `${r.batched} دخلت مع بعض دفعة`}
        {r.late === 0 && r.batched === 0 && "كلها دخلت في وقتها"}
        {r.status && <> · {r.picked != null ? `ما تنحسبش: ${r.picked} فاتورة بس` : "ما ينحسبش: اليوم كامل"}</>}
        {r.note && <> — «{r.note}»</>}
      </p>
      <div className="flex gap-2">
        <Button size="sm" variant={r.status === "approved" ? "default" : "outline"} disabled={decide.isPending} onClick={() => decide.mutate({ branch: r.branch_code, day: r.day, ok: true })}>
          <Check className="size-4" />طاحت فعلاً — {r.picked != null || !r.status ? "المختارة ما تنحسبش" : "ما تنحسبش"}
        </Button>
        <Button size="sm" variant={r.status === "rejected" ? "destructive" : "outline"} disabled={decide.isPending} onClick={() => decide.mutate({ branch: r.branch_code, day: r.day, ok: false })}>
          <X className="size-4" />لا، تنحسب
        </Button>
      </div>
    </div>
  );
  return (
    <>
      <div className="rounded-lg border p-3">
        <h2 className="font-semibold">تستنى قرارك ({open.length})</h2>
        <p className="text-xs text-muted-foreground mb-1">التبليغات، وأيام يبان فيها المنظومة طاحت (فواتير دخلت بعد يومها ولا مع بعض دفعة).</p>
        {open.length ? open.map((r) => <Row key={r.branch_code + r.day} r={r} />) : <p className="text-sm text-muted-foreground py-2">ما فيش حاجة ✓</p>}
      </div>
      {done.length > 0 && (
        <div className="rounded-lg border p-3">
          <h2 className="font-semibold">اللي قررت فيه</h2>
          {done.map((r) => <Row key={r.branch_code + r.day} r={r} />)}
        </div>
      )}
    </>
  );
}

// «المنظومة طاحت»: أمارسوفت يفصل في بعض الفروع، فيكتبوا الفواتير في الورق ويدخّلوها بعدين.
// المشرف (مشرف فرع ولا مشرف عام) يبلّغ بفرع حسابه (profiles.branch_id) عن اليوم (لين 7 أيام لورا) والإدارة توافق ولا ترفض.
// الموظف ما يشوفش التبليغ حالياً (المالك: «خليها للمشرف بس»).
// اليوم الموافق عليه: فواتيره ما تنحسبش في «في وقتها» لا ليهم ولا عليهم (بالتاريخ، لأن وقت أمارسوفت وقت الإدخال).
// مكانه: صفحة «بيع من التلفون» (نفس المشكلة — البيع لما أمارسوفت مش متاح). الإدارة تشوف برضو أيام مقترحة وحدها: فواتير دخلت بعد يومها ولا مع بعض دفعة. القاعدة: entry_outage_* و _amarsoft_entry.
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { Check, ChevronDown, Loader2, WifiOff, X } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/useAuth";
import { businessToday } from "@/lib/dates";
import { addDaysYmd, db, dayLabel } from "@/lib/evaluation";
import { BRANCH_NAMES, formatTripoli } from "@/lib/amarsoft";

type Outage = { branch_code: string; day: string; note: string | null; status: "pending" | "approved" | "rejected"; source: string };
type Suspect = { branch_code: string; day: string; trn_no: string; invoice_time: string | null; added_at: string; salesman: string; late: boolean; status: Outage["status"] | null };
type Day = { branch_code: string; day: string; invoices: number; late: number; batched: number; status: Outage["status"] | null; source: string | null; note: string | null };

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
            لو أمارسوفت فصل وكتبتوا الفواتير في الورق، بلّغ عن اليوم. لما الإدارة توافق، فواتير اليوم هذا ما تنحسبش في «في وقتها» — لا ليكم ولا عليكم.
          </p>
          <ReportCard isAdmin={isAdmin} />
          {isAdmin ? <AdminReview /> : <MyBranch />}
        </>
      )}
    </Card>
  );
}

function ReportCard({ isAdmin }: { isAdmin: boolean }) {
  const qc = useQueryClient();
  const today = businessToday();
  const days = Array.from({ length: isAdmin ? 14 : 8 }, (_, i) => addDaysYmd(today, -i));
  const [day, setDay] = useState(today);
  const [note, setNote] = useState("");
  const [branch, setBranch] = useState("03");
  const send = useMutation({
    mutationFn: async () => {
      const { data, error } = await db.rpc("entry_outage_report", { p_day: day, p_note: note || null, p_branch: isAdmin ? branch : null });
      if (error) throw error;
      return data as string;
    },
    onSuccess: (st) => {
      toast.success(st === "approved" ? "تسجّل وموافق عليه" : "وصل التبليغ — يستنى موافقة الإدارة");
      setNote("");
      qc.invalidateQueries({ queryKey: ["entry-outages"] });
    },
    onError: (e) => toast.error(errText(e)),
  });
  return (
    <div className="space-y-3">
      {!isAdmin && <MyBranchName />}
      {!isAdmin && <Suspects day={day} onPick={setDay} />}
      {isAdmin && (
        <div className="flex flex-wrap gap-2">
          {["01", "02", "03", "05"].map((c) => (
            <Button key={c} size="sm" variant={branch === c ? "default" : "outline"} onClick={() => setBranch(c)}>{BRANCH_NAMES[c]}</Button>
          ))}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {days.map((d) => (
          <Button key={d} size="sm" variant={day === d ? "default" : "outline"} onClick={() => setDay(d)}>
            {dayLabel(d, today)}
          </Button>
        ))}
      </div>
      <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="ملاحظة (اختياري): من الساعة كم لكم، شن صار…" rows={2} maxLength={300} />
      <Button className="w-full" disabled={send.isPending} onClick={() => send.mutate()}>
        {send.isPending ? <Loader2 className="size-4 animate-spin" /> : <WifiOff className="size-4" />}
        المنظومة طاحت — {dayLabel(day, today)}
      </Button>
    </div>
  );
}

/** المشرف: فواتير فرعه آخر 7 أيام اللي فيها شك إن المنظومة طاحت (دخلت بعد يومها ولا دفعة)، باش يختار اليوم. */
function Suspects({ day, onPick }: { day: string; onPick: (d: string) => void }) {
  const today = businessToday();
  const q = useQuery({
    queryKey: ["entry-outages", "suspects", today],
    queryFn: async () => {
      const { data, error } = await db.rpc("entry_outage_suspects", { p_from: addDaysYmd(today, -7), p_to: today });
      if (error) throw error;
      return (data ?? []) as Suspect[];
    },
  });
  if (q.isLoading) return <Loader2 className="size-5 animate-spin mx-auto text-primary" />;
  if (q.error) return <p className="text-sm text-destructive">{errText(q.error)}</p>;
  const byDay = new Map<string, Suspect[]>();
  for (const r of q.data ?? []) byDay.set(r.day, [...(byDay.get(r.day) ?? []), r]);
  if (!byDay.size) return <p className="text-sm text-muted-foreground">ما فيش فواتير فيها شك آخر أسبوع — كلها دخلت في وقتها.</p>;
  return (
    <div className="rounded-lg border border-amber-500/40 p-3 space-y-2">
      <h2 className="font-semibold">فواتير فيها شك ({q.data!.length})</h2>
      <p className="text-xs text-muted-foreground">دخلت في أمارسوفت بعد يومها، ولا برشا مع بعض دفعة وحدة. لو المنظومة طاحت فعلاً اختار اليوم وبلّغ.</p>
      {[...byDay].map(([d, list]) => (
        <div key={d} className={`rounded-md border p-2 space-y-1 ${d === day ? "border-primary bg-primary/5" : ""}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium">{dayLabel(d, today)} — {list.length} فاتورة</span>
            {list[0].status
              ? <span className={`rounded-full px-2 py-0.5 text-xs whitespace-nowrap ${STATUS[list[0].status].cls}`}>{STATUS[list[0].status].label}</span>
              : <Button size="sm" variant={d === day ? "default" : "outline"} onClick={() => onPick(d)}>{d === day ? "مختار ✓" : "اختار اليوم"}</Button>}
          </div>
          {list.map((r) => (
            <p key={r.trn_no} className="text-xs text-muted-foreground">
              فاتورة {r.trn_no}{r.invoice_time ? ` (${r.invoice_time.slice(0, 5)})` : ""} · {r.salesman} · دخلت {formatTripoli(r.added_at)} ·{" "}
              <span className="text-amber-700 dark:text-amber-400">{r.late ? "بعد يومها" : "دفعة"}</span>
            </p>
          ))}
        </div>
      ))}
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
      const { data, error } = await db.from("entry_outages").select("branch_code, day, note, status, source").gte("day", from).order("day", { ascending: false });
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
          <span>{dayLabel(o.day, businessToday())}{o.note ? <span className="text-muted-foreground"> — {o.note}</span> : null}</span>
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
        {r.note && <> — «{r.note}»</>}
      </p>
      <div className="flex gap-2">
        <Button size="sm" variant={r.status === "approved" ? "default" : "outline"} disabled={decide.isPending} onClick={() => decide.mutate({ branch: r.branch_code, day: r.day, ok: true })}>
          <Check className="size-4" />طاحت فعلاً — ما تنحسبش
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

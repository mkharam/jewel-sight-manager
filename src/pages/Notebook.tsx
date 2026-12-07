// «الكراسة»: الفروع تكتب المصروفات ودفعات الديون في كراسة ورق. بدل ما نغيّروا عادتهم:
//  • أي موظف في الفرع يصوّر صفحة الكراسة كل يوم من هنا (صورة ولا أكثر).
//  • المدير العام (ولا المشرف العام) يشوف مين صوّر ومين لا، يفتح الصورة، والذكاء الاصطناعي يقراها ويقترح السطور
//    (مصروف، سداد دين، دين جديد…)، يصحّحها ويسجّلها: المصروفات في «المصروفات»، والدفعات على فاتورة الآجل متاعها.
//  • كل رقم يتسجّل مربوط بالصورة اللي جا منها. الديون اللي برا أمارسوفت: على جنب لين نلقولها حل (تقعد في الصفحة).
import { useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, Check, ImageUp, Loader2, Plus, Sparkles, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth, isLead } from "@/hooks/useAuth";
import { sb, addDays, branchLabel, formatTripoli, tripoliToday } from "@/lib/amarsoft";
import { compressImage } from "@/lib/image-compress";
import { needsLook, outCheck, OUT_KINDS, type Line, type Totals } from "@/lib/notebook";

type Branch = { code: string; branch_id: string | null; name: string };

type Page = {
  id: number; branch_code: string; day: string; image_path: string; note: string | null; uploaded_by: string; uploaded_at: string;
  status: "new" | "entered" | "skipped"; ai: { lines?: Line[]; reviewed?: Line[]; unclear?: string | null; date_text?: string | null; totals?: Totals | null; model?: string } | null;
};
type Debt = { invoice_id: number; branch_code: string; invoice_no: string; customer: string | null; phone9: string | null; credit_dirhams: number; paid_dirhams: number };

const KINDS: { key: Line["kind"]; label: string }[] = [
  { key: "expense", label: "مصروف" }, { key: "personal", label: "سحب خاص (على جنب)" }, { key: "payment", label: "سداد دين" }, { key: "debt", label: "دين جديد (على جنب)" },
  { key: "sale", label: "بيعة (تجاهل)" }, { key: "other", label: "تجاهل" },
];
const f = (v: number | null | undefined) => (v == null ? "—" : Number(v).toLocaleString("en-US", { maximumFractionDigits: 2 }));

function useBranches() {
  return useQuery({
    queryKey: ["notebook-branches"],
    queryFn: async () => {
      const { data } = await sb.from("amarsoft_branch_map").select("code, branch_id, separate, branches(name)").order("code");
      return ((data ?? []) as { code: string; branch_id: string | null; separate: boolean; branches: { name: string } | null }[])
        .filter((b) => !b.separate).map((b) => ({ code: b.code, branch_id: b.branch_id, name: b.branches?.name ?? b.code })) as Branch[];
    },
  });
}

/** صورة من الخانة الخاصة (رابط مؤقت). */
function useImageUrl(path: string) {
  return useQuery({
    queryKey: ["notebook-img", path],
    staleTime: 50 * 60_000,
    queryFn: async () => (await sb.storage.from("notebook").createSignedUrl(path, 3600)).data?.signedUrl as string | undefined,
  });
}

export default function Notebook() {
  const { roles, profile } = useAuth();
  const lead = isLead(roles);
  const branches = useBranches();
  const myCode = branches.data?.find((b) => b.branch_id && b.branch_id === profile?.branch_id)?.code ?? null;
  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div>
        <h1 className="text-xl font-bold">📒 الكراسة</h1>
        <p className="text-sm text-muted-foreground">
          {lead ? "كل فرع يصوّر صفحة الكراسة كل يوم. هنا تشوف مين صوّر، وتقرا الصورة بالذكاء الاصطناعي، وتسجّل المصروفات ودفعات الديون."
            : "صوّر صفحة الكراسة متاع اليوم (المصروفات ودفعات الزبائن) — صورة واضحة للصفحة كاملة."}
        </p>
      </div>
      {branches.data && <Upload branches={branches.data} myCode={myCode} lead={lead} />}
      {lead && branches.data && <Review branches={branches.data} />}
    </div>
  );
}

// ===================== التصوير (كل الموظفين) =====================
function Upload({ branches, myCode, lead }: { branches: Branch[]; myCode: string | null; lead: boolean }) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const today = tripoliToday();
  const [branch, setBranch] = useState<string | null>(myCode);
  const [day, setDay] = useState(today);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  // من الصور (صورة جاية في الواتساب ولا متصوّرة قبل): بلا capture باش التليفون يفتح المعرض والملفات.
  const gallery = useRef<HTMLInputElement>(null);
  const code = branch ?? myCode;
  const dayLabel = day === today ? "اليوم" : day === addDays(today, -1) ? "أمس" : day;

  const pages = useQuery({
    queryKey: ["notebook-pages", code, day],
    enabled: !!code,
    queryFn: async () => {
      const { data, error } = await sb.from("notebook_pages").select("*").eq("branch_code", code).eq("day", day).order("uploaded_at");
      if (error) throw error;
      return (data ?? []) as Page[];
    },
  });

  const upload = async (files: FileList | null) => {
    if (!files?.length || !code) return;
    setBusy(true);
    try {
      for (const file of Array.from(files)) {
        const small = await compressImage(file, { maxDimension: 2000, quality: 0.85 });
        const path = `${code}/${day}/${crypto.randomUUID()}.jpg`;
        const up = await sb.storage.from("notebook").upload(path, small, { contentType: small.type || "image/jpeg" });
        if (up.error) throw up.error;
        const { error } = await sb.from("notebook_pages").insert({ branch_code: code, day, image_path: path });
        if (error) throw error;
      }
      toast.success(files.length > 1 ? `اترفعت ${files.length} صور` : "اترفعت الصورة ✅");
      qc.invalidateQueries({ queryKey: ["notebook-pages"] });
      qc.invalidateQueries({ queryKey: ["notebook-status"] });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
      if (gallery.current) gallery.current.value = "";
    }
  };
  const remove = async (p: Page) => {
    await sb.from("notebook_pages").delete().eq("id", p.id);
    await sb.storage.from("notebook").remove([p.image_path]);
    qc.invalidateQueries({ queryKey: ["notebook-pages"] });
  };

  if (!code && !lead) return <Card className="p-4 text-sm text-muted-foreground">حسابك مش مربوط بفرع — كلّم المدير يربطه.</Card>;
  return (
    <Card className="space-y-3 p-3">
      <p className="font-bold">صوّر الكراسة</p>
      {lead && (
        <div className="flex flex-wrap gap-1.5">
          {branches.map((b) => <Button key={b.code} size="sm" className="h-8" variant={code === b.code ? "default" : "outline"} onClick={() => setBranch(b.code)}>{branchLabel(b.code)}</Button>)}
        </div>
      )}
      <div className={`grid gap-1.5 ${lead ? "grid-cols-3" : "grid-cols-2"}`}>
        <Button size="sm" variant={day === today ? "default" : "outline"} onClick={() => setDay(today)}>اليوم</Button>
        <Button size="sm" variant={day === addDays(today, -1) ? "default" : "outline"} onClick={() => setDay(addDays(today, -1))}>أمس</Button>
        {lead && (
          <Input type="date" aria-label="يوم آخر" className="h-8" value={day} max={today}
            onChange={(e) => e.target.value && setDay(e.target.value)} />
        )}
      </div>
      <input ref={input} type="file" accept="image/*" capture="environment" multiple className="hidden" onChange={(e) => void upload(e.target.files)} />
      <input ref={gallery} type="file" accept="image/*" multiple className="hidden" onChange={(e) => void upload(e.target.files)} />
      <Button className="h-14 w-full text-lg" disabled={busy || !code} onClick={() => input.current?.click()}>
        {busy ? <Loader2 className="ml-2 size-5 animate-spin" /> : <Camera className="ml-2 size-5" />}
        {busy ? "يرفع…" : !code ? "اختار الفرع الأول" : `صوّر صفحة ${dayLabel} — ${branchLabel(code)}`}
      </Button>
      <Button variant="outline" className="h-11 w-full" disabled={busy || !code} onClick={() => gallery.current?.click()}>
        <ImageUp className="ml-2 size-5" />
        ارفع صورة من الجهاز (الواتساب ولا المعرض)
      </Button>
      <p className="text-[11px] text-muted-foreground">الصفحة كاملة، في الضو، ومن فوق. لو الصفحة طويلة صوّرها في أكثر من صورة.</p>
      {code && (
        pages.isLoading ? null : !pages.data?.length ? (
          <p className="rounded-md bg-amber-50 p-2 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">لسه ما تصوّرتش كراسة {dayLabel} لـ{branchLabel(code)}.</p>
        ) : (
          <div className="space-y-1.5">
            <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-400">✅ {pages.data.length} صورة {dayLabel}</p>
            <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
              {pages.data.map((p) => (
                <div key={p.id} className="relative">
                  <Thumb path={p.image_path} />
                  <span className="block text-[10px] text-muted-foreground">{formatTripoli(p.uploaded_at)}{p.status !== "new" ? " · تسجّلت" : ""}</span>
                  {p.uploaded_by === user?.id && p.status === "new" && day === today && (
                    <button type="button" aria-label="مسح" className="absolute left-1 top-1 rounded-full bg-black/60 p-1 text-white" onClick={() => void remove(p)}><Trash2 className="size-3.5" /></button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )
      )}
    </Card>
  );
}

function Thumb({ path, big }: { path: string; big?: boolean }) {
  const url = useImageUrl(path);
  if (!url.data) return <div className={`flex items-center justify-center rounded-md bg-muted text-[10px] text-muted-foreground ${big ? "h-72" : "aspect-[3/4]"}`}>{url.isLoading ? "…" : "📄"}</div>;
  return (
    <a href={url.data} target="_blank" rel="noreferrer" className="block">
      <img src={url.data} alt="صفحة الكراسة" className={`w-full rounded-md border object-cover ${big ? "max-h-[70vh] object-contain bg-black/5" : "aspect-[3/4]"}`} />
    </a>
  );
}

// ===================== المراجعة والتسجيل (المدير العام والمشرف العام) =====================
function Review({ branches }: { branches: Branch[] }) {
  const today = tripoliToday();
  const [day, setDay] = useState(today);
  const [only, setOnly] = useState<string | "all">("all");
  const status = useQuery({
    queryKey: ["notebook-status", day],
    queryFn: async () => {
      const { data, error } = await sb.rpc("notebook_status", { p_day: day });
      if (error) throw error;
      return (data ?? []) as { branch_code: string; branch_name: string; pages: number; entered: number; last_at: string | null; by_names: string | null; expenses_n: number; payments_n: number }[];
    },
  });
  const pages = useQuery({
    queryKey: ["notebook-pages-all", day],
    queryFn: async () => {
      const { data, error } = await sb.from("notebook_pages").select("*").eq("day", day).order("branch_code").order("uploaded_at");
      if (error) throw error;
      return (data ?? []) as Page[];
    },
  });
  const debts = useQuery({
    queryKey: ["notebook-debts"],
    queryFn: async () => ((await sb.rpc("credit_debts")).data ?? []) as Debt[],
  });
  const shown = (pages.data ?? []).filter((p) => only === "all" || p.branch_code === only);
  return (
    <div className="space-y-3">
      <Card className="space-y-2 p-3">
        <p className="font-bold">مين صوّر الكراسة</p>
        <div className="flex flex-wrap items-center gap-1.5">
          {[0, -1, -2].map((d) => {
            const v = addDays(today, d);
            return <Button key={d} size="sm" className="h-8" variant={day === v ? "default" : "outline"} onClick={() => setDay(v)}>{d === 0 ? "اليوم" : d === -1 ? "أمس" : "قبل أمس"}</Button>;
          })}
          <Input type="date" value={day} max={today} onChange={(e) => e.target.value && setDay(e.target.value)} className="h-8 w-40" dir="ltr" />
        </div>
        <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-4">
          {(status.data ?? []).map((s) => (
            <button key={s.branch_code} type="button" onClick={() => setOnly(only === s.branch_code ? "all" : s.branch_code)}
              className={`rounded-lg border p-2 text-right text-sm ${only === s.branch_code ? "ring-2 ring-primary" : ""} ${Number(s.pages) ? "border-emerald-300 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/30" : "border-red-300 bg-red-50 dark:border-red-900 dark:bg-red-950/30"}`}>
              <b>{branchLabel(s.branch_code)}</b>
              <span className="block text-xs">{Number(s.pages) ? `✅ ${s.pages} صورة · تسجّلت ${s.entered}` : "❌ ما صوّرش"}</span>
              {s.by_names && <span className="block text-[11px] text-muted-foreground">{s.by_names}</span>}
              {(Number(s.expenses_n) > 0 || Number(s.payments_n) > 0) && <span className="block text-[11px] text-muted-foreground">{s.expenses_n} مصروف · {s.payments_n} دفعة</span>}
            </button>
          ))}
        </div>
      </Card>
      {pages.isLoading ? <div className="flex justify-center py-8"><Loader2 className="size-5 animate-spin text-primary" /></div>
        : !shown.length ? <Card className="p-4 text-center text-sm text-muted-foreground">ما فيش صور {only === "all" ? "" : `لـ${branchLabel(only)} `}في اليوم هذا.</Card>
        : <div className="space-y-3">{shown.map((p) => <PageReview key={p.id} page={p} branches={branches} debts={(debts.data ?? []).filter((d) => d.branch_code === p.branch_code && Number(d.credit_dirhams) > Number(d.paid_dirhams))} />)}</div>}
    </div>
  );
}

/** أقرب فاتورة آجل لاسم ولا رقم الزبون المكتوب في الكراسة. */
function guessInvoice(l: Line, debts: Debt[]): number | null {
  const ph = (l.phone ?? "").replace(/\D/g, "").slice(-9);
  if (ph.length === 9) { const d = debts.find((x) => x.phone9 === ph); if (d) return d.invoice_id; }
  const words = (l.name ?? "").replace(/[^\p{L}\s]/gu, " ").split(/\s+/).filter((w) => w.length >= 3);
  if (!words.length) return null;
  let best: { id: number; s: number } | null = null;
  for (const d of debts) {
    const s = words.filter((w) => (d.customer ?? "").includes(w)).length;
    if (s && (!best || s > best.s)) best = { id: d.invoice_id, s };
  }
  return best?.id ?? null;
}

function PageReview({ page, branches, debts }: { page: Page; branches: Branch[]; debts: Debt[] }) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const init = (page.ai?.reviewed ?? page.ai?.lines ?? []).map((l) => ({ ...l, cat: l.cat ?? (l.kind === "expense" ? l.name ?? "" : undefined), invoice_id: l.invoice_id ?? (l.kind === "payment" ? guessInvoice(l, debts) : null) }));
  const [lines, setLines] = useState<Line[]>(init);
  const [reading, setReading] = useState(false);
  const [totals, setTotals] = useState<Totals | null>(page.ai?.totals ?? null);
  const set = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const branchId = branches.find((b) => b.code === page.branch_code)?.branch_id ?? null;

  const saved = useQuery({
    queryKey: ["notebook-saved", page.id],
    queryFn: async () => {
      const [e, p] = await Promise.all([
        sb.from("expenses").select("id, category, amount, note").eq("notebook_page_id", page.id),
        sb.from("credit_payments").select("id, invoice_id, amount_dirhams, note").eq("notebook_page_id", page.id),
      ]);
      return { exp: (e.data ?? []) as { id: string; category: string; amount: number }[], pay: (p.data ?? []) as { id: number; invoice_id: number; amount_dirhams: number }[] };
    },
  });

  const read = async () => {
    setReading(true);
    try {
      const { data, error } = await sb.functions.invoke("read-notebook", { body: { page_id: page.id } });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      const ls = ((data?.ai?.lines ?? []) as Line[]).map((l) => ({ ...l, cat: l.kind === "expense" ? l.name ?? "" : undefined, invoice_id: l.kind === "payment" ? guessInvoice(l, debts) : null }));
      setLines(ls);
      setTotals((data?.ai?.totals ?? null) as Totals | null);
      const unsure = ls.filter(needsLook).length;
      toast.success(!ls.length ? "ما لقاش سطور واضحة" : unsure ? `قرا ${ls.length} سطر — ${unsure} مش واضحين (بالأحمر)، صلّحهم قبل ما تسجّل` : `قرا ${ls.length} سطر — راجعهم قبل ما تسجّل`);
      qc.invalidateQueries({ queryKey: ["notebook-pages-all"] });
    } catch (e) {
      toast.error((e as Error).message);
    } finally { setReading(false); }
  };

  const save = useMutation({
    mutationFn: async () => {
      const open = lines.filter((l) => l.kind !== "sale" && l.kind !== "other" && needsLook(l)).length;
      if (open) throw new Error(`في ${open} ${open === 1 ? "سطر مش واضح" : "سطور مش واضحين"} (بالأحمر) — صلّح المبلغ ولا النوع واضغط «تمام» على كل واحد.`);
      const exp = lines.filter((l) => l.kind === "expense" && (l.amount ?? 0) > 0);
      const pay = lines.filter((l) => l.kind === "payment" && (l.amount ?? 0) > 0);
      if (pay.some((l) => !l.invoice_id)) throw new Error("كل «سداد دين» لازم تختارله فاتورة الآجل متاعه — ولا بدّل نوعه.");
      if (exp.length) {
        if (!branchId) throw new Error("الفرع مش مربوط");
        const { error } = await sb.from("expenses").insert(exp.map((l) => ({
          branch_id: branchId, category: (l.cat || l.name || "مصروف").trim(), amount: l.amount, note: l.raw ?? l.note ?? null,
          expense_date: page.day, created_by: user?.id, notebook_page_id: page.id,
        })));
        if (error) throw error;
      }
      if (pay.length) {
        const { error } = await sb.from("credit_payments").insert(pay.map((l) => ({
          invoice_id: l.invoice_id, amount_dirhams: Math.round((l.amount ?? 0) * 1000), paid_on: page.day,
          note: `من الكراسة${l.raw ? `: ${l.raw}` : ""}`, recorded_by: user?.id, notebook_page_id: page.id,
        })));
        if (error) throw error;
      }
      const { error } = await sb.from("notebook_pages").update({
        status: "entered", entered_by: user?.id, entered_at: new Date().toISOString(), ai: { ...(page.ai ?? {}), totals, reviewed: lines },
      }).eq("id", page.id);
      if (error) throw error;
      return { e: exp.length, p: pay.length };
    },
    onSuccess: (r) => {
      toast.success(`تسجّل: ${r.e} مصروف و${r.p} دفعة`);
      ["notebook-pages-all", "notebook-status", "notebook-saved", "notebook-debts", "credit-debts"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const skip = async () => {
    await sb.from("notebook_pages").update({ status: "skipped", entered_by: user?.id, entered_at: new Date().toISOString() }).eq("id", page.id);
    qc.invalidateQueries({ queryKey: ["notebook-pages-all"] }); qc.invalidateQueries({ queryKey: ["notebook-status"] });
  };

  const sums = useMemo(() => ({
    exp: lines.filter((l) => l.kind === "expense").reduce((a, l) => a + (l.amount ?? 0), 0),
    personal: lines.filter((l) => l.kind === "personal").reduce((a, l) => a + (l.amount ?? 0), 0),
    out: lines.filter((l) => OUT_KINDS.includes(l.kind)).reduce((a, l) => a + (l.amount ?? 0), 0),
    pay: lines.filter((l) => l.kind === "payment").reduce((a, l) => a + (l.amount ?? 0), 0),
    debt: lines.filter((l) => l.kind === "debt").reduce((a, l) => a + (l.amount ?? 0), 0),
  }), [lines]);
  const done = page.status !== "new";
  const unsure = lines.filter((l) => l.kind !== "sale" && l.kind !== "other" && needsLook(l)).length;
  // مجموع السحب المكتوب في الصفحة قدام مجموع السطور: لو فيه فرق، في سطر انقرا غلط ولا ناقص.
  const outDiff = lines.length ? outCheck(lines, totals) : null;

  return (
    <Card className="grid gap-3 p-3 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2 text-sm">
          <b>{branchLabel(page.branch_code)}</b>
          <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${page.status === "entered" ? "bg-emerald-100 text-emerald-800" : page.status === "skipped" ? "bg-muted text-muted-foreground" : "bg-amber-100 text-amber-900"}`}>
            {page.status === "entered" ? "تسجّلت" : page.status === "skipped" ? "ما فيهاش حاجة" : "جديدة"}
          </span>
        </div>
        <Thumb path={page.image_path} big />
        <p className="text-[11px] text-muted-foreground">اترفعت {formatTripoli(page.uploaded_at)} — اضغط على الصورة تكبّرها.</p>
      </div>
      <div className="min-w-0 space-y-2">
        <div className="flex flex-wrap gap-1.5">
          <Button size="sm" variant="outline" disabled={reading} onClick={() => void read()}>
            {reading ? <Loader2 className="ml-1 size-4 animate-spin" /> : <Sparkles className="ml-1 size-4" />}{page.ai ? "اقراها من جديد" : "اقرا الصورة بالذكاء"}
          </Button>
          <Button size="sm" variant="outline" onClick={() => setLines((ls) => [...ls, { kind: "expense", amount: null, name: "", cat: "", raw: "" }])}><Plus className="ml-1 size-4" />سطر</Button>
          <Button size="sm" variant="outline" onClick={() => {
            const v = window.prompt("مجموع السحب المكتوب في الصفحة", totals?.out != null ? String(totals.out) : "");
            if (v != null) setTotals((t) => ({ ...(t ?? {}), out: v.trim() === "" ? null : Number(v) }));
          }}>مجموع السحب{totals?.out != null ? `: ${f(totals.out)}` : ""}</Button>
          {!done && <Button size="sm" variant="ghost" onClick={() => void skip()}>ما فيهاش حاجة</Button>}
        </div>
        {unsure > 0 && (
          <p className="rounded bg-red-50 p-1.5 text-xs font-semibold text-red-800 dark:bg-red-950/40 dark:text-red-200">
            ⚠️ {unsure === 1 ? "سطر واحد مش واضح" : `${unsure} سطور مش واضحين`} — معلّمين بالأحمر. شوف الصورة، صلّح المبلغ ولا النوع، واضغط «تمام».
          </p>
        )}
        {outDiff != null && (
          <p className={`rounded p-1.5 text-xs ${outDiff === 0 ? "bg-emerald-50 text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200" : "bg-red-50 font-semibold text-red-800 dark:bg-red-950/40 dark:text-red-200"}`}>
            {outDiff === 0
              ? `✓ مجموع السحب في الصفحة ${f(totals!.out)} = مجموع السطور (مصروفات + سحب خاص).`
              : `مجموع السحب المكتوب في الصفحة ${f(totals!.out)}، ومجموع السطور ${f(sums.out)} — الفرق ${f(Math.abs(outDiff))} ${outDiff > 0 ? "زيادة" : "ناقص"}. في سطر انقرا غلط ولا ناقص.`}
          </p>
        )}
        {page.ai?.unclear && <p className="rounded bg-amber-50 p-1.5 text-[11px] text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">ما قدرش يقرا: {page.ai.unclear}</p>}
        {!lines.length ? (
          <p className="text-sm text-muted-foreground">اضغط «اقرا الصورة بالذكاء» ولا زيد السطور بيدك.</p>
        ) : (
          <div className="space-y-1.5">
            {lines.map((l, i) => (
              <div key={i} className={`space-y-1 rounded-lg border p-2 ${l.kind === "sale" || l.kind === "other" ? "opacity-60" : ""} ${l.kind !== "sale" && l.kind !== "other" && needsLook(l) ? "border-red-400 bg-red-50/60 dark:bg-red-950/20" : ""}`}>
                {l.raw && <p className="text-[11px] text-muted-foreground">«{l.raw}»</p>}
                {l.kind !== "sale" && l.kind !== "other" && needsLook(l) && (
                  <div className="flex items-start justify-between gap-2 text-[11px] font-semibold text-red-800 dark:text-red-300">
                    <span>⚠️ مش واضح: {l.doubt || "المبلغ ناقص"}</span>
                    {l.doubt && (l.amount ?? 0) > 0 && (
                      <Button size="sm" variant="outline" className="h-6 shrink-0 px-2 text-[11px]" onClick={() => set(i, { doubt: null })}><Check className="ml-1 size-3" />تمام</Button>
                    )}
                  </div>
                )}
                <div className="grid grid-cols-[minmax(0,1fr)_6rem_auto] gap-1.5">
                  <select value={l.kind} onChange={(e) => set(i, { kind: e.target.value as Line["kind"], invoice_id: e.target.value === "payment" ? guessInvoice(l, debts) : l.invoice_id })}
                    className="h-9 w-full min-w-0 rounded-md border bg-background px-2 text-sm">
                    {KINDS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
                  </select>
                  <Input type="number" inputMode="decimal" dir="ltr" placeholder="المبلغ" value={l.amount ?? ""} onChange={(e) => set(i, { amount: e.target.value === "" ? null : Number(e.target.value) })} className="h-9" />
                  <Button size="icon" variant="ghost" className="size-9" aria-label="شيل السطر" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}><Trash2 className="size-4" /></Button>
                </div>
                {l.kind === "expense" && <Input placeholder="نوع المصروف (غداء، مواصلات، كهرباء…)" value={l.cat ?? ""} onChange={(e) => set(i, { cat: e.target.value })} className="h-9" />}
                {l.kind === "personal" && <Input placeholder="اسم اللي سحب" value={l.name ?? ""} onChange={(e) => set(i, { name: e.target.value })} className="h-9" />}
                {l.kind === "sale" && l.note && <p className="text-[11px] text-muted-foreground">{l.note}</p>}
                {l.kind === "payment" && (
                  <select value={l.invoice_id ?? ""} onChange={(e) => set(i, { invoice_id: e.target.value ? Number(e.target.value) : null })}
                    className={`h-9 w-full min-w-0 max-w-full rounded-md border bg-background px-2 text-sm ${l.invoice_id ? "" : "border-red-400"}`}>
                    <option value="">اختار فاتورة الآجل{l.name ? ` (${l.name})` : ""}…</option>
                    {debts.map((d) => <option key={d.invoice_id} value={d.invoice_id}>{d.customer ?? "—"} · فاتورة {d.invoice_no} · باقي {f((Number(d.credit_dirhams) - Number(d.paid_dirhams)) / 1000)}</option>)}
                  </select>
                )}
                {(l.kind === "debt" || l.kind === "payment") && l.name && <p className="text-[11px] text-muted-foreground">الزبون في الكراسة: {l.name}{l.phone ? ` · ${l.phone}` : ""}</p>}
              </div>
            ))}
          </div>
        )}
        {!!lines.length && (
          <p className="text-xs text-muted-foreground">
            مصروفات <b>{f(sums.exp)}</b>{sums.personal ? <> · سحب خاص (على جنب) <b>{f(sums.personal)}</b></> : null} · دفعات <b>{f(sums.pay)}</b>
            {sums.debt ? <> · ديون برا أمارسوفت (على جنب) <b>{f(sums.debt)}</b></> : null}
            {totals?.income != null ? <> · الواصل في الصفحة <b>{f(totals.income)}</b></> : null}{totals?.balance != null ? <> · المتبقي <b>{f(totals.balance)}</b></> : null}
          </p>
        )}
        {!!lines.length && (
          <Button className="w-full" disabled={save.isPending} onClick={() => save.mutate()}>
            {save.isPending ? <Loader2 className="ml-1 size-4 animate-spin" /> : <Check className="ml-1 size-4" />}{done ? "سجّل اللي تزاد" : "سجّل المصروفات والدفعات"}
          </Button>
        )}
        {!!(saved.data?.exp.length || saved.data?.pay.length) && (
          <div className="rounded-md bg-emerald-50 p-2 text-[11px] text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">
            تسجّل من الصفحة هذي: {saved.data!.exp.map((x) => `${x.category} ${f(x.amount)}`).join("، ")}
            {saved.data!.pay.length ? `${saved.data!.exp.length ? " · " : ""}${saved.data!.pay.length} دفعة بـ${f(saved.data!.pay.reduce((a, x) => a + x.amount_dirhams, 0) / 1000)} د.ل` : ""}
          </div>
        )}
      </div>
    </Card>
  );
}

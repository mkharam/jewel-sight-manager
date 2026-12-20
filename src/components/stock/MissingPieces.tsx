// خانة «قطع مختفية»: كل قطعة أمارسوفت يقول مش موجودة وهي ما تباعتش — بالسبب، ومين مسح مستندها ومن أنهي جهاز
// وامتى، وبلاغات الموظفين («قطعة ما تتباعش قدام زبون»). اللي يدخّل البضاعة يصلّحهم واحدة واحدة؛ القطعة اللي
// ترجع للمخزون في أمارسوفت تطلع من القائمة بروحها.
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Loader2, Search } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import PieceCheck from "@/components/stock/PieceCheck";
import { sb, branchLabel } from "@/lib/amarsoft";
import { supabase } from "@/integrations/supabase/client";
import { getImageUrl, getThumbUrl } from "@/lib/constants";
import { REASONS, TONE, NOTE_STATUS, machineLabel, whenTripoli, liveText, type Reason } from "@/lib/stockIssues";

type Row = {
  tag: string; branch_code: string | null; type_name: string | null; karat: string | null; grams_in: number | null; received_on: string | null; sold_on: string | null;
  zeroed_at: string | null; reason: Reason; live_branches: string[] | null;
  entry_deleted_at: string | null; entry_deleted_on: string | null; invoice_no: string | null; invoice_branch: string | null; invoice_at: string | null;
  reports: number; report_branches: string[] | null; last_report_at: string | null; last_report_by: string | null; last_report_note: string | null;
  note_status: string | null; note: string | null; note_by: string | null; note_at: string | null;
  /** انمسح مستندها وتدخّلت قطعة شبهها (نفس النوع والعيار والمورد، وزن ±20%) = غالباً نفس القطعة بباركود جديد. */
  replaced_by: string | null; replaced_grams: number | null;
};
type View = "urgent" | "recent" | "all" | "closed";
const DAY = 86_400_000;
const happenedAt = (r: Row) => r.entry_deleted_at ?? r.zeroed_at;

export default function MissingPieces() {
  const qc = useQueryClient();
  const [view, setView] = useState<View>("urgent");
  const [branch, setBranch] = useState("all");
  const [reason, setReason] = useState<Reason | "all">("all");
  const [q, setQ] = useState("");
  const [check, setCheck] = useState<string | null>(null);
  const { data, isLoading, error } = useQuery({
    queryKey: ["stock-issues"],
    queryFn: async () => {
      const { data, error } = await sb.rpc("stock_issues");
      if (error) throw error;
      return (data ?? []) as Row[];
    },
  });

  // أسماء أجهزة أمارسوفت (المدير العام يسمّيهم من «سجل القطعة»).
  const { data: machines } = useQuery({
    queryKey: ["amarsoft-machines"],
    queryFn: async () => Object.fromEntries((((await sb.from("amarsoft_machines").select("machine, person")).data ?? []) as { machine: string; person: string }[]).map((m) => [m.machine, m.person])) as Record<string, string>,
  });
  const mLabel = (m: string | null | undefined) => { const k = m?.split("#").pop()?.trim() ?? ""; return machines?.[k] ? `${machineLabel(m)} (${machines[k]})` : machineLabel(m); };
  const setNote = useMutation({
    mutationFn: async (p: { tag: string; status: string | null; note?: string }) => {
      if (!p.status) { const { error } = await sb.from("stock_issue_notes").delete().eq("tag", p.tag); if (error) throw error; return; }
      const { error } = await sb.from("stock_issue_notes").upsert({ tag: p.tag, status: p.status, note: p.note ?? null, updated_at: new Date().toISOString() });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["stock-issues"] }),
    onError: (e: Error) => toast.error(e.message),
  });

  const all = data ?? [];
  const closed = (r: Row) => r.note_status === "not_in_shop" || r.note_status === "ignore";
  // مهم: فيه بلاغ من موظف، ولا اختفت آخر 30 يوم، ولا سببها واضح (مستندها انمسح / فاتورتها انمسحت / في فرع ثاني / متباعة قبل).
  const urgent = (r: Row) => !closed(r) && (r.reports > 0 || (happenedAt(r) && Date.now() - new Date(happenedAt(r)!).getTime() < 30 * DAY)
    || ["entry_deleted", "invoice_deleted", "elsewhere", "sold_before"].includes(r.reason));
  const list = useMemo(() => all
    .filter((r) => view === "closed" ? closed(r) : view === "all" ? !closed(r) : view === "urgent" ? urgent(r)
      : !closed(r) && !!happenedAt(r) && Date.now() - new Date(happenedAt(r)!).getTime() < 7 * DAY)
    .filter((r) => branch === "all" || r.branch_code === branch || r.report_branches?.includes(branch))
    .filter((r) => reason === "all" || r.reason === reason)
    .filter((r) => !q.trim() || r.tag.includes(q.replace(/\D/g, "") || "§") || (r.type_name ?? "").includes(q.trim()))
    .sort((a, b) => b.reports - a.reports || (happenedAt(b) ?? "").localeCompare(happenedAt(a) ?? "") || a.tag.localeCompare(b.tag)),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [all, view, branch, reason, q]);

  const counts = useMemo(() => ({
    urgent: all.filter(urgent).length,
    reports: all.filter((r) => r.reports > 0 && !closed(r)).length,
    recent: all.filter((r) => !closed(r) && happenedAt(r) && Date.now() - new Date(happenedAt(r)!).getTime() < 7 * DAY).length,
    open: all.filter((r) => !closed(r)).length,
    closed: all.filter(closed).length,
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [all]);
  const byReason = useMemo(() => {
    const m = new Map<Reason, number>();
    for (const r of all) if (!closed(r)) m.set(r.reason, (m.get(r.reason) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all]);
  // مين مسح مستندات إدخال (آخر 60 يوم) — الجهاز اللي في أمارسوفت.
  const byMachine = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of all) if (r.entry_deleted_at && Date.now() - new Date(r.entry_deleted_at).getTime() < 60 * DAY) m.set(mLabel(r.entry_deleted_on), (m.get(mLabel(r.entry_deleted_on)) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, machines]);
  const branches = useMemo(() => [...new Set(all.map((r) => r.branch_code).filter(Boolean))].sort() as string[], [all]);

  // القطع المختفية اللي صوّرناها في التطبيق (نفس الباركود) — خانة بروحها فوق، بالصورة والسبب بس.
  const openTags = useMemo(() => all.filter((r) => !closed(r)).map((r) => r.tag).sort(), [all]);
  const { data: photos } = useQuery({
    queryKey: ["missing-photos", openTags.join(",")],
    enabled: openTags.length > 0,
    queryFn: async () => {
      const m: Record<string, { name: string; thumb: string; full: string }> = {};
      for (let i = 0; i < openTags.length; i += 150) {
        const { data, error } = await supabase.from("products")
          .select("barcode_value,name,images:product_images(storage_path,thumb_path,sort_order)")
          .in("barcode_value", openTags.slice(i, i + 150));
        if (error) throw error;
        for (const p of (data ?? []) as { barcode_value: string; name: string; images: { storage_path: string; thumb_path: string | null; sort_order: number | null }[] }[]) {
          const img = [...(p.images ?? [])].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))[0];
          if (img) m[p.barcode_value] = { name: p.name, thumb: getThumbUrl(img) ?? "", full: getImageUrl(img.storage_path) ?? "" };
        }
      }
      return m;
    },
  });
  const pictured = useMemo(() => all.filter((r) => !closed(r) && photos?.[r.tag]), [all, photos]);

  const why = (r: Row) => (
    <>
                  {r.reason === "entry_deleted" && <>مستند إدخالها انمسح {whenTripoli(r.entry_deleted_at)} من <b>{mLabel(r.entry_deleted_on)}</b>.</>}
                  {r.reason === "entry_deleted" && r.replaced_by && (
                    <span className="mt-1 block rounded bg-emerald-100 px-2 py-1 text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
                      غالباً انعادت بباركود جديد <b dir="ltr">{r.replaced_by}</b> ({r.replaced_grams} جم بدل {r.grams_in}) — بدّل الليبل القديم على القطعة بالجديد، وبيعها بالرقم الجديد.
                    </span>
                  )}
                  {r.reason === "invoice_deleted" && <>تباعت في فاتورة {r.invoice_no} ({branchLabel(r.invoice_branch)}) والفاتورة انمسحت.</>}
                  {r.reason === "sold_before" && <>تباعت في فاتورة {r.invoice_no} · {branchLabel(r.invoice_branch)} · {whenTripoli(r.invoice_at)}.</>}
                  {r.reason === "elsewhere" && <>أمارسوفت يقول هي في: <b>{liveText(r.live_branches)}</b>.</>}
                  {r.reason === "sold_no_invoice" && <>أمارسوفت يقول مبيوعة {r.sold_on} — بلا فاتورة عندنا.</>}
                  {r.reason === "zeroed" && (r.zeroed_at ? <>وزنها صفر من {whenTripoli(r.zeroed_at)}.</> : <>وزنها في أمارسوفت صفر من قبل 3 نوفمبر وما عندهاش فاتورة بيع — يعني حد صفّرها في أمارسوفت (مسح ولا ترجيع للمورد) قبل ما نبدوا نتابعوا. شوف مستند الإدخال <b>TSF {Number(r.tag.slice(2)) || "—"}</b> في أمارسوفت.</>)}
                  {r.reason === "unknown_tag" && <>الرقم مش موجود في أمارسوفت.</>}
    </>
  );

  if (check) return (
    <div className="mx-auto max-w-3xl space-y-2">
      <Button variant="outline" size="sm" onClick={() => setCheck(null)}>← رجوع للقائمة</Button>
      <PieceCheck initialTag={check} />
    </div>
  );

  return (
    <div className="mx-auto max-w-3xl space-y-3">
      {!!pictured.length && (
        <Card className="p-3 space-y-2">
          <p className="text-sm font-bold">قطع صوّرناها وأمارسوفت يقول مش موجودة ({pictured.length})</p>
          <div className="divide-y">
            {pictured.map((r) => {
              const ph = photos![r.tag];
              return (
                <div key={r.tag} className="flex gap-2.5 py-2">
                  <a href={ph.full} target="_blank" rel="noreferrer" className="shrink-0">
                    <img src={ph.thumb} alt={ph.name} loading="lazy" className="size-16 rounded-md border object-cover" />
                  </a>
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-sm"><b dir="ltr" className="tabular-nums">{r.tag}</b> · {ph.name}</p>
                    <p className="text-xs text-muted-foreground">{branchLabel(r.branch_code)} · عيار {r.karat ?? "—"} · {r.grams_in ?? "—"} جم</p>
                    <p className="text-xs">{why(r)}</p>
                    <button type="button" className="text-xs text-primary underline" onClick={() => setCheck(r.tag)}>التفاصيل</button>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      <Card className="p-3 space-y-1.5 text-sm">
        <p>القطع اللي <b>أمارسوفت يقول مش موجودة</b> وهي ما تباعتش — لما تجي تبيعها يطلعلك «No Stock Available».</p>
        <p className="text-xs text-muted-foreground">
          السبب الأول: <b>مستند إدخال القطعة (TSF بنفس رقمها) ينمسح</b> — القطعة 03001880 مثلاً = TSF 1880 في الجرابة. القطعة ترجع للقائمة
          هذي لين تتصلّح في أمارسوفت، ومن بعدها تطلع بروحها.
        </p>
        {isLoading ? null : (
          <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs">
            {byReason.map(([k, n]) => (
              <button key={k} type="button" className={`underline-offset-2 ${reason === k ? "font-bold underline" : ""}`} onClick={() => setReason(reason === k ? "all" : k)}>
                {REASONS[k].label}: <b>{n}</b>
              </button>
            ))}
          </div>
        )}
        {!!byMachine.length && (
          <p className="text-xs text-red-700 dark:text-red-300">مسح مستندات إدخال (آخر 60 يوم): {byMachine.map(([m, n]) => `${m} (${n})`).join("، ")}</p>
        )}
      </Card>

      <div className="grid grid-cols-4 gap-1.5">
        {([["urgent", `مهم (${counts.urgent})`], ["recent", `آخر أسبوع (${counts.recent})`], ["all", `الكل (${counts.open})`], ["closed", `مقفولة (${counts.closed})`]] as const).map(([k, l]) => (
          <Button key={k} size="sm" className="px-1 text-xs" variant={view === k ? "default" : "outline"} onClick={() => setView(k)}>{l}</Button>
        ))}
      </div>
      <div className="flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
        <Button size="sm" variant={branch === "all" ? "default" : "outline"} className="shrink-0" onClick={() => setBranch("all")}>كل الفروع</Button>
        {branches.map((b) => <Button key={b} size="sm" variant={branch === b ? "default" : "outline"} className="shrink-0" onClick={() => setBranch(b)}>{branchLabel(b)}</Button>)}
      </div>
      <div className="flex gap-1.5">
        <Input dir="ltr" placeholder="رقم القطعة ولا نوعها" value={q} onChange={(e) => setQ(e.target.value)} />
        <Button variant="outline" className="shrink-0 gap-1" onClick={() => setCheck(q.trim() || " ")}><Search className="size-4" />شيّك قطعة</Button>
      </div>

      {isLoading ? <div className="flex justify-center py-12"><Loader2 className="size-6 animate-spin text-primary" /></div>
        : error ? <Card className="p-4 text-sm text-destructive">ما قدرناش نجيبو القائمة: {(error as Error).message}</Card> : (
        <Card className="divide-y">
          {!list.length && <p className="p-4 text-center text-sm text-muted-foreground">ما فيش — ممتاز.</p>}
          {list.slice(0, 150).map((r) => {
            const info = REASONS[r.reason];
            return (
              <div key={r.tag} className="p-2.5 space-y-1 text-sm">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <button type="button" className="flex items-center gap-1 font-black tabular-nums" dir="ltr"
                      onClick={() => { navigator.clipboard?.writeText(r.tag).then(() => toast.success("تنسخ الرقم"), () => {}); }}>
                      {r.tag}<Copy className="size-3.5 text-muted-foreground" />
                    </button>
                    <p className="text-xs text-muted-foreground">{r.type_name ?? "—"} · عيار {r.karat ?? "—"} · {r.grams_in ?? "—"} جم · {branchLabel(r.branch_code)}{r.received_on && ` · دخلت ${r.received_on}`}</p>
                  </div>
                  <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-bold ${TONE[info.tone]}`}>{info.label}</span>
                </div>
                {r.reports > 0 && (
                  <p className="rounded bg-red-100 px-2 py-1 text-xs text-red-900 dark:bg-red-950/50 dark:text-red-200">
                    بلاغ من {r.last_report_by ?? "موظف"} · {whenTripoli(r.last_report_at)}{r.report_branches?.length ? ` · ${r.report_branches.map(branchLabel).join("، ")}` : ""}
                    {r.reports > 1 && ` · ${r.reports} بلاغات`}{r.last_report_note && ` — «${r.last_report_note}»`}
                  </p>
                )}
                <p className="text-xs">{why(r)}</p>
                <p className="text-[11px] text-muted-foreground"><b>الحل:</b> {info.fix}</p>
                {r.note_status && (
                  <p className="text-[11px]">الإدارة: <b>{NOTE_STATUS[r.note_status] ?? r.note_status}</b>{r.note && ` — ${r.note}`}{r.note_by && ` · ${r.note_by}`} · {whenTripoli(r.note_at)}</p>
                )}
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => setCheck(r.tag)}>التفاصيل</Button>
                  {r.note_status !== "fixing" && <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => setNote.mutate({ tag: r.tag, status: "fixing" })}>قيد الإصلاح</Button>}
                  {!closed(r) && <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => {
                    const why = window.prompt("القطعة مش في المحل — شن صارلها؟ (اتباعت، رجعت للمورد، ضاعت…)") ?? null;
                    if (why !== null) setNote.mutate({ tag: r.tag, status: "not_in_shop", note: why });
                  }}>مش في المحل</Button>}
                  {!closed(r) && <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => setNote.mutate({ tag: r.tag, status: "ignore" })}>تجاهل</Button>}
                  {r.note_status && <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => setNote.mutate({ tag: r.tag, status: null })}>رجّعها مفتوحة</Button>}
                </div>
              </div>
            );
          })}
          {list.length > 150 && <p className="p-2 text-center text-xs text-muted-foreground">أول 150 — اختار فرع ولا سبب باش تشوف الباقي.</p>}
        </Card>
      )}
    </div>
  );
}

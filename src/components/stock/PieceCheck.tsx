// «شيّك قطعة»: الموظف يكتب ولا يمسح باركود القطعة قبل ما يقول للزبون «تمام» — ولو أمارسوفت قاله «No Stock»
// يعرف السبب فوراً (مستند إدخالها انمسح، في فرع ثاني، متباعة قبل…) وشن يدير، ويبلّغ الإدارة بضغطة.
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, ScanLine, Search, Send } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import TagScanDialog from "@/components/TagScanDialog";
import PieceHistory from "@/components/stock/PieceHistory";
import RecentChanges from "@/components/stock/RecentChanges";
import { useAuth } from "@/hooks/useAuth";
import { sb, branchLabel, BRANCH_NAMES, formatTripoli } from "@/lib/amarsoft";
import { REASONS, TONE, verdict, machineLabel, whenTripoli, NOTE_STATUS, moveLabel, movementBranches, hasMovements, isLive, type CheckResult } from "@/lib/stockIssues";
import { supabase } from "@/integrations/supabase/client";
import { getImageUrl, getThumbUrl } from "@/lib/constants";
import { Link } from "react-router-dom";

type AppPiece = { id: string; name: string; branch: { name: string } | null; images: { id: string; storage_path: string; thumb_path: string | null; sort_order: number | null }[] };

const BRANCHES = Object.keys(BRANCH_NAMES).filter((b) => b !== "04");
type Suggestion = { tag: string; branch_code: string; in_stock: boolean; type_name: string | null; karat: string | null; grams_in: number | null; sold_on: string | null };

/** أرقام عربية (١٢٣) وفارسية (۱۲۳) ← 0-9، والفاصلة العربية (٫) والفاصلة (,) ← نقطة. */
const normDigits = (v: string) => v
  .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x660))
  .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x6f0))
  .replace(/[\u066B,\u060C]/g, ".");

export default function PieceCheck({ initialTag = "" }: { initialTag?: string }) {
  const qc = useQueryClient();
  const { roles } = useAuth();
  // السجل الكامل (مين مسّ القطعة، فواتيرها وتعديلها…) للإدارة والمشرفين والمدراء.
  const canHistory = roles.includes("admin") || roles.includes("supervisor") || roles.includes("manager");
  const [input, setInput] = useState(initialTag);
  const [tag, setTag] = useState(initialTag);
  const [scan, setScan] = useState(false);
  const [branch, setBranch] = useState<string | null>(null);
  const [note, setNote] = useState("");
  useEffect(() => { if (initialTag) { setInput(initialTag); setTag(initialTag); } }, [initialTag]);

  // بحث بجزء من الرقم وهو يكتب (مثلاً 1713 ← 02001713، 01001713…) — بعد ما يوقف شوية.
  const digits = input.replace(/\D/g, "");
  const [typed, setTyped] = useState(digits);
  useEffect(() => { const h = setTimeout(() => setTyped(digits), 250); return () => clearTimeout(h); }, [digits]);
  const picked = !!tag && input.trim() === tag.trim();
  // وزن بدل رقم: قطعة ليبلها طاح ولا عليها ليبل قطعة ثانية — نلقوها بوزنها. يا تختار «بالوزن»، يا تكتب فاصلة (35.42).
  const [mode, setMode] = useState<"tag" | "weight">("tag");
  const grams = mode === "weight" || input.includes(".") ? Number(input.replace(/[^\d.]/g, "")) : NaN;
  const isWeight = grams > 0 && grams < 2000;
  const [karat, setKarat] = useState<string | null>(null);
  const [typedW, setTypedW] = useState(grams);
  useEffect(() => { const h = setTimeout(() => setTypedW(grams), 300); return () => clearTimeout(h); }, [grams]);
  const byWeight = useQuery({
    queryKey: ["stock-weight-search", typedW, karat],
    enabled: isWeight && typedW > 0,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await sb.rpc("stock_weight_search", { p_grams: typedW, p_karat: karat, p_tol: 0.05 });
      if (error) throw error;
      return (data ?? []) as (Suggestion & { diff: number; received_on: string | null })[];
    },
  });
  const sugg = useQuery({
    queryKey: ["stock-tag-search", typed],
    enabled: !isWeight && typed.length >= 3 && typed.length < 8,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await sb.rpc("stock_tag_search", { p_q: typed, p_limit: 15 });
      if (error) throw error;
      return (data ?? []) as Suggestion[];
    },
  });
  const pick = (t: string) => { setInput(t); setTag(t); };

  const q = useQuery({
    queryKey: ["stock-tag-check", tag],
    enabled: tag.replace(/\D/g, "").length >= 5 || tag.trim().length >= 3,
    queryFn: async () => {
      const { data, error } = await sb.rpc("stock_tag_check", { p_tag: tag });
      if (error) throw error;
      return data as CheckResult;
    },
  });
  const r = q.data;
  const here = branch ?? r?.my_branch ?? null;
  const v = r ? verdict(r, here) : null;
  const info = v ? REASONS[v] : null;
  const row = r?.stock.find(isLive) ?? r?.stock[0];
  // انمسح مستندها؟ نشوفو لو تدخّلت قطعة شبهها بباركود جديد.
  const repl = useQuery({
    queryKey: ["stock-tag-replacement", r?.tag],
    enabled: v === "entry_deleted",
    queryFn: async () => ((await sb.rpc("stock_tag_replacement", { p_tag: r!.tag })).data ?? null) as { tag: string; grams: number; received_on: string } | null,
  });

  // صور القطعة في التطبيق بنفس الباركود — تربط اللي في أمارسوفت باللي في الفترينة (نشوفو القطعة نفسها).
  const pics = useQuery({
    queryKey: ["piece-check-photos", r?.tag],
    enabled: !!r?.tag,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("products")
        .select("id,name,branch:branches(name),images:product_images(id,storage_path,thumb_path,sort_order)")
        .eq("barcode_value", r!.tag);
      if (error) throw error;
      return (data ?? []) as unknown as AppPiece[];
    },
  });

  const report = useMutation({
    mutationFn: async () => {
      const { error } = await sb.from("stock_issue_reports").insert({ tag: r!.tag, branch_code: here, note: note.trim() || null });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("وصل البلاغ للإدارة"); setNote(""); qc.invalidateQueries({ queryKey: ["stock-tag-check", tag] }); qc.invalidateQueries({ queryKey: ["stock-issues"] }); },
    onError: (e: Error) => toast.error(e.message),
  });

  // «ابحث»: الرقم كامل (8 أرقام) يتشيّك طول؛ جزء من الرقم: لو طلعت قطعة وحدة نشيّكوها، ولو أكثر يختار من القائمة.
  const go = () => {
    const list = sugg.data ?? [];
    if (isWeight) { const w = byWeight.data ?? []; if (w.length === 1) pick(w[0].tag); return; }
    if (digits.length >= 8 || !digits) return pick(input.trim());
    const exact = list.find((x) => x.tag === digits.padStart(8, "0"));
    if (exact) return pick(exact.tag);
    if (list.length === 1) return pick(list[0].tag);
    if (!list.length && !sugg.isFetching) pick(input.trim());
  };

  return (
    <div className="space-y-3">
      <Card className="p-3 space-y-2">
        <p className="font-bold">شيّك قطعة</p>
        <p className="text-xs text-muted-foreground">اكتب ولا امسح باركود القطعة — يقولك موجودة في أمارسوفت ولا لا، وليش لو مش موجودة، وشن تدير.</p>
        <div className="flex gap-1.5">
          {/* decimal: لوحة الأرقام في الآيفون فيها فاصلة. الأرقام العربية (١٢) والفاصلة العربية (٫) تتحوّل. */}
          <Input inputMode="decimal" dir="ltr" placeholder={mode === "weight" ? "الوزن، مثلاً 11.84" : "الرقم (1880) ولا الوزن (35.42)"} value={input} onChange={(e) => setInput(normDigits(e.target.value))}
            onKeyDown={(e) => e.key === "Enter" && go()} className="h-11 text-lg tabular-nums" />
          <Button className="h-11 shrink-0" onClick={go}><Search className="size-4" /></Button>
          <Button className="h-11 shrink-0" variant="outline" onClick={() => setScan(true)} aria-label="مسح بالكاميرا"><ScanLine className="size-4" /></Button>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <Button size="sm" className="h-8" variant={mode === "tag" ? "default" : "outline"} onClick={() => setMode("tag")}>بالرقم (الباركود)</Button>
          <Button size="sm" className="h-8" variant={mode === "weight" ? "default" : "outline"} onClick={() => setMode("weight")}>بالوزن (جم)</Button>
        </div>
        {mode === "weight" && !isWeight && <p className="text-[11px] text-muted-foreground">اكتب وزن القطعة اللي في يدك (مثلاً 11.84) — يطلعلك كل القطع في أمارسوفت اللي بنفس الوزن.</p>}
        {isWeight && (
          <div className="space-y-1.5 rounded-lg border p-2">
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-muted-foreground">قطع وزنها {grams} جم (±0.05):</span>
              {[null, "18", "21"].map((k) => (
                <Button key={k ?? "all"} size="sm" variant={karat === k ? "default" : "outline"} className="h-6 px-2 text-[11px]" onClick={() => setKarat(k)}>{k ? `عيار ${k}` : "الكل"}</Button>
              ))}
            </div>
            {byWeight.isFetching && !byWeight.data && <div className="flex justify-center py-2"><Loader2 className="size-4 animate-spin text-primary" /></div>}
            {byWeight.data && !byWeight.data.length && <p className="text-xs text-muted-foreground">ما فيش قطعة في أمارسوفت بالوزن هذا — يمكن الوزن تبدّل ولا القطعة ما تدخلتش.</p>}
            <div className="max-h-72 divide-y overflow-y-auto">
              {(byWeight.data ?? []).map((x) => (
                <button key={x.tag} type="button" onClick={() => pick(x.tag)} className="flex w-full items-center justify-between gap-2 p-2 text-right active:bg-muted">
                  <div className="min-w-0">
                    <p className="font-bold tabular-nums" dir="ltr">{x.tag}</p>
                    <p className="truncate text-[11px] text-muted-foreground">{x.type_name ?? "—"} · عيار {x.karat ?? "—"} · <b>{x.grams_in} جم</b> · {branchLabel(x.branch_code)}{x.received_on ? ` · دخلت ${x.received_on}` : ""}</p>
                  </div>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${x.in_stock ? "bg-emerald-100 text-emerald-900" : x.sold_on ? "bg-slate-200 text-slate-800" : "bg-red-100 text-red-900"}`}>
                    {x.in_stock ? "موجودة" : x.sold_on ? "مبيوعة" : "مش موجودة"}
                  </span>
                </button>
              ))}
            </div>
            <p className="text-[11px] text-muted-foreground">لو القطعة اللي في يدك تطابق وحدة «موجودة» — غالباً هي، والليبل اللي عليها غلط: اطبعلها ليبلها الصحيح من أمارسوفت.</p>
          </div>
        )}
        {!isWeight && !picked && digits.length >= 3 && digits.length < 8 && (
          <div className="rounded-lg border">
            {sugg.isFetching && !sugg.data && <div className="flex justify-center py-3"><Loader2 className="size-4 animate-spin text-primary" /></div>}
            {sugg.data && !sugg.data.length && <p className="p-2 text-xs text-muted-foreground">ما فيش قطعة فيها «{digits}».</p>}
            {!!sugg.data?.length && (
              <div className="max-h-72 divide-y overflow-y-auto">
                {sugg.data.map((x) => {
                  const i = x.tag.indexOf(typed);
                  return (
                    <button key={x.tag} type="button" onClick={() => pick(x.tag)} className="flex w-full items-center justify-between gap-2 p-2 text-right active:bg-muted">
                      <div className="min-w-0">
                        <p className="font-bold tabular-nums" dir="ltr">
                          {i < 0 ? x.tag : <>{x.tag.slice(0, i)}<span className="rounded bg-amber-200 px-0.5 text-amber-950">{x.tag.slice(i, i + typed.length)}</span>{x.tag.slice(i + typed.length)}</>}
                        </p>
                        <p className="truncate text-[11px] text-muted-foreground">{x.type_name ?? "—"} · عيار {x.karat ?? "—"} · {x.grams_in ?? "—"} جم · {branchLabel(x.branch_code)}</p>
                      </div>
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${x.in_stock ? "bg-emerald-100 text-emerald-900" : x.sold_on ? "bg-slate-200 text-slate-800" : "bg-red-100 text-red-900"}`}>
                        {x.in_stock ? "موجودة" : x.sold_on ? "مبيوعة" : "مش موجودة"}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
        {!r?.my_branch && (
          <div className="flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
            <span className="shrink-0 self-center text-xs text-muted-foreground">أنت في:</span>
            {BRANCHES.map((b) => <Button key={b} size="sm" variant={branch === b ? "default" : "outline"} className="h-7 shrink-0 text-xs" onClick={() => setBranch(b)}>{branchLabel(b)}</Button>)}
          </div>
        )}
      </Card>
      {/* قبل ما تبحث: آخر القطع اللي صارلها حاجة (للإدارة). */}
      {canHistory && !input.trim() && <RecentChanges onPick={(t) => { pick(t); window.scrollTo({ top: 0, behavior: "smooth" }); }} />}
      {canHistory && !!input.trim() && (
        <Button variant="outline" size="sm" onClick={() => { setInput(""); setTag(""); }}>← آخر التغييرات</Button>
      )}
      {scan && <TagScanDialog onDetect={(t) => { setScan(false); pick(t); }} onClose={() => setScan(false)} />}

      {q.isFetching && !r && <div className="flex justify-center py-8"><Loader2 className="size-6 animate-spin text-primary" /></div>}
      {q.error && <Card className="p-3 text-sm text-destructive">ما قدرناش نشيّكوا: {(q.error as Error).message}</Card>}

      {r && info && (
        <>
          <Card className={`border-2 p-3 space-y-1.5 ${TONE[info.tone]}`}>
            <div className="flex items-center justify-between gap-2">
              <p className="text-lg font-black tabular-nums" dir="ltr">{r.tag}</p>
              <span className="text-sm font-bold">{info.label}</span>
            </div>
            {row && <p className="text-sm">{row.type ?? "—"} · عيار {row.karat ?? "—"} · {row.grams_in} جم · دخلت {row.received_on ?? "—"}</p>}
            <p className="text-sm">{info.why}</p>
            {/* ما فيش «تبدّلت»: كانت صفر من أول قراءة لمخزون أمارسوفت، فالسبب قبل المتابعة — يبان بس في أمارسوفت نفسه. */}
            {v === "zeroed" && !r.stock.some((s) => s.changed_at) && (
              <p className="text-xs">ما نعرفوش متى تصفّرت: كانت صفر من أول ما بدينا نقروا مخزون أمارسوفت، يعني صارت قبل المتابعة. شوف حركتها في أمارسوفت نفسه (مستند الإدخال TSF {Number(r.tag.slice(2)) || "—"}).</p>
            )}
            {v === "elsewhere" && <p className="text-sm font-semibold">محسوبة على: {r.stock.filter(isLive).map((s) => branchLabel(s.branch)).join("، ")}</p>}
            {hasMovements(r) && (() => {
              // رصيد أمارسوفت المخزّن فيه أغلاط؛ حركات القطعة (إدخال، بيع، تحويل…) هي الأصح.
              const mv = movementBranches(r);
              const amar = r.stock.filter((s) => s.in_stock).map((s) => s.branch);
              const last = [...r.stock].filter((s) => s.mv_last_on).sort((a, b) => (b.mv_last_on ?? "").localeCompare(a.mv_last_on ?? ""))[0];
              const differs = mv.join() !== amar.join();
              return (
                <p className={`rounded p-2 text-sm ${differs ? "bg-white/70 font-semibold dark:bg-black/20" : ""}`}>
                  حسب حركاتها: {mv.length ? <>موجودة في {mv.map(branchLabel).join("، ")}</> : "طالعة من المخزون"}
                  {last && <> · آخر حركة: {moveLabel(last.mv_last_type, last.mv_last_no, last.mv_last_on)}</>}
                  {differs && <span className="block text-xs font-normal">رصيد أمارسوفت المخزّن يقول غير هكي ({amar.length ? amar.map(branchLabel).join("، ") : "مش موجودة"}) — الخانة هذي غلط، لكن ما تأثرش على البيع: أمارسوفت يبيع حسب الحركات.</span>}
                </p>
              );
            })()}
            {repl.data ? (
              <p className="rounded bg-emerald-100 p-2 text-sm text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
                القطعة غالباً <b>انعادت بباركود جديد</b>: <b dir="ltr">{repl.data.tag}</b> ({repl.data.grams} جم، دخلت {repl.data.received_on}). <b>بيعها بالرقم الجديد</b>،
                وبدّل الليبل القديم اللي عليها بالجديد.
                <button type="button" className="mr-1 underline" onClick={() => pick(repl.data!.tag)}>شيّك الرقم الجديد</button>
              </p>
            ) : <p className="text-sm"><b>شن تدير:</b> {info.fix}</p>}
            {v !== "in_stock" && <p className="text-xs">للزبون: «القطعة محتاجة تتسجّل من جديد في المنظومة، دقايق ونجهزوها» — وبلّغ الإدارة من تحت.</p>}
            {r.note && <p className="text-xs">الإدارة: {NOTE_STATUS[r.note.status] ?? r.note.status}{r.note.note ? ` — ${r.note.note}` : ""}</p>}
          </Card>

          {!!pics.data?.length && (
            <Card className="p-3 space-y-2 text-sm">
              <p className="font-bold">صورها في التطبيق</p>
              {pics.data.map((p) => (
                <div key={p.id} className="space-y-1">
                  <Link to={`/products/${p.id}`} className="block text-xs font-semibold underline">{p.name}{p.branch?.name ? ` · ${p.branch.name}` : ""}</Link>
                  <div className="flex gap-1.5 overflow-x-auto pb-1">
                    {[...p.images].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)).map((im) => (
                      <a key={im.id} href={getImageUrl(im.storage_path) ?? undefined} target="_blank" rel="noreferrer" className="shrink-0">
                        <img src={getThumbUrl(im) ?? undefined} alt="" loading="lazy" className="size-20 rounded-md border object-cover" />
                      </a>
                    ))}
                    {!p.images.length && <p className="text-xs text-muted-foreground">ما عندهاش صور.</p>}
                  </div>
                </div>
              ))}
            </Card>
          )}

          <Card className="p-3 space-y-2 text-sm">
            <p className="font-bold">التفاصيل</p>
            <div className="space-y-0.5">
              <p className="text-xs font-semibold text-muted-foreground">في مخزون أمارسوفت</p>
              {!r.stock.length && <p className="text-xs">ما فيش.</p>}
              {r.stock.map((s, i) => (
                <p key={i} className="text-xs">
                  {branchLabel(s.branch)}: {isLive(s) ? <span className="text-emerald-700">موجودة ({Number(s.grams) || s.mv_grams || s.grams_in} جم)</span> : <span className="text-red-600">مش موجودة</span>}
                  {s.sold_on && ` · مبيوعة ${s.sold_on}`}{s.changed_at && ` · تبدّلت ${whenTripoli(s.changed_at)}`}
                  {s.mv_pcs != null && <> · حسب الحركات: {s.mv_pcs > 0 ? <span className="text-emerald-700">موجودة</span> : <span className="text-red-600">طالعة</span>} (آخر حركة {moveLabel(s.mv_last_type, s.mv_last_no, s.mv_last_on)})</>}
                </p>
              ))}
            </div>
            <div className="space-y-0.5">
              <p className="text-xs font-semibold text-muted-foreground">مستند إدخالها (TSF {Number(r.tag.slice(2)) || "—"})</p>
              {!r.entry.length && <p className="text-xs">ما عندناش حركة عليه.</p>}
              {r.entry.map((e, i) => (
                <p key={i} className={`text-xs ${e.status === "D" ? "font-semibold text-red-600" : ""}`}>
                  {e.status === "D" ? "انمسح" : e.status === "E" ? "تعدّل" : e.status === "A" ? "تزاد" : e.status} · {whenTripoli(e.at)} · {machineLabel(e.machine)}
                </p>
              ))}
            </div>
            <div className="space-y-0.5">
              <p className="text-xs font-semibold text-muted-foreground">فواتير البيع</p>
              {!r.invoices.length && <p className="text-xs">ما تباعتش ولا مرة.</p>}
              {r.invoices.map((x, i) => (
                <p key={i} className={`text-xs ${x.deleted ? "text-red-600" : ""}`}>
                  فاتورة {x.no} · {branchLabel(x.branch)} · {x.seller ?? "—"} · {whenTripoli(x.at)}{x.grams != null && ` · ${x.grams} جم`}{x.deleted && " · انمسحت"}
                </p>
              ))}
              {r.returns.map((x, i) => <p key={`r${i}`} className="text-xs text-emerald-700">رجوع: فاتورة {x.no} · {branchLabel(x.branch)} · {whenTripoli(x.at)}</p>)}
            </div>
            <p className="text-[11px] text-muted-foreground">آخر تحديث لمخزون أمارسوفت: {formatTripoli(r.stock_synced_at)}</p>
          </Card>

          {canHistory && <PieceHistory tag={r.tag} />}

          {v !== "in_stock" && (
            <Card className="p-3 space-y-2">
              <p className="font-bold text-sm">بلّغ الإدارة</p>
              {r.reports > 0 && <p className="text-xs text-muted-foreground">تبلّغ عليها {r.reports} مرة قبل.</p>}
              <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="ملاحظة (اختياري): الزبون مستني، القطعة في الفترينة…" />
              <Button className="w-full gap-1.5" disabled={report.isPending || !here} onClick={() => report.mutate()}>
                <Send className="size-4" />{here ? `بلّغ — القطعة في ${branchLabel(here)}` : "اختار فرعك فوق"}
              </Button>
            </Card>
          )}
        </>
      )}
    </div>
  );
}

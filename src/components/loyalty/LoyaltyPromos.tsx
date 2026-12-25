// «عروض الولاء» (الإدارة بس): العروض المؤقتة (جدول loyalty_promos) — الشغال، الجاي، واللي وفى. عرض جديد، تعديل،
// وإنهاء مبكر، مع معاينة خصم كل مستوى والشريط اللي يشوفوه الموظفين. الأيام بتوقيت طرابلس وآخر يوم داخل.
// اللي وفى يقعد وما يتعدّلش: الفواتير القديمة تنحسب بيه. القواعد في lib/loyaltyPromoAdmin.ts، والقفل الحقيقي RLS.
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CircleStop, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useConfirm } from "@/components/ConfirmDialogProvider";
import { PROMO_BOX, PromoLine } from "@/components/loyalty/PromoBanner";
import PromoResult from "@/components/loyalty/PromoResult";
import { useAuth } from "@/hooks/useAuth";
import { TZ, sb, tripoliToday } from "@/lib/amarsoft";
import { TIERS } from "@/lib/loyalty";
import type { Promo } from "@/lib/loyaltyPromo";
import {
  MAX_EXTRA_PCT, MAX_LABEL, dayCount, draftError, draftToRow, endedMidDay, firstDay, lastDay, levelPreview, overlapping, peakExtra,
  promoState, toDraft, type CardDiscounts, type PromoDraft, type PromoRow, type PromoState,
} from "@/lib/loyaltyPromoAdmin";

const GROUPS: { state: PromoState; title: string; empty?: string }[] = [
  { state: "active", title: "شغال توا", empty: "ما فيش عرض شغال توا." },
  { state: "upcoming", title: "جاي" },
  { state: "past", title: "وفى" },
];
const dm = (ymd: string) => ymd.split("-").reverse().join("/");
const hm = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
const days = (n: number) => (n === 1 ? "يوم واحد" : n === 2 ? "يومين" : n <= 10 ? `${n} أيام` : `${n} يوم`);
const rangeText = (from: string, to: string) => (from === to ? `يوم ${dm(from)}` : `من ${dm(from)} لين ${dm(to)}`) + ` (${days(dayCount(from, to))})`;
const names = (list: PromoRow[]) => list.map((p) => `«${p.label}» ${Number(p.extra_pct)}%`).join(" و");

export default function LoyaltyPromos() {
  const { roles } = useAuth();
  if (!roles.includes("admin")) return <Card className="p-4 text-sm text-muted-foreground">العروض للإدارة بس.</Card>;
  return <Promos />;
}

function Promos() {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const [editing, setEditing] = useState<Promo | "new" | null>(null);
  const [busy, setBusy] = useState(false);
  // كل العروض من أول واحد (usePromos متاع الموظفين تجيب آخر 45 يوم بس)، والغلط يبان بدل قائمة فاضية.
  const q = useQuery({
    queryKey: ["loyalty-promos", "all"],
    queryFn: async () => {
      const { data, error } = await sb.from("loyalty_promos").select("id, label, extra_pct, starts_at, ends_at").order("starts_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Promo[];
    },
    refetchInterval: 60_000,
  });
  const settings = useQuery({
    queryKey: ["loyalty-settings"],
    queryFn: async () => {
      const { data, error } = await sb.from("loyalty_settings").select("*").eq("id", 1).single();
      if (error) throw error;
      return data as CardDiscounts;
    },
  });

  // write ترجّع السطور اللي تبدّلت: صفر سطور = العرض تبدّلت حالته ولا ما فيش صلاحية (RLS ما ترجّعش غلط).
  const run = async (write: () => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>, done: string) => {
    setBusy(true);
    try {
      const { data, error } = await write();
      if (error) { toast.error(`ما تمّتش: ${error.message}`); return false; }
      if (!data?.length) { toast.error("ما تمّتش: العرض تبدّل ولا ما عندكش صلاحية. حدّثنا القائمة، شوفها وعاود."); return false; }
      toast.success(done);
      return true;
    } catch (e) {
      toast.error(`ما تمّتش: ${(e as Error).message}`);
      return false;
    } finally {
      setBusy(false);
      qc.invalidateQueries({ queryKey: ["loyalty-promos"] }); // القائمة هذي وشريط الموظفين وحسبة الخصم
    }
  };

  const save = async (draft: PromoDraft, original: Promo | null) => {
    const err = draftError(draft, original);
    if (err) return toast.error(err);
    const row = draftToRow(draft, original);
    const others = (q.data ?? []).filter((p) => p.id !== original?.id);
    const hit = overlapping(row, others);
    const live = !!original && promoState(original) === "active";
    const warn = [
      hit.length ? `يتداخل مع ${names(hit)}: النسب تنجمع وتوصل الزيادة لـ ${peakExtra(row, others)}%.` : "",
      live && row.extra_pct !== Number(original.extra_pct) ? `العرض شغال: الفواتير اللي انباعت من أول العرض تتعاود حسبتها بـ ${row.extra_pct}% بدل ${Number(original.extra_pct)}%.` : "",
    ].filter(Boolean);
    if (warn.length && !(await confirm({ title: "متأكد؟", description: warn.join(" "), confirmLabel: "احفظ العرض" }))) return;
    const now = new Date().toISOString();
    const ok = await run(() => {
      if (!original) return sb.from("loyalty_promos").insert(row).select("id");
      // الشرط على الوقت: لو العرض بدا ولا وفى والفورم مفتوح، ما يتبدّلش شي.
      const u = sb.from("loyalty_promos").update(row).eq("id", original.id).gt("ends_at", now);
      return (live ? u : u.gt("starts_at", now)).select("id");
    }, original ? "تم حفظ العرض" : "تم إضافة العرض");
    if (ok) setEditing(null);
  };

  const stop = async (p: Promo) => {
    if (!(await confirm({
      title: `توقّف عرض «${p.label}» توا؟`,
      description: "من توا الخصم يرجع خصم البطاقة بس. الفواتير اللي انباعت قبل تقعد بخصم العرض، والعرض يقعد في «وفى».",
      confirmLabel: "وقّف العرض", destructive: true,
    }))) return;
    const now = new Date().toISOString();
    if (await run(() => sb.from("loyalty_promos").update({ ends_at: now }).eq("id", p.id).lt("starts_at", now).gt("ends_at", now).select("id"), "وقف العرض")) setEditing(null);
  };

  // العرض اللي ما بداش ما دخل في ولا فاتورة، فإلغاءه يحذفه؛ الشرط على الوقت يمنع حذف عرض بدا.
  const cancel = async (p: Promo) => {
    if (!(await confirm({ title: `تلغي عرض «${p.label}»؟`, description: "العرض ما بداش، فينحذف من القائمة.", confirmLabel: "الغي العرض", cancelLabel: "لا، خليه", destructive: true }))) return;
    if (await run(() => sb.from("loyalty_promos").delete().eq("id", p.id).gt("starts_at", new Date().toISOString()).select("id"), "تلغى العرض")) setEditing(null);
  };

  if (q.isLoading) return <div className="flex justify-center py-12"><Loader2 className="size-6 animate-spin text-primary" /></div>;
  if (!q.data) return (
    <Card className="space-y-2 p-4 text-sm">
      <p className="text-destructive">ما قدرناش نجيبو العروض: {(q.error as Error)?.message ?? "—"}</p>
      <Button variant="outline" onClick={() => q.refetch()}>عاود</Button>
    </Card>
  );
  const all = q.data;

  return (
    <div className="space-y-4">
      {editing
        ? <PromoForm key={editing === "new" ? "new" : editing.id} original={editing === "new" ? null : editing} all={all}
            settings={settings.data} busy={busy} onSave={save} onClose={() => setEditing(null)} />
        : <Button className="h-11 w-full gap-1.5" onClick={() => setEditing("new")}><Plus className="size-4" />عرض جديد</Button>}

      {GROUPS.map(({ state, title, empty }) => {
        const list = all.filter((p) => promoState(p) === state);
        if (state === "upcoming") list.reverse(); // الأقرب أول
        if (!list.length && !empty) return null;
        return (
          <section key={state} className="space-y-2" aria-label={title}>
            <h2 className="font-bold">{title}</h2>
            {!list.length && <p className="text-sm text-muted-foreground">{empty}</p>}
            {list.map((p) => {
              const hit = overlapping(p, all.filter((o) => o.id !== p.id));
              return (
                <Card key={p.id} className="space-y-2 p-3">
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="break-words font-bold">{p.label}</p>
                      <p className="text-sm tabular-nums text-muted-foreground">
                        {rangeText(firstDay(p), lastDay(p))}{endedMidDay(p) && ` · وقف الساعة ${hm(p.ends_at)}`}
                      </p>
                    </div>
                    <p className="shrink-0 text-xl font-black tabular-nums text-primary">{Number(p.extra_pct)}%<span className="ms-1 text-xs font-normal text-muted-foreground">زيادة</span></p>
                  </div>
                  {hit.length > 0 && state !== "past" && (
                    <Warn>يتداخل مع {names(hit)}: النسب تنجمع وتوصل الزيادة لـ {peakExtra(p, all.filter((o) => o.id !== p.id))}%.</Warn>
                  )}
                  {settings.data && (
                    <p className="text-xs text-muted-foreground">
                      {levelPreview(settings.data, Number(p.extra_pct)).filter((l) => l.base > 0).map((l) => `${l.label} ${l.base}% ← ${l.total}%`).join(" · ")}
                    </p>
                  )}
                  {state !== "upcoming" && <PromoResult promo={p} />}
                  {state !== "past" && (
                    <div className="flex flex-wrap gap-2">
                      <Button variant="outline" className="gap-1.5" disabled={busy} onClick={() => setEditing(p)}><Pencil className="size-4" />عدّل</Button>
                      {state === "active"
                        ? <Button variant="outline" className="gap-1.5 text-destructive" disabled={busy} onClick={() => stop(p)}><CircleStop className="size-4" />وقّف العرض توا</Button>
                        : <Button variant="outline" className="gap-1.5 text-destructive" disabled={busy} onClick={() => cancel(p)}><Trash2 className="size-4" />الغي العرض</Button>}
                    </div>
                  )}
                </Card>
              );
            })}
            {state === "past" && <p className="text-xs text-muted-foreground">العروض اللي وفت تقعد هنا وما تتعدّلش: الفواتير القديمة تنحسب بيها.</p>}
          </section>
        );
      })}
    </div>
  );
}

const Warn = ({ children }: { children: React.ReactNode }) => (
  <p role="alert" className="flex items-start gap-1.5 rounded-lg bg-amber-100 p-2 text-sm text-amber-900"><AlertTriangle className="mt-0.5 size-4 shrink-0" /><span>{children}</span></p>
);

function PromoForm({ original, all, settings, busy, onSave, onClose }: {
  original: Promo | null; all: Promo[]; settings?: CardDiscounts; busy: boolean;
  onSave: (d: PromoDraft, original: Promo | null) => void; onClose: () => void;
}) {
  const today = tripoliToday();
  const [d, setD] = useState<PromoDraft>(() => (original ? toDraft(original) : { label: "", pct: "", from: today, to: today }));
  const [tried, setTried] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.scrollIntoView?.({ block: "nearest" }); }, []);

  const live = !!original && promoState(original) === "active";
  const err = draftError(d, original);
  const row = err ? null : draftToRow(d, original);
  const others = all.filter((p) => p.id !== original?.id);
  const hit = row ? overlapping(row, others) : [];
  const peak = row ? peakExtra(row, others) : 0;
  const set = (patch: Partial<PromoDraft>) => setD((x) => ({ ...x, ...patch }));

  return (
    <Card ref={box} className="p-3">
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); setTried(true); if (!err) onSave(d, original); }}>
        <h2 className="font-bold">{original ? `تعديل «${original.label}»` : "عرض جديد"}</h2>
        <div className="space-y-1">
          <Label htmlFor="promo-label">اسم العرض (يشوفوه الموظفين)</Label>
          <Input id="promo-label" value={d.label} maxLength={MAX_LABEL} placeholder="مثلاً: بضاعة جديدة" className="h-11" onChange={(e) => set({ label: e.target.value })} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="promo-pct">زيادة على خصم البطاقة % ({MAX_EXTRA_PCT} بالكثير)</Label>
          <Input id="promo-pct" value={d.pct} inputMode="decimal" placeholder="2" className="h-11" onChange={(e) => set({ pct: e.target.value })} />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className="min-w-0 space-y-1">
            <Label htmlFor="promo-from">أول يوم</Label>
            <Input id="promo-from" type="date" value={d.from} min={live ? undefined : today} disabled={live} className="h-11"
              onChange={(e) => set({ from: e.target.value, ...(d.to < e.target.value ? { to: e.target.value } : {}) })} />
          </div>
          <div className="min-w-0 space-y-1">
            <Label htmlFor="promo-to">آخر يوم (داخل)</Label>
            <Input id="promo-to" type="date" value={d.to} min={d.from > today ? d.from : today} className="h-11" onChange={(e) => set({ to: e.target.value })} />
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          {row && `${rangeText(d.from, d.to)}. `}بتوقيت طرابلس: من 00:00 أول يوم لين نص الليل في آخر يوم.
          {!live && d.from === today && " يبدا من أول اليوم، فحتى فواتير اليوم اللي انباعت قبل تنحسب بيه."}
        </p>

        {hit.length > 0 && <Warn>يتداخل مع {names(hit)}: النسب تنجمع وتوصل الزيادة لـ {peak}%.</Warn>}

        {row && (
          <div className="space-y-2 rounded-lg border p-2" data-testid="promo-preview">
            <p className="text-xs font-semibold">خصم كل بطاقة وقت العرض</p>
            {settings ? (
              <div className="grid grid-cols-3 gap-2 text-center">
                {levelPreview(settings, row.extra_pct).map((l) => (
                  <div key={l.tier} data-testid={`level-${l.tier}`} className="rounded-lg bg-muted/50 py-2">
                    <span className={`rounded-full px-2 py-0.5 text-xs ${TIERS[l.tier].badge}`}>{l.label}</span>
                    <p className="mt-1 text-xl font-black tabular-nums">{l.total}%</p>
                    <p className="text-[11px] tabular-nums text-muted-foreground">{l.base > 0 ? `${l.base}% + ${row.extra_pct}%` : "بلا خصم"}</p>
                    {hit.length > 0 && l.base > 0 && <p className="text-[11px] font-semibold tabular-nums">مع التداخل: {l.base + peak}%</p>}
                  </div>
                ))}
              </div>
            ) : <p className="text-xs text-muted-foreground">خصم المستويات ما وصلش — شوف «القواعد».</p>}
            <p className="text-xs font-semibold">الشريط اللي يشوفوه الموظفين</p>
            <div className={PROMO_BOX}><PromoLine promo={row} /></div>
          </div>
        )}

        {tried && err && <p role="alert" className="text-sm text-destructive">{err}</p>}
        <div className="flex gap-2">
          <Button type="submit" className="h-11 flex-1" disabled={busy}>{busy ? <Loader2 className="size-4 animate-spin" /> : original ? "احفظ التعديل" : "أضف العرض"}</Button>
          <Button type="button" variant="outline" className="h-11" disabled={busy} onClick={onClose}>رجوع</Button>
        </div>
      </form>
    </Card>
  );
}

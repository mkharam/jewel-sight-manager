// الساعات: منظومة كاملة بعيدة على بضاعة الذهب (جدول watches وما حوله)، والأسعار بالدولار.
// الموظف يشوف الساعات وأسعارها وفروعها؛ مشرف الفرع يبيع ويقبض دفعات ويسجّل الرد في فرعه؛ التكلفة والمورد للإدارة بس.
// أمارسوفت ما فيهش ساعات توا: watches_amarsoft() يلقاها وحده لما ينضاف باركود أو ينكتب السيريال في الفاتورة.
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Camera, Loader2, Pencil, Plus, Search, Trash2, Watch } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { isManagerOrAdmin, useAuth } from "@/hooks/useAuth";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useConfirm } from "@/components/ConfirmDialogProvider";
import { formatCurrency, normalizeDecimalInput } from "@/lib/constants";
import { formatTripoli, tripoliToday } from "@/lib/amarsoft";
import { compressImage, makeThumbnail } from "@/lib/image-compress";
import { removeUnreferencedFiles, uploadProductImage } from "@/lib/productImages";
import { activeSale, leftOf, matchesFilter, matchesSearch, paidOf, payState, usd, watchPhotoUrl, ownPhotos, type WatchFilter, type WatchSale } from "@/lib/watches";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any; // جداول الساعات مش في الأنواع المولّدة بعد.

type Gender = "men" | "women" | "unisex";
type Status = "available" | "reserved" | "sold";
type WatchRow = {
  id: string; list_no: string | null; brand: string; model: string | null; code: string | null; reference: string | null;
  gender: Gender | null; movement: string | null; color: string | null; size_mm: number | null; condition: "new" | "used" | null;
  card_date: string | null; received_on: string | null; price_usd: number | null; status: Status; branch_id: string | null;
  amarsoft_tag: string | null; notes: string | null; check_note: string | null; photo_path: string | null; thumb_path: string | null; photo_is_model: boolean;
  branch: { name: string } | null;
};
type Cost = { watch_id: string; cost_usd: number | null; supplier: string | null; note: string | null };
type Branch = { id: string; name: string };
type AmarRow = { watch_id: string; source: "stock" | "sale" | "return"; branch_code: string; doc_no: string; on_date: string | null; at_time: string | null; customer: string | null; seller: string | null; amount_lyd: number | null; in_stock: boolean | null };

const GENDER: Record<Gender, string> = { men: "رجالي", women: "نسائي", unisex: "للجنسين" };
const CONDITION = { new: "جديدة", used: "مستعملة" } as const;
const STATUS: Record<Status, { label: string; cls: string }> = {
  available: { label: "موجودة", cls: "bg-status-available text-white" },
  reserved: { label: "محجوزة", cls: "bg-status-reserved text-white" },
  sold: { label: "تباعت", cls: "bg-status-sold text-white" },
};
const METHOD: Record<string, string> = { cash: "كاش", card: "بطاقة", bank: "مصرف", other: "ثانية" };
const EVENT: Record<string, string> = { added: "انضافت", moved: "انتقلت", price: "تغيّر السعر", sold: "انباعت", returned: "رجعت", reserved: "انحجزت", unreserved: "تفك الحجز" };
const FILTERS: { key: WatchFilter; label: string; money?: boolean; manager?: boolean }[] = [
  { key: "stock", label: "الموجودة" }, { key: "reserved", label: "المحجوزة" }, { key: "sold", label: "المباعة" },
  { key: "owing", label: "باقي عليها فلوس", money: true }, { key: "unknown", label: "الدفع مش مسجّل", money: true },
  { key: "returned", label: "ردّها الزبون", money: true }, { key: "check", label: "تبي مراجعة", manager: true },
];

const title = (w: Pick<WatchRow, "brand" | "model" | "color">) => [w.brand, w.model, w.color].filter(Boolean).join(" · ");
const num = (v: string) => (v.trim() ? Number(v) : null);
const fail = (e: Error) => toast.error(e.message);
const refresh = (qc: ReturnType<typeof useQueryClient>) => qc.invalidateQueries({ queryKey: ["watches"] });

export default function Watches() {
  const { roles, profile } = useAuth();
  const canEdit = isManagerOrAdmin(roles);
  const isAdmin = roles.includes("admin");
  const seesMoney = isAdmin || roles.includes("manager");
  const [q, setQ] = useState("");
  const [branch, setBranch] = useState("all");
  const [filter, setFilter] = useState<WatchFilter>("stock");
  const [openId, setOpenId] = useState<string | null>(null);
  const [editing, setEditing] = useState<WatchRow | "new" | null>(null);

  const { data: rows = [], isLoading, error } = useQuery({
    queryKey: ["watches", "list"],
    queryFn: async () => {
      const { data, error } = await db.from("watches").select("*, branch:branches(name)").order("received_on", { ascending: false, nullsFirst: false }).order("list_no", { ascending: false }).limit(2000);
      if (error) throw error;
      return (data ?? []) as WatchRow[];
    },
  });
  const { data: sales = [] } = useQuery({
    queryKey: ["watches", "sales"], enabled: seesMoney,
    queryFn: async () => {
      const { data, error } = await db.from("watch_sales").select("*, payments:watch_payments(id,amount_usd,amount_lyd,method,paid_on,note)").order("created_at", { ascending: false }).limit(5000);
      if (error) throw error;
      return (data ?? []) as WatchSale[];
    },
  });
  const { data: costs = [] } = useQuery({
    queryKey: ["watches", "costs"], enabled: isAdmin,
    queryFn: async () => {
      const { data, error } = await db.from("watch_costs").select("watch_id,cost_usd,supplier,note").limit(2000);
      if (error) throw error;
      return (data ?? []) as Cost[];
    },
  });
  const { data: amar = [] } = useQuery({
    queryKey: ["watches", "amarsoft"], enabled: seesMoney, staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await db.rpc("watches_amarsoft");
      if (error) throw error;
      return (data ?? []) as AmarRow[];
    },
  });
  const { data: branchList = [] } = useQuery({
    queryKey: ["branches"],
    queryFn: async () => ((await supabase.from("branches").select("id,name").order("name")).data ?? []) as Branch[],
  });

  const salesBy = useMemo(() => {
    const m = new Map<string, WatchSale[]>();
    for (const s of sales) m.set(s.watch_id, [...(m.get(s.watch_id) ?? []), s]);
    return m;
  }, [sales]);
  const costBy = useMemo(() => new Map(costs.map((c) => [c.watch_id, c])), [costs]);
  const salesOf = (id: string) => salesBy.get(id) ?? [];

  const inBranch = rows.filter((w) => branch === "all" || (branch === "none" ? !w.branch_id : w.branch_id === branch));
  const countOf = (f: WatchFilter) => inBranch.filter((w) => matchesFilter(w, salesOf(w.id), f)).length;
  const term = q.trim();
  // البحث يدوّر في كل الساعات (الموجودة والمباعة)، بلا ما يبدّل الفلتر.
  const shown = inBranch.filter((w) => term
    ? matchesSearch(term, [w.list_no, w.code, w.reference, w.amarsoft_tag, w.brand, w.model, w.color, w.notes, costBy.get(w.id)?.supplier,
      ...salesOf(w.id).flatMap((s) => [s.customer_name, s.customer_phone, s.amarsoft_invoice])])
    : matchesFilter(w, salesOf(w.id), filter));

  const total = (list: (number | null | undefined)[]) => list.reduce<number>((t, n) => t + Number(n ?? 0), 0);
  const shownSales = shown.map((w) => activeSale(salesOf(w.id))).filter((s): s is WatchSale => !!s);
  const owed = total(shownSales.filter((s) => payState(s) === "owing").map(leftOf));
  const costKnown = shown.filter((w) => costBy.get(w.id)?.cost_usd != null);
  const soldInApp = amar.filter((a) => a.source === "sale" && rows.some((w) => w.id === a.watch_id && w.status !== "sold")
    && !amar.some((r) => r.watch_id === a.watch_id && r.source === "return" && (r.on_date ?? "") >= (a.on_date ?? "")));
  const open = rows.find((w) => w.id === openId) ?? null;

  return (
    <div className="max-w-3xl mx-auto space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2 max-lg:hidden"><Watch className="size-7 text-primary" />الساعات</h1>
          <p className="text-sm text-muted-foreground">الأسعار بالدولار</p>
        </div>
        {canEdit && <Button size="lg" onClick={() => setEditing("new")}><Plus className="size-5" />إضافة ساعة</Button>}
      </div>

      <div className="relative">
        <Search className="absolute start-3 top-1/2 -translate-y-1/2 size-5 text-muted-foreground" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={seesMoney ? "الكود، اللون، الزبون…" : "الكود، الماركة، اللون…"} className="h-12 ps-10 text-base" />
      </div>

      <div className="flex gap-1.5 overflow-x-auto pb-1">
        <Button variant={branch === "all" ? "default" : "outline"} onClick={() => setBranch("all")} className="shrink-0">كل الفروع</Button>
        {branchList.filter((b) => rows.some((w) => w.branch_id === b.id)).map((b) => (
          <Button key={b.id} variant={branch === b.id ? "default" : "outline"} onClick={() => setBranch(b.id)} className="shrink-0">{b.name}</Button>
        ))}
        {rows.some((w) => !w.branch_id) && <Button variant={branch === "none" ? "default" : "outline"} onClick={() => setBranch("none")} className="shrink-0">بلا فرع</Button>}
      </div>
      <div className="flex gap-1.5 flex-wrap">
        {FILTERS.filter((f) => (!f.money || seesMoney) && (!f.manager || canEdit)).map((f) => {
          const n = countOf(f.key);
          if (!n && f.key !== "stock" && f.key !== "sold" && f.key !== filter) return null;
          return <Button key={f.key} variant={filter === f.key && !term ? "secondary" : "ghost"} onClick={() => { setFilter(f.key); setQ(""); }}>{f.label} <span className="tabular-nums">({n})</span></Button>;
        })}
      </div>

      {soldInApp.map((a) => (
        <button key={`${a.watch_id}-${a.doc_no}`} onClick={() => setOpenId(a.watch_id)} className="w-full text-start">
          <Card className="p-3 border-destructive flex gap-2 text-sm"><AlertTriangle className="size-5 shrink-0 text-destructive" />
            {title(rows.find((w) => w.id === a.watch_id)!)}: انباعت في أمارسوفت بفاتورة {a.doc_no} ومازالت موجودة هنا</Card>
        </button>
      ))}

      {!!shown.length && (
        <Card className="p-3 grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
          <Stat label="عدد الساعات" value={String(shown.length)} />
          <Stat label="بسعر البيع" value={usd(total(shown.map((w) => activeSale(salesOf(w.id))?.price_usd ?? w.price_usd)))} />
          {isAdmin && <Stat label={costKnown.length < shown.length ? `التكلفة (${costKnown.length} من ${shown.length})` : "التكلفة"} value={usd(total(costKnown.map((w) => costBy.get(w.id)?.cost_usd)))} />}
          {seesMoney && owed > 0 && <Stat label="باقي عند الزباين" value={usd(owed)} />}
        </Card>
      )}

      {isLoading ? (
        <div className="flex justify-center py-16"><Loader2 className="size-6 animate-spin text-primary" /></div>
      ) : error ? (
        <p className="text-center text-destructive py-8">ما قدرناش نجيبوا الساعات: {(error as Error).message}</p>
      ) : !shown.length ? (
        <Card className="p-6 text-center space-y-2">
          <Watch className="size-10 mx-auto text-muted-foreground" />
          <p className="font-bold">{rows.length ? "ما فيش ساعة هنا" : "ما فيش ساعات مسجّلة لين توا"}</p>
        </Card>
      ) : (
        <div className="space-y-2">
          {shown.map((w) => {
            const url = watchPhotoUrl(w.thumb_path || w.photo_path);
            const s = activeSale(salesOf(w.id));
            const state = s && payState(s);
            return (
              <button key={w.id} onClick={() => setOpenId(w.id)} className="w-full text-start">
                <Card className="p-2.5 flex gap-3 items-center active:bg-muted/40">
                  <div className="size-16 shrink-0 rounded-lg bg-muted overflow-hidden flex items-center justify-center">
                    {url ? <img src={url} alt="" loading="lazy" className="w-full h-full object-cover" /> : <Watch className="size-7 text-muted-foreground" />}
                  </div>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="font-bold leading-tight">{title(w)}</div>
                    <div className="text-sm text-muted-foreground"><bdi className="font-mono">{w.code ?? w.reference ?? "بلا كود"}</bdi>{w.size_mm ? ` · ${w.size_mm} مم` : ""}{w.condition ? ` · ${CONDITION[w.condition]}` : ""}</div>
                    <div className="text-xs text-muted-foreground">{w.branch?.name ?? "الفرع مش محدد"}{s?.sold_on ? ` · ${s.sold_on}` : ""}{s?.customer_name ? ` · ${s.customer_name}` : ""}</div>
                  </div>
                  <div className="text-end shrink-0 space-y-1">
                    <div className="font-bold text-primary tabular-nums" dir="ltr">{usd(s?.price_usd ?? w.price_usd)}</div>
                    <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] ${STATUS[w.status].cls}`}>{STATUS[w.status].label}</span>
                    {state === "owing" && <div className="text-xs text-destructive">باقي <bdi>{usd(leftOf(s!))}</bdi></div>}
                  </div>
                </Card>
              </button>
            );
          })}
        </div>
      )}

      <Sheet open={!!open} onOpenChange={(o) => !o && setOpenId(null)}>
        <SheetContent side="bottom" className="rounded-t-2xl max-h-[92dvh] overflow-y-auto pb-8">
          {open && <WatchDetail key={open.id} w={open} sales={salesOf(open.id)} cost={costBy.get(open.id)} amar={amar.filter((a) => a.watch_id === open.id)} branches={branchList}
            canEdit={canEdit} isAdmin={isAdmin} canSell={isAdmin || (seesMoney && (!open.branch_id || open.branch_id === profile?.branch_id))}
            onEdit={() => { setEditing(open); setOpenId(null); }} onClose={() => setOpenId(null)} />}
        </SheetContent>
      </Sheet>
      <Sheet open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <SheetContent side="bottom" className="rounded-t-2xl max-h-[92dvh] overflow-y-auto pb-8">
          {editing && <WatchForm w={editing === "new" ? null : editing} cost={editing === "new" ? undefined : costBy.get(editing.id)} isAdmin={isAdmin} branches={branchList} onDone={() => setEditing(null)} />}
        </SheetContent>
      </Sheet>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return <div><div className="text-lg font-bold tabular-nums" dir="ltr">{value}</div><div className="text-xs text-muted-foreground">{label}</div></div>;
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  if (value == null || value === "") return null;
  return <div className="flex justify-between gap-3 py-2 border-b last:border-0"><span className="text-muted-foreground shrink-0">{label}</span><span className="font-semibold text-end">{value}</span></div>;
}

function Field({ label, wide, ...p }: { label: string; wide?: boolean; value: string; onValue: (v: string) => void; type?: string; decimal?: boolean; placeholder?: string; ltr?: boolean }) {
  const { onValue, decimal, ltr, ...rest } = p;
  return (
    <label className={`text-sm font-semibold ${wide ? "col-span-2" : ""}`}>{label}
      <Input {...rest} dir={ltr || decimal ? "ltr" : undefined} inputMode={decimal ? "decimal" : undefined} className="h-12 text-base mt-1"
        onChange={(e) => onValue(decimal ? normalizeDecimalInput(e.target.value) : e.target.value)} />
    </label>
  );
}

function Methods({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return <div className="grid grid-cols-4 gap-1.5">{Object.entries(METHOD).map(([k, l]) => <Button key={k} type="button" variant={value === k ? "default" : "outline"} onClick={() => onChange(k)}>{l}</Button>)}</div>;
}

type DetailProps = { w: WatchRow; sales: WatchSale[]; cost?: Cost; amar: AmarRow[]; branches: Branch[]; canEdit: boolean; isAdmin: boolean; canSell: boolean; onEdit: () => void; onClose: () => void };

function WatchDetail({ w, sales, cost, amar, branches, canEdit, isAdmin, canSell, onEdit, onClose }: DetailProps) {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const [panel, setPanel] = useState<"sell" | "move" | null>(null);
  const url = watchPhotoUrl(w.photo_path);
  const sale = activeSale(sales);
  const sold = w.status === "sold";

  const { data: events = [] } = useQuery({
    queryKey: ["watches", "events", w.id, w.status, w.branch_id, w.price_usd], enabled: canEdit,
    queryFn: async () => {
      const { data, error } = await db.from("watch_events").select("id,kind,detail,at,by:profiles(full_name)").eq("watch_id", w.id).order("at", { ascending: false }).limit(100);
      if (error) throw error;
      return data as { id: number; kind: string; detail: string | null; at: string; by: { full_name: string } | null }[];
    },
  });
  const update = useMutation({
    mutationFn: async (row: Partial<WatchRow>) => {
      const { error } = await db.from("watches").update(row).eq("id", w.id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("تم"); setPanel(null); refresh(qc); }, onError: fail,
  });
  const remove = useMutation({
    mutationFn: async () => {
      const { error } = await db.from("watches").delete().eq("id", w.id);
      if (error) throw error.code === "23503" ? new Error("الساعة عندها بيعة مسجّلة، ما تنمسحش") : error;
      await removeUnreferencedFiles(ownPhotos([w.photo_path, w.thumb_path]));
    },
    onSuccess: () => { toast.success("انمسحت"); onClose(); refresh(qc); }, onError: fail,
  });

  return (
    <div className="space-y-3">
      <SheetHeader className="text-start"><SheetTitle className="text-xl">{title(w)}</SheetTitle></SheetHeader>
      {url && <div className="aspect-square max-h-[40dvh] mx-auto bg-muted rounded-xl overflow-hidden"><img src={url} alt={title(w)} className="w-full h-full object-contain" /></div>}
      {url && w.photo_is_model && <p className="text-center text-xs text-muted-foreground">صورة للموديل من النت، مش للقطعة نفسها</p>}
      <div className="text-center">
        <div className="text-3xl font-bold text-primary tabular-nums" dir="ltr">{usd(w.price_usd)}</div>
        <span className={`inline-block mt-1 rounded-full px-3 py-0.5 text-sm ${STATUS[w.status].cls}`}>{STATUS[w.status].label}</span>
      </div>
      {canEdit && w.check_note && (
        <Card className="p-3 border-destructive text-sm space-y-2">
          <div className="flex gap-2"><AlertTriangle className="size-5 shrink-0 text-destructive" /><span>{w.check_note}</span></div>
          <Button variant="outline" className="w-full" disabled={update.isPending} onClick={() => update.mutate({ check_note: null })}>راجعتها، تمام</Button>
        </Card>
      )}

      {canEdit && !sold && (
        <div className="grid grid-cols-3 gap-2">
          {canSell && <Button size="lg" onClick={() => setPanel(panel === "sell" ? null : "sell")}>بيع</Button>}
          <Button size="lg" variant="outline" onClick={() => setPanel(panel === "move" ? null : "move")}>نقل</Button>
          <Button size="lg" variant="outline" disabled={update.isPending} onClick={() => update.mutate({ status: w.status === "reserved" ? "available" : "reserved" })}>{w.status === "reserved" ? "فك الحجز" : "حجز"}</Button>
        </div>
      )}
      {panel === "move" && (
        <Card className="p-3 space-y-2"><p className="font-semibold text-sm">انقلها لفرع</p>
          <div className="flex flex-wrap gap-1.5">{branches.filter((b) => b.id !== w.branch_id).map((b) => (
            <Button key={b.id} variant="outline" disabled={update.isPending} onClick={async () => { if (await confirm({ title: `نقلها إلى ${b.name}؟`, description: title(w), confirmLabel: "نقل" })) update.mutate({ branch_id: b.id }); }}>{b.name}</Button>
          ))}</div>
        </Card>
      )}
      {panel === "sell" && <SaleForm w={w} onDone={() => setPanel(null)} />}

      {sales.map((s) => <SaleCard key={s.id} s={s} w={w} active={s === sale} canSell={canSell} isAdmin={isAdmin} cost={cost?.cost_usd ?? null} />)}

      <Card className="px-3 text-sm">
        <Row label="رقمها في القايمة" value={w.list_no} />
        <Row label="الكود" value={w.code && <bdi className="font-mono">{w.code}</bdi>} />
        <Row label="رقم الموديل" value={w.reference && <bdi className="font-mono">{w.reference}</bdi>} />
        <Row label="الفرع" value={w.branch?.name ?? "مش محدد"} />
        <Row label="المقاس" value={w.size_mm && `${w.size_mm} مم`} />
        <Row label="لمين" value={w.gender && GENDER[w.gender]} />
        <Row label="الحالة" value={w.condition && CONDITION[w.condition]} />
        <Row label="تاريخ البطاقة" value={w.card_date} />
        <Row label="تاريخ الدخول" value={w.received_on} />
        <Row label="الوصف" value={w.notes} />
        {isAdmin && <Row label="التكلفة" value={cost?.cost_usd != null && <bdi>{usd(cost.cost_usd)}</bdi>} />}
        {isAdmin && <Row label="المورد" value={cost?.supplier} />}
        {isAdmin && <Row label="ملاحظة الإدارة" value={cost?.note} />}
      </Card>

      {canSell && (
        <Card className="p-3 text-sm space-y-1">
          <p className="font-semibold">أمارسوفت</p>
          {!amar.length && <p className="text-muted-foreground">{w.amarsoft_tag ? `الباركود ${w.amarsoft_tag} مش موجود في أمارسوفت` : "ما عندهاش باركود في أمارسوفت"}</p>}
          {amar.map((a, i) => a.source === "stock"
            ? <p key={i}>باركود {a.doc_no} في فرع {a.branch_code}: {a.in_stock ? "موجودة" : "مش موجودة"}</p>
            : <p key={i}>{a.source === "sale" ? "فاتورة بيع" : "فاتورة ترجيع"} {a.doc_no} · فرع {a.branch_code} · {a.on_date} {a.at_time} · {a.customer ?? "بلا اسم"} · {a.seller ?? "بلا بايع"} · {formatCurrency(a.amount_lyd)}</p>)}
        </Card>
      )}

      {!!events.length && (
        <details className="rounded-lg border p-3 text-sm"><summary className="font-semibold cursor-pointer">شن صار عليها ({events.length})</summary>
          <div className="mt-2 space-y-1.5">{events.map((e) => (
            <div key={e.id}><span className="font-semibold">{EVENT[e.kind] ?? e.kind}</span>{e.detail ? `: ${e.detail}` : ""}<div className="text-xs text-muted-foreground">{formatTripoli(e.at)}{e.by ? ` · ${e.by.full_name}` : ""}</div></div>
          ))}</div>
        </details>
      )}

      {canEdit && (
        <div className="grid grid-cols-2 gap-2">
          <Button size="lg" variant="secondary" onClick={onEdit}><Pencil className="size-4" />تعديل</Button>
          {!sales.length && !sold && <Button size="lg" variant="outline" className="text-destructive" disabled={remove.isPending}
            onClick={async () => { if (await confirm({ title: "مسح الساعة؟", description: title(w), confirmLabel: "مسح", destructive: true })) remove.mutate(); }}>
            <Trash2 className="size-4" />مسح</Button>}
        </div>
      )}
    </div>
  );
}

function SaleCard({ s, w, active, canSell, isAdmin, cost }: { s: WatchSale; w: WatchRow; active: boolean; canSell: boolean; isAdmin: boolean; cost: number | null }) {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const [panel, setPanel] = useState<"pay" | "edit" | "return" | null>(null);
  const [pay, setPay] = useState({ usd: "", lyd: "", method: "cash", on: tripoliToday(), note: "" });
  const [ret, setRet] = useState({ refund: "", reason: "", on: tripoliToday() });
  const state = payState(s);
  const left = leftOf(s);
  const call = useMutation({
    mutationFn: async ({ fn, args }: { fn: string; args: Record<string, unknown> }) => {
      const { error } = await db.rpc(fn, args);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("تم"); setPanel(null); setPay((p) => ({ ...p, usd: "", lyd: "", note: "" })); refresh(qc); }, onError: fail,
  });
  const label = { paid: "خالصة", owing: "باقي فلوس", unknown: "الدفع مش مسجّل", returned: "رجّعها الزبون" }[state];

  return (
    <Card className="p-3 space-y-2 text-sm">
      <div className="flex justify-between items-center"><p className="font-bold text-base">{active ? "البيعة" : "بيعة سابقة"}{s.sale_no ? ` رقم ${s.sale_no}` : ""}</p>
        <span className={`font-semibold ${state === "owing" ? "text-destructive" : state === "paid" ? "text-status-available" : "text-muted-foreground"}`}>{label}</span></div>
      <div>
        <Row label="السعر" value={<bdi>{usd(s.price_usd)}</bdi>} />
        <Row label="المدفوع" value={state === "unknown" ? "مش مسجّل" : <bdi>{usd(paidOf(s))}</bdi>} />
        {state === "owing" && <Row label="الباقي" value={<bdi className="text-destructive">{usd(left)}</bdi>} />}
        {isAdmin && cost != null && active && <Row label="الربح" value={<bdi>{usd(Number(s.price_usd) - Number(cost))}</bdi>} />}
        <Row label="التاريخ" value={s.sold_on ?? "مش مسجّل"} />
        <Row label="الزبون" value={s.customer_name ?? "مش مسجّل"} />
        <Row label="التلفون" value={s.customer_phone && <a href={`tel:${s.customer_phone}`} dir="ltr">{s.customer_phone}</a>} />
        <Row label="البايع" value={s.seller} />
        <Row label="فاتورة أمارسوفت" value={s.amarsoft_invoice} />
        <Row label="ملاحظة" value={s.note} />
        <Row label="تاريخ الرد" value={s.returned_on} />
        <Row label="رجّعناله" value={s.returned_on && (s.refund_usd == null ? "مش مسجّل" : <bdi>{usd(s.refund_usd)}</bdi>)} />
        <Row label="سبب الرد" value={s.return_reason} />
      </div>
      {!!s.payments.length && <div className="space-y-1"><p className="font-semibold">الدفعات ({s.payments.length})</p>
        {[...s.payments].sort((a, b) => a.paid_on.localeCompare(b.paid_on)).map((p) => (
          <div key={p.id} className="flex items-center justify-between gap-2 rounded-md bg-muted/50 px-2 py-1.5">
            <span>{p.paid_on} · {METHOD[p.method] ?? p.method}{p.amount_lyd ? ` · ${formatCurrency(p.amount_lyd)}` : ""}{p.note ? ` · ${p.note}` : ""}</span>
            <span className="flex items-center gap-1 font-semibold"><bdi>{usd(p.amount_usd)}</bdi>
              {isAdmin && active && <Button size="icon" variant="ghost" aria-label="مسح الدفعة" disabled={call.isPending} onClick={async () => { if (await confirm({ title: "مسح الدفعة؟", description: usd(p.amount_usd), confirmLabel: "مسح", destructive: true })) call.mutate({ fn: "watch_delete_payment", args: { p_payment: p.id } }); }}><Trash2 className="size-4 text-destructive" /></Button>}</span>
          </div>
        ))}</div>}
      {canSell && active && (
        <div className="grid grid-cols-3 gap-2">
          <Button disabled={left === 0} onClick={() => setPanel(panel === "pay" ? null : "pay")}>دفعة</Button>
          <Button variant="outline" onClick={() => setPanel(panel === "edit" ? null : "edit")}>تعديل البيعة</Button>
          <Button variant="outline" className="text-destructive" onClick={() => setPanel(panel === "return" ? null : "return")}>الزبون ردّها</Button>
        </div>
      )}
      {panel === "pay" && (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <Field label="الدفعة ($) *" decimal value={pay.usd} onValue={(usd) => setPay({ ...pay, usd })} />
            <Field label="كم بالدينار" decimal placeholder="اختياري" value={pay.lyd} onValue={(lyd) => setPay({ ...pay, lyd })} />
            <Field label="التاريخ" type="date" value={pay.on} onValue={(on) => setPay({ ...pay, on })} />
            <Field label="ملاحظة" value={pay.note} onValue={(note) => setPay({ ...pay, note })} />
          </div>
          <Button variant="outline" className="w-full" onClick={() => setPay({ ...pay, usd: String(left) })}>خلّص الباقي كله ({usd(left)})</Button>
          <Methods value={pay.method} onChange={(method) => setPay({ ...pay, method })} />
          <Button size="lg" className="w-full" disabled={call.isPending || !num(pay.usd)} onClick={() => call.mutate({ fn: "watch_add_payment", args: { p_sale: s.id, p_usd: num(pay.usd), p_lyd: num(pay.lyd), p_method: pay.method, p_paid_on: pay.on || null, p_note: pay.note } })}>حفظ الدفعة</Button>
        </div>
      )}
      {panel === "edit" && <SaleForm w={w} sale={s} onDone={() => setPanel(null)} />}
      {panel === "return" && (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <Field label="كم رجّعناله ($)" decimal value={ret.refund} onValue={(refund) => setRet({ ...ret, refund })} />
            <Field label="تاريخ الرد" type="date" value={ret.on} onValue={(on) => setRet({ ...ret, on })} />
            <Field label="السبب" wide value={ret.reason} onValue={(reason) => setRet({ ...ret, reason })} />
          </div>
          <Button size="lg" variant="destructive" className="w-full" disabled={call.isPending} onClick={async () => {
            if (await confirm({ title: "الساعة رجعت للمحل؟", description: "ترجع «موجودة»، والبيعة والدفعات تقعد في السجل", confirmLabel: "رجعت" }))
              call.mutate({ fn: "watch_return", args: { p_sale: s.id, p_refund_usd: num(ret.refund), p_reason: ret.reason, p_returned_on: ret.on || null } });
          }}>سجّل الرد</Button>
        </div>
      )}
    </Card>
  );
}

function SaleForm({ w, sale, onDone }: { w: WatchRow; sale?: WatchSale; onDone: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({
    price: String(sale?.price_usd ?? w.price_usd ?? ""), on: sale ? sale.sold_on ?? "" : tripoliToday(), name: sale?.customer_name ?? "", phone: sale?.customer_phone ?? "",
    seller: sale?.seller ?? "", invoice: sale?.amarsoft_invoice ?? "", note: sale?.note ?? "", paid: "", lyd: "", method: "cash",
  });
  const set = (k: keyof typeof f) => (v: string) => setF((p) => ({ ...p, [k]: v }));
  const save = useMutation({
    mutationFn: async () => {
      const base = { p_price_usd: num(f.price), p_sold_on: f.on || null, p_customer_name: f.name, p_customer_phone: f.phone, p_seller: f.seller, p_invoice: f.invoice, p_note: f.note };
      const { error } = sale
        ? await db.rpc("watch_edit_sale", { p_sale: sale.id, ...base })
        : await db.rpc("watch_sell", { p_watch: w.id, ...base, p_paid_usd: num(f.paid), p_paid_lyd: num(f.lyd), p_method: f.method });
      if (error) throw error;
    },
    onSuccess: () => { toast.success(sale ? "تم التعديل" : "تسجّلت البيعة"); refresh(qc); onDone(); }, onError: fail,
  });
  const left = Number(f.price || 0) - Number(f.paid || 0);
  return (
    <div className="space-y-2 rounded-lg border p-3">
      <div className="grid grid-cols-2 gap-2">
        <Field label="سعر البيع ($) *" decimal value={f.price} onValue={set("price")} />
        <Field label="تاريخ البيع" type="date" value={f.on} onValue={set("on")} />
        <Field label="اسم الزبون" value={f.name} onValue={set("name")} />
        <Field label="التلفون" type="tel" ltr value={f.phone} onValue={set("phone")} />
        <Field label="البايع" value={f.seller} onValue={set("seller")} />
        <Field label="فاتورة أمارسوفت" placeholder="لو فيه" ltr value={f.invoice} onValue={set("invoice")} />
        {!sale && <Field label="دفع توا ($)" decimal value={f.paid} onValue={set("paid")} />}
        {!sale && <Field label="كم بالدينار" decimal placeholder="اختياري" value={f.lyd} onValue={set("lyd")} />}
        <Field label="ملاحظة" wide value={f.note} onValue={set("note")} />
      </div>
      {!sale && <>
        <Button type="button" variant="outline" className="w-full" onClick={() => set("paid")(f.price)}>دفع كامل</Button>
        {!!num(f.paid) && <Methods value={f.method} onChange={set("method")} />}
        <p className="text-sm text-center">{left > 0 ? <>يبقى عليه <b><bdi>{usd(left)}</bdi></b></> : "خالصة"}</p>
      </>}
      <Button size="lg" className="w-full" disabled={save.isPending || !num(f.price)} onClick={() => save.mutate()}>{save.isPending ? <Loader2 className="size-5 animate-spin" /> : sale ? "حفظ" : "سجّل البيعة"}</Button>
    </div>
  );
}

function WatchForm({ w, cost, isAdmin, branches, onDone }: { w: WatchRow | null; cost?: Cost; isAdmin: boolean; branches: Branch[]; onDone: () => void }) {
  const qc = useQueryClient();
  const { profile } = useAuth();
  const [f, setF] = useState({
    list_no: w?.list_no ?? "", brand: w?.brand ?? "Rolex", model: w?.model ?? "", code: w?.code ?? "", reference: w?.reference ?? "", color: w?.color ?? "",
    size_mm: w?.size_mm?.toString() ?? "", gender: (w?.gender ?? "") as string, condition: (w?.condition ?? "") as string, card_date: w?.card_date ?? "",
    received_on: w ? w.received_on ?? "" : tripoliToday(), price_usd: w?.price_usd?.toString() ?? "", branch_id: w?.branch_id ?? (w ? "" : profile?.branch_id ?? ""),
    amarsoft_tag: w?.amarsoft_tag ?? "", notes: w?.notes ?? "", cost: cost?.cost_usd?.toString() ?? "", supplier: cost?.supplier ?? "", cost_note: cost?.note ?? "",
  });
  const [file, setFile] = useState<File | null>(null);
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : watchPhotoUrl(w?.photo_path)), [file, w?.photo_path]);
  const set = (k: keyof typeof f) => (v: string) => setF((p) => ({ ...p, [k]: v }));

  const save = useMutation({
    mutationFn: async () => {
      if (!f.brand.trim()) throw new Error("اكتب الماركة");
      if (!w && !f.branch_id) throw new Error("اختار الفرع");
      const id = w?.id ?? crypto.randomUUID();
      const text = (v: string) => v.trim() || null;
      const row: Record<string, unknown> = {
        list_no: text(f.list_no), brand: f.brand.trim(), model: text(f.model), code: text(f.code)?.toUpperCase() ?? null, reference: text(f.reference), color: text(f.color),
        size_mm: num(f.size_mm), gender: f.gender || null, condition: f.condition || null, card_date: f.card_date || null, received_on: f.received_on || null,
        price_usd: num(f.price_usd), amarsoft_tag: text(f.amarsoft_tag), notes: text(f.notes),
      };
      if (w?.status !== "sold") row.branch_id = f.branch_id || null;
      if (file) {
        const stamp = Date.now();
        const full = await compressImage(file);
        const thumb = await makeThumbnail(file);
        row.photo_path = `watches/${id}/${stamp}.jpg`;
        row.photo_is_model = false;
        await uploadProductImage(row.photo_path as string, full);
        if (thumb) { row.thumb_path = `watches/${id}/${stamp}-thumb.jpg`; await uploadProductImage(row.thumb_path as string, thumb); }
        else row.thumb_path = null;
      }
      const { error } = w ? await db.from("watches").update(row).eq("id", id) : await db.from("watches").insert({ ...row, id });
      if (error) throw error.code === "23505" ? new Error("الكود هذا مسجّل على ساعة ثانية") : error;
      if (isAdmin) {
        const { error: e2 } = await db.from("watch_costs").upsert({ watch_id: id, cost_usd: num(f.cost), supplier: text(f.supplier), note: text(f.cost_note), updated_at: new Date().toISOString() });
        if (e2) throw new Error(`الساعة انحفظت لكن التكلفة لا: ${e2.message}`);
      }
      if (w && file) await removeUnreferencedFiles(ownPhotos([w.photo_path, w.thumb_path]));
    },
    onSuccess: () => { toast.success(w ? "تم التعديل" : "تمت إضافة الساعة"); refresh(qc); onDone(); }, onError: fail,
  });

  const pick = (k: "gender" | "condition", options: Record<string, string>) => (
    <div className="flex gap-1.5">{Object.entries(options).map(([v, l]) => <Button key={v} type="button" className="flex-1" variant={f[k] === v ? "default" : "outline"} onClick={() => set(k)(f[k] === v ? "" : v)}>{l}</Button>)}</div>
  );
  return (
    <div className="space-y-3">
      <SheetHeader className="text-start"><SheetTitle className="text-xl">{w ? "تعديل ساعة" : "إضافة ساعة"}</SheetTitle></SheetHeader>
      <label className="block cursor-pointer">
        <div className="aspect-[4/3] max-h-56 w-full bg-muted rounded-xl overflow-hidden flex flex-col items-center justify-center gap-1 border-2 border-dashed border-border">
          {preview ? <img src={preview} alt="" className="w-full h-full object-contain" />
            : <><Camera className="size-10 text-muted-foreground" /><span className="text-sm text-muted-foreground">صوّر الساعة ولا اختار صورة</span></>}
        </div>
        <input type="file" accept="image/*" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <Field label="الماركة *" value={f.brand} onValue={set("brand")} />
        <Field label="الموديل" placeholder="Datejust" value={f.model} onValue={set("model")} />
        <Field label="الكود (السيريال)" ltr value={f.code} onValue={set("code")} />
        <Field label="رقم الموديل" ltr placeholder="126610LN" value={f.reference} onValue={set("reference")} />
        <Field label="لون المينا" value={f.color} onValue={set("color")} />
        <Field label="المقاس (مم)" decimal value={f.size_mm} onValue={(v) => set("size_mm")(v.split(".")[0])} />
        <Field label="سعر البيع ($)" decimal value={f.price_usd} onValue={set("price_usd")} />
        <Field label="رقمها في القايمة" value={f.list_no} onValue={set("list_no")} />
        <Field label="تاريخ البطاقة" type="date" value={f.card_date} onValue={set("card_date")} />
        <Field label="تاريخ الدخول" type="date" value={f.received_on} onValue={set("received_on")} />
        <Field label="باركود أمارسوفت" placeholder="لو انضاف لها" ltr value={f.amarsoft_tag} onValue={set("amarsoft_tag")} />
      </div>
      {pick("gender", GENDER)}
      {pick("condition", CONDITION)}
      {w?.status !== "sold" && <div><p className="text-sm font-semibold mb-1">الفرع {w ? "" : "*"}</p>
        <div className="flex flex-wrap gap-1.5">{branches.map((b) => <Button key={b.id} type="button" variant={f.branch_id === b.id ? "default" : "outline"} onClick={() => set("branch_id")(b.id)}>{b.name}</Button>)}</div></div>}
      <label className="block text-sm font-semibold">الوصف<Textarea value={f.notes} onChange={(e) => set("notes")(e.target.value)} placeholder="الماس من الداخل، أرقام لاتينية، العلبة…" className="mt-1" /></label>
      {isAdmin && <Card className="p-3 space-y-2"><p className="text-sm font-semibold">للإدارة بس</p>
        <div className="grid grid-cols-2 gap-2">
          <Field label="التكلفة ($)" decimal value={f.cost} onValue={set("cost")} />
          <Field label="المورد" value={f.supplier} onValue={set("supplier")} />
          <Field label="ملاحظة" wide value={f.cost_note} onValue={set("cost_note")} />
        </div></Card>}
      <Button size="lg" className="w-full h-12 text-base" disabled={save.isPending} onClick={() => save.mutate()}>
        {save.isPending ? <Loader2 className="size-5 animate-spin" /> : w ? "حفظ التعديل" : "إضافة الساعة"}
      </Button>
    </div>
  );
}

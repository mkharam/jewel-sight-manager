// «زباين الفرع» (كل الموظفين): زباين الفرع اللي عندهم بطاقة، وبطاقاتهم (المستوى والخصم والشريات والأختام، وهل ضافوها
// للتليفون). البحث بأي حاجة يتفكّرها الزبون: جزء من الاسم، كم رقم من التليفون، ولا اسم تاني تسجّل بيه في الفواتير —
// باش الزبون اللي نسي الاسم ولا الرقم اللي سجّل بيه نلقوه. الضغط على زبون يفتحه في «لوحة الولاء» (الخصم وكل شي).
// المصدر: loyalty_branch_customers (الموظف: فرعه + اللي بلا فرع معروف؛ المشرف والإدارة: الكل).
// لما الموظف يدوّر، تطلعله زادة النتايج من الفروع الثانية (loyalty_customers_search) — زبون فرع ثاني جا لفرعه.
// الإدارة: «احذف البطاقة» (mstrmnd-link?action=remove) — تروح من MSTRMND ومن تليفون الزبون، وتتسجّل.
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Search, Smartphone, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { sb } from "@/lib/amarsoft";
import { levelKey, matchCustomer, phoneText } from "@/lib/customerSearch";
import { waBranchName } from "@/lib/waReplies";

type Row = {
  customer_id: string; full_name: string | null; phone9: string | null; branch_code: string | null; used_code: string | null; office: boolean;
  /** كل الفروع اللي عنده فيها فاتورة — يبان في قائمة كل فرع شرى منه. */
  visited?: string[];
  card_created: string | null; lvl_level: string | null; lvl_pct: number | null; lvl_purchases: number | null; lvl_to_next: number | null; lvl_status: string | null;
  lvl_card_id: number | null; stamp_card_id: number | null;
  stamp_now: number | null; stamp_rewards: number | null; stamp_status: string | null;
  invoices: number; spend_ld: number; last_at: string | null; last_branch: string | null; inv_names: string[];
};
type Mine = { code: string; name: string; mine: boolean };

const fmt = (v: number) => Math.round(v).toLocaleString("en-US");
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-GB", { timeZone: "Africa/Tripoli", day: "numeric", month: "numeric", year: "2-digit" }) : "—");
const LVL = {
  gold: { label: "ذهبي", cls: "border-amber-400 bg-amber-100 text-amber-900 dark:bg-amber-900/30 dark:text-amber-200" },
  silver: { label: "فضي", cls: "border-slate-400 bg-slate-100 text-slate-800 dark:bg-slate-800/40 dark:text-slate-200" },
  bronze: { label: "برونزي", cls: "border-orange-300 bg-orange-50 text-orange-900 dark:bg-orange-900/30 dark:text-orange-200" },
} as const;
const FILTERS = [
  { key: "all", label: "الكل" }, { key: "gold", label: "ذهبي" }, { key: "silver", label: "فضي" }, { key: "bronze", label: "برونزي" },
  { key: "stamp", label: "بطاقة الأختام" }, { key: "gift", label: "عنده هدية" }, { key: "notinst", label: "ما ضافهاش للتليفون" }, { key: "week", label: "طلعت الأسبوع هذا" },
] as const;
type FilterKey = (typeof FILTERS)[number]["key"];
const SORTS = [{ key: "new", label: "الأحدث" }, { key: "spend", label: "الأكثر شريات" }, { key: "last", label: "آخر شرية" }, { key: "name", label: "الاسم" }] as const;
type SortKey = (typeof SORTS)[number]["key"];

const branchOf = (r: Row) => r.branch_code ?? r.used_code;
const installed = (r: Row) => r.lvl_status === "installed" || r.stamp_status === "installed";
const clean = (r: Row): Row => ({
  ...r, lvl_pct: r.lvl_pct == null ? null : Number(r.lvl_pct), lvl_purchases: r.lvl_purchases == null ? null : Number(r.lvl_purchases),
  lvl_to_next: r.lvl_to_next == null ? null : Number(r.lvl_to_next), invoices: Number(r.invoices), spend_ld: Number(r.spend_ld), inv_names: r.inv_names ?? [],
  lvl_card_id: r.lvl_card_id == null ? null : Number(r.lvl_card_id), stamp_card_id: r.stamp_card_id == null ? null : Number(r.stamp_card_id),
});
/** البحث في الفروع الثانية: 3 أرقام من التليفون وفوق، ولا حرفين من الاسم وفوق (نفس قاعدة loyalty_customers_search). */
const searchable = (q: string) => {
  const t = q.trim();
  if (!t) return false;
  return /^[\d\s+()٠-٩-]+$/.test(t) ? t.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/\D/g, "").replace(/^(00218|218|0)/, "").length >= 3 : t.length >= 2;
};
type Removing = { r: Row; cardId: number; kind: "loyalty" | "stamp" };

export default function LoyaltyBranchCustomers() {
  const [, setParams] = useSearchParams();
  const { roles } = useAuth();
  const admin = roles.includes("admin");
  const qc = useQueryClient();
  const [removing, setRemoving] = useState<Removing | null>(null);
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  useEffect(() => { const t = setTimeout(() => setTerm(q.trim()), 300); return () => clearTimeout(t); }, [q]);
  const [filter, setFilter] = useState<FilterKey>("all");
  const [sort, setSort] = useState<SortKey>("new");
  const [branch, setBranch] = useState<string>("all");
  const [limit, setLimit] = useState(60);

  const mine = useQuery({
    queryKey: ["loyalty-counter-branches"],
    queryFn: async () => {
      const { data, error } = await sb.rpc("loyalty_counter_branches");
      if (error) throw error;
      return (data ?? []) as Mine[];
    },
  });
  const rows = useQuery({
    queryKey: ["loyalty-branch-customers"],
    queryFn: async () => {
      const { data, error } = await sb.rpc("loyalty_branch_customers");
      if (error) throw error;
      return ((data ?? []) as Row[]).map(clean);
    },
    staleTime: 60_000,
  });
  const lead = (mine.data?.length ?? 0) > 1;
  // زبون فرع ثاني جا لفرعك: يطلع وقت البحث بس (قايمة الفروع الثانية ما تجيش كاملة).
  const others = useQuery({
    queryKey: ["loyalty-customers-search", term],
    enabled: !!mine.data && !lead && searchable(term),
    queryFn: async () => {
      const { data, error } = await sb.rpc("loyalty_customers_search", { p_q: term });
      if (error) throw error;
      return ((data ?? []) as Row[]).map(clean);
    },
    placeholderData: (prev) => prev,
  });
  const myCodes = new Set((mine.data ?? []).map((b) => b.code));
  const weekAgo = Date.now() - 7 * 86_400_000;

  const list = useMemo(() => {
    const xs = (rows.data ?? []).filter((r) => {
      const b = branchOf(r);
      if (branch === "none" ? b != null : branch !== "all" && b !== branch && !(r.visited ?? []).includes(branch)) return false;
      const k = levelKey(r.lvl_level);
      if (filter === "gold" || filter === "silver" || filter === "bronze") { if (k !== filter) return false; }
      else if (filter === "stamp") { if (r.stamp_now == null) return false; }
      else if (filter === "gift") { if (!r.stamp_rewards) return false; }
      else if (filter === "notinst") { if (installed(r)) return false; }
      else if (filter === "week") { if (!r.card_created || new Date(r.card_created).getTime() < weekAgo) return false; }
      return matchCustomer(q, { full_name: r.full_name, phone9: r.phone9, names: r.inv_names });
    });
    const t = (s: string | null) => (s ? new Date(s).getTime() : 0);
    xs.sort((a, b) => sort === "spend" ? (b.lvl_purchases ?? b.spend_ld) - (a.lvl_purchases ?? a.spend_ld)
      : sort === "last" ? t(b.last_at) - t(a.last_at)
      : sort === "name" ? (a.full_name ?? "").localeCompare(b.full_name ?? "", "ar")
      : t(b.card_created) - t(a.card_created));
    return xs;
  }, [rows.data, q, filter, sort, branch, weekAgo]);

  const all = rows.data ?? [];
  const known = all.filter((r) => branchOf(r) != null);
  const count = (k: "gold" | "silver" | "bronze") => known.filter((r) => levelKey(r.lvl_level) === k).length;
  // الموظف: زباين فرعه فوق (حتى اللي فرعهم ثاني وشروا من فرعه)، وبعدهم اللي بلا فرع معروف.
  const isMine = (r: Row) => myCodes.has(branchOf(r) ?? "") || (r.visited ?? []).some((c) => myCodes.has(c));
  const mineFirst = !lead && branch === "all"
    ? [...list.filter((r) => isMine(r)), ...list.filter((r) => !isMine(r))] : list;
  const shown = mineFirst.slice(0, limit);
  const firstUnknown = !lead && branch === "all" ? shown.findIndex((r) => branchOf(r) == null) : -1;
  const open = (r: Row) => r.phone9 && setParams({ tab: "discount", q: `0${r.phone9}` });

  return (
    <div className="space-y-3">
      <Card className="space-y-2 p-3">
        <h2 className="text-lg font-bold">زباين الفرع وبطاقاتهم</h2>
        <p className="text-xs leading-relaxed text-muted-foreground">
          كل زبون عنده بطاقة في {lead ? "الفروع" : "فرعك"}: مستواه وخصمه وشرياته وأختامه، وهل ضاف البطاقة لتليفونه.
          الزبون اللي نسي الاسم ولا الرقم اللي سجّل بيه: دوّر بجزء من اسمه، ولا كم رقم يتفكّرهم من تليفونه، ولا الاسم اللي في فواتيره.
          اضغط على الزبون يفتح في «لوحة الولاء» (الخصم وكل التفاصيل).
        </p>
        {rows.data && (
          <p className="text-sm">
            <b>{known.length}</b> زبون عندهم بطاقة{lead ? "" : " في فرعك"} — ذهبي <b>{count("gold")}</b> · فضي <b>{count("silver")}</b> · برونزي <b>{count("bronze")}</b>
            {all.length > known.length && <span className="text-muted-foreground"> · و{all.length - known.length} بلا فرع معروف</span>}
          </p>
        )}
        <div className="relative">
          <Search className="pointer-events-none absolute right-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => { setQ(e.target.value); setLimit(60); }} inputMode="search" placeholder="دوّر: جزء من الاسم، ولا كم رقم من التليفون (مثلاً 345)"
            className="h-11 pr-8 text-base" aria-label="دوّر على زبون" />
        </div>
        {lead && (
          <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {[{ code: "all", name: "كل الفروع" }, ...(mine.data ?? []), { code: "none", name: "بلا فرع" }].map((b) => (
              <Button key={b.code} size="sm" variant={branch === b.code ? "default" : "outline"} className="shrink-0 rounded-full" onClick={() => { setBranch(b.code); setLimit(60); }}>{b.name}</Button>
            ))}
          </div>
        )}
        <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {FILTERS.map((f) => (
            <Button key={f.key} size="sm" variant={filter === f.key ? "default" : "outline"} className="h-7 shrink-0 rounded-full px-2.5 text-xs" onClick={() => { setFilter(f.key); setLimit(60); }}>{f.label}</Button>
          ))}
        </div>
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
          رتّب:
          <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} className="h-8 rounded-md border bg-background px-1 text-xs text-foreground">
            {SORTS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select>
          <span className="mr-auto">{list.length} زبون</span>
        </label>
      </Card>

      {rows.isLoading ? <div className="flex justify-center py-10"><Loader2 className="size-6 animate-spin text-primary" /></div>
        : rows.error ? <Card className="p-4 text-sm text-red-700">ما قدرناش نجيبوا الزباين — جرّب مرة ثانية.</Card>
        : !list.length ? <Card className="p-4 text-sm">ما لقيناش زبون{lead ? "" : " في فرعك"}{q ? ` فيه «${q}»` : ""}. جرّب جزء أقصر من الاسم، ولا 3–4 أرقام من التليفون.</Card>
        : (
          <div className="space-y-2">
            {shown.map((r, i) => (
              <div key={r.customer_id}>
                {i === firstUnknown && <p className="px-1 pb-1 pt-2 text-xs font-bold text-muted-foreground">بلا فرع معروف — طلّعوها بالـ QR ولا من الإدارة، وما اشروش برقمهم بعدها</p>}
                <CustomerRow r={r} admin={admin} onOpen={open} onRemove={(cardId, kind) => setRemoving({ r, cardId, kind })} />
              </div>
            ))}
            {list.length > shown.length && (
              <Button variant="outline" className="w-full" onClick={() => setLimit((n) => n + 100)}>زيد ({list.length - shown.length} باقيين)</Button>
            )}
          </div>
        )}

      {!lead && searchable(term) && (
        <div className="space-y-2">
          <p className="flex items-center gap-1.5 px-1 pt-1 text-sm font-bold">
            من فروع ثانية{others.isFetching && <Loader2 className="size-3.5 animate-spin text-primary" />}
          </p>
          {others.data?.length ? others.data.map((r) => (
            <CustomerRow key={r.customer_id} r={r} admin={admin} other onOpen={open} onRemove={(cardId, kind) => setRemoving({ r, cardId, kind })} />
          )) : !others.isFetching && <p className="px-1 text-xs text-muted-foreground">ما فيش في الفروع الثانية{q ? ` حد فيه «${q}»` : ""}.</p>}
        </div>
      )}

      {removing && (
        <RemoveDialog x={removing} onClose={() => setRemoving(null)} onDone={() => {
          setRemoving(null);
          void qc.invalidateQueries({ queryKey: ["loyalty-branch-customers"] });
          void qc.invalidateQueries({ queryKey: ["loyalty-customers-search"] });
        }} />
      )}
    </div>
  );
}

/** زبون وبطاقاته — الضغط يفتحه في «لوحة الولاء». other: من فرع ثاني (يبان اسم فرعه فوق). */
function CustomerRow({ r, admin, other, onOpen, onRemove }: {
  r: Row; admin: boolean; other?: boolean; onOpen: (r: Row) => void; onRemove: (cardId: number, kind: "loyalty" | "stamp") => void;
}) {
  const k = levelKey(r.lvl_level);
  const b = branchOf(r);
  const otherNames = r.inv_names.filter((n) => n.trim() !== (r.full_name ?? "").trim()).slice(0, 3);
  return (
    <div className={`rounded-xl border bg-card ${other ? "border-dashed" : ""}`}>
      <button type="button" onClick={() => onOpen(r)} disabled={!r.phone9}
        className="w-full space-y-1.5 rounded-xl p-3 text-right transition-colors hover:bg-muted/30 active:bg-muted/40">
        {other && b && <p className="text-[11px] font-bold text-primary">زبون {waBranchName(b)}</p>}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-bold">{r.full_name || "بلا اسم"}</span>
          <span className="text-sm tabular-nums text-muted-foreground" dir="ltr">{phoneText(r.phone9)}</span>
          {k && <span className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${LVL[k].cls}`}>{LVL[k].label}{r.lvl_pct != null ? ` · خصم ${r.lvl_pct}%` : ""}</span>}
          {r.stamp_now != null && <span className="rounded-full border px-2 py-0.5 text-[11px]">أختام {r.stamp_now}{r.stamp_rewards ? ` · 🎁 ${r.stamp_rewards}` : ""}</span>}
          <span className={`flex items-center gap-0.5 text-[11px] ${installed(r) ? "text-emerald-700 dark:text-emerald-400" : "text-amber-700 dark:text-amber-400"}`}>
            <Smartphone className="size-3" />{installed(r) ? "في تليفونه" : "ما ضافهاش للتليفون"}
          </span>
        </div>
        <p className="text-xs text-muted-foreground">
          {r.lvl_purchases != null && <>شرياته على البطاقة <b className="text-foreground">{fmt(r.lvl_purchases)}</b> د.ل{r.lvl_to_next ? ` · باقيله ${fmt(r.lvl_to_next)} للمستوى الجاي` : ""} · </>}
          {r.invoices ? <>{r.invoices} فاتورة برقمه، آخرها {day(r.last_at)}{r.last_branch ? ` في ${waBranchName(r.last_branch)}` : ""}</> : "ما اشراش برقمه لتوا"}
        </p>
        <p className="text-xs text-muted-foreground">
          البطاقة من {day(r.card_created)}{r.office ? " · من الإدارة" : b ? ` · ${waBranchName(b)}` : ""}
          {otherNames.length > 0 && <> · في الفواتير باسم: {otherNames.join("، ")}</>}
        </p>
      </button>
      {admin && (r.lvl_card_id || r.stamp_card_id) && (
        <div className="flex flex-wrap gap-1.5 border-t px-3 py-2">
          {r.lvl_card_id && (
            <Button size="sm" variant="ghost" className="h-7 px-2 text-xs text-red-700 hover:bg-red-50 hover:text-red-800 dark:text-red-400" onClick={() => onRemove(r.lvl_card_id!, "loyalty")}>
              <Trash2 className="ml-1 size-3.5" />احذف بطاقة الولاء
            </Button>
          )}
          {r.stamp_card_id && (
            <Button size="sm" variant="ghost" className="h-7 px-2 text-xs text-red-700 hover:bg-red-50 hover:text-red-800 dark:text-red-400" onClick={() => onRemove(r.stamp_card_id!, "stamp")}>
              <Trash2 className="ml-1 size-3.5" />احذف بطاقة الأختام
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

/** تأكيد الحذف: شن يروح بالضبط، وسبب (اختياري) يتسجّل مع الحذف. */
function RemoveDialog({ x, onClose, onDone }: { x: Removing; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const { r, kind } = x;
  const name = r.full_name || "الزبون";
  const what = kind === "loyalty"
    ? `مستواه (${r.lvl_level?.trim() || "—"}${r.lvl_pct != null ? ` ${r.lvl_pct}%` : ""}) وشرياته على البطاقة (${fmt(r.lvl_purchases ?? 0)} د.ل)`
    : `أختامه (${r.stamp_now ?? 0})${r.stamp_rewards ? ` وهديته اللي ما استعملهاش (${r.stamp_rewards})` : ""}`;
  const go = async () => {
    setBusy(true);
    const { data, error } = await sb.functions.invoke("mstrmnd-link?action=remove", { body: { card_id: x.cardId, reason } });
    setBusy(false);
    if (error || !data?.ok) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const msg = (await (error as any)?.context?.json?.().catch(() => null))?.error ?? data?.error ?? "ما انحذفتش — جرّب مرة ثانية";
      toast.error(msg);
      return;
    }
    toast.success(data.missing
      ? `بطاقة ${kind === "loyalty" ? "الولاء" : "الأختام"} متاع ${name} ما كانتش في MSTRMND — انشالت من البرنامج`
      : `انحذفت بطاقة ${kind === "loyalty" ? "الولاء" : "الأختام"} متاع ${name}`);
    onDone();
  };
  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4" dir="rtl" onClick={() => !busy && onClose()}>
      <div className="w-full max-w-sm space-y-3 rounded-2xl bg-card p-4 text-card-foreground shadow-xl" onClick={(e) => e.stopPropagation()}>
        <p className="text-base font-bold">نحذفوا بطاقة {kind === "loyalty" ? "الولاء" : "الأختام"} متاع {name}؟</p>
        <p className="text-sm leading-relaxed">
          تنحذف من MSTRMND ومن تليفون الزبون، ويروح معاها {what}. <b>ما ترجعش.</b>
          {kind === "loyalty" && " لو طلّعله بطاقة جديدة بعدها، شرياته القديمة تنضاف للجديدة وحدها."}
        </p>
        <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="السبب (مثلاً: رقم غلط، بطاقة مكررة، تجربة)" className="h-10" />
        <div className="flex gap-2">
          <Button className="flex-1 bg-red-600 text-white hover:bg-red-700" disabled={busy} onClick={() => void go()}>
            {busy ? <Loader2 className="ml-1 size-4 animate-spin" /> : <Trash2 className="ml-1 size-4" />}احذفها
          </Button>
          <Button variant="outline" className="flex-1" disabled={busy} onClick={onClose}>لا، خليها</Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

// «لوحة الولاء»: فواتير الزبون كاملة تحت بطاقته — لما يسأل على فاتورة ولا قطعة نوصلولها بنقرة.
// مسكّرة، وتتحمّل لما تنفتح (loyalty_customer_invoices برقمه، من كل الفروع). فوق: مجموع شرياته ووزنه وعدد فواتيره؛
// تحت: الفواتير بالشهر، والضغط على فاتورة يورّي قطعها. البحث برقم الفاتورة ولا اسم القطعة ولا البايع.
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, Loader2, Receipt, Search, Store, UserRound } from "lucide-react";
import { sb } from "@/lib/amarsoft";

type Piece = { desc: string | null; code: string | null; grams: number | null; pcs: number | null; ld: number };
type Row = {
  invoice_id: number; branch_code: string; branch_name: string; invoice_no: string; kind: "sale" | "return"; sold_at: string;
  net_ld: number; grams: number; discount_ld: number; salesman: string | null; is_deleted: boolean; customer_name: string | null; pieces: Piece[];
};

const n0 = (n: number) => Math.round(n).toLocaleString("en-US");
const g2 = (n: number) => Number(n).toLocaleString("en-US", { maximumFractionDigits: 2 });
const TZ = "Africa/Tripoli";
const month = (iso: string) => new Date(iso).toLocaleDateString("ar-LY", { timeZone: TZ, month: "long", year: "numeric" });
const day = (iso: string) => new Date(iso).toLocaleDateString("ar-LY", { timeZone: TZ, weekday: "short", day: "numeric", month: "short" });
const clock = (iso: string) => new Date(iso).toLocaleTimeString("ar-LY", { timeZone: TZ, hour: "numeric", minute: "2-digit" });

export function CustomerInvoices({ phone9, highlight }: { phone9: string; highlight?: number }) {
  const [open, setOpen] = useState(false);
  const { data, isLoading } = useQuery({
    queryKey: ["loyalty-customer-invoices", phone9],
    enabled: open && /^\d{9}$/.test(phone9),
    queryFn: async () => {
      const { data, error } = await sb.rpc("loyalty_customer_invoices", { p_phone9: phone9 });
      if (error) throw error;
      return (data ?? []) as Row[];
    },
  });

  return (
    <div className="rounded-2xl border border-primary/25 bg-gradient-to-b from-primary/5 to-transparent overflow-hidden">
      <button onClick={() => setOpen((o) => !o)} className="w-full flex items-center gap-3 p-3 text-right hover:bg-primary/5 transition-colors">
        <span className="size-10 shrink-0 rounded-full bg-gold-gradient text-primary-foreground flex items-center justify-center shadow-sm">
          <Receipt className="size-5" />
        </span>
        <span className="flex-1 min-w-0">
          <span className="block font-bold">فواتيره</span>
          <span className="block text-xs text-muted-foreground">كل فاتورة وقطعها، من كل الفروع</span>
        </span>
        <ChevronDown className={`size-5 text-primary transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        isLoading ? <div className="flex justify-center py-6"><Loader2 className="size-5 animate-spin text-primary" /></div>
          : !data?.length ? <p className="p-4 text-center text-sm text-muted-foreground">ما فيش فواتير برقمه.</p>
          : <InvoiceList rows={data} highlight={highlight} />
      )}
    </div>
  );
}

function InvoiceList({ rows, highlight }: { rows: Row[]; highlight?: number }) {
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState<number | null>(highlight ?? null);

  const live = rows.filter((r) => !r.is_deleted);
  const sales = live.filter((r) => r.kind === "sale");
  const sign = (r: Row) => (r.kind === "return" ? -1 : 1);
  const total = live.reduce((s, r) => s + sign(r) * Math.abs(Number(r.net_ld)), 0);
  const grams = live.reduce((s, r) => s + sign(r) * Math.abs(Number(r.grams)), 0);
  const first = sales.length ? sales[sales.length - 1].sold_at : null;

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return rows;
    return rows.filter((r) => r.invoice_no.includes(t) || (r.salesman ?? "").toLowerCase().includes(t)
      || r.branch_name.includes(t) || r.pieces.some((p) => `${p.desc ?? ""} ${p.code ?? ""}`.toLowerCase().includes(t)));
  }, [rows, q]);

  const groups = useMemo(() => {
    const m = new Map<string, Row[]>();
    for (const r of shown) { const k = month(r.sold_at); m.set(k, [...(m.get(k) ?? []), r]); }
    return [...m.entries()];
  }, [shown]);

  return (
    <div className="border-t border-primary/15">
      <div className="grid grid-cols-3 gap-2 p-3">
        <Stat label="مجموع شرياته" value={`${n0(total)}`} unit="د.ل" />
        <Stat label="الوزن" value={g2(grams)} unit="قرام" />
        <Stat label="الفواتير" value={`${sales.length}`} unit={first ? `من ${month(first)}` : ""} />
      </div>
      {rows.length > 5 && (
        <div className="px-3 pb-2">
          <div className="relative">
            <Search className="size-4 absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="رقم الفاتورة، القطعة، ولا البايع"
              className="w-full rounded-lg border bg-background pr-8 pl-3 py-1.5 text-sm" />
          </div>
        </div>
      )}
      <div className="max-h-[60vh] overflow-y-auto">
        {!groups.length && <p className="p-4 text-center text-sm text-muted-foreground">ما فيش فاتورة بهذا البحث.</p>}
        {groups.map(([m, list]) => (
          <div key={m}>
            <p className="sticky top-0 z-10 bg-background/95 backdrop-blur px-3 py-1 text-[11px] font-bold text-primary border-y border-primary/10">{m}</p>
            <ul className="divide-y">
              {list.map((r) => (
                <InvoiceRow key={r.invoice_id} r={r} open={openId === r.invoice_id} mark={highlight === r.invoice_id}
                  onToggle={() => setOpenId((x) => (x === r.invoice_id ? null : r.invoice_id))} />
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}

function Stat({ label, value, unit }: { label: string; value: string; unit: string }) {
  return (
    <div className="rounded-xl bg-background border p-2 text-center">
      <p className="text-[10px] text-muted-foreground">{label}</p>
      <p className="text-base font-black leading-tight" dir="ltr">{value}</p>
      <p className="text-[10px] text-muted-foreground truncate">{unit}</p>
    </div>
  );
}

function InvoiceRow({ r, open, mark, onToggle }: { r: Row; open: boolean; mark: boolean; onToggle: () => void }) {
  const ret = r.kind === "return";
  const amount = Math.abs(Number(r.net_ld));
  return (
    <li className={mark ? "bg-primary/10" : ""}>
      <button onClick={onToggle} className={`w-full text-right px-3 py-2.5 hover:bg-muted/40 transition-colors ${r.is_deleted ? "opacity-55" : ""}`}>
        <div className="flex items-center gap-2">
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold">
              {day(r.sold_at)} <span className="text-xs font-normal text-muted-foreground">{clock(r.sold_at)}</span>
              {ret && <span className="mr-1.5 text-[10px] rounded bg-red-100 text-red-800 px-1.5 py-0.5">مرتجع</span>}
              {r.is_deleted && <span className="mr-1.5 text-[10px] rounded bg-muted text-muted-foreground px-1.5 py-0.5">محذوفة</span>}
            </p>
            <p className="text-[11px] text-muted-foreground flex flex-wrap items-center gap-x-2">
              <span className="inline-flex items-center gap-0.5"><Store className="size-3" />{r.branch_name} #{r.invoice_no}</span>
              {r.salesman && <span className="inline-flex items-center gap-0.5"><UserRound className="size-3" />{r.salesman}</span>}
            </p>
          </div>
          <div className="text-left shrink-0">
            <p className={`text-sm font-black ${ret ? "text-red-700" : ""} ${r.is_deleted ? "line-through" : ""}`} dir="ltr">
              {ret ? "−" : ""}{n0(amount)} <span className="text-[10px] font-normal">د.ل</span>
            </p>
            <p className="text-[11px] text-muted-foreground" dir="ltr">{g2(Math.abs(Number(r.grams)))} g</p>
          </div>
          <ChevronDown className={`size-4 shrink-0 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`} />
        </div>
      </button>
      {open && (
        <div className="px-3 pb-3">
          <div className="rounded-xl border bg-muted/30 divide-y text-xs">
            {r.pieces.length ? r.pieces.map((p, k) => (
              <div key={k} className="flex items-center gap-2 px-2.5 py-1.5">
                <span className="flex-1 min-w-0 truncate">{p.desc || "قطعة"}{p.pcs && p.pcs > 1 ? ` ×${p.pcs}` : ""}</span>
                {p.code && <span className="text-[10px] rounded bg-background border px-1.5" dir="ltr">{p.code}</span>}
                {p.grams != null && <span className="text-muted-foreground" dir="ltr">{g2(p.grams)} g</span>}
                <span className="font-semibold w-20 text-left" dir="ltr">{n0(p.ld)}</span>
              </div>
            )) : <p className="px-2.5 py-2 text-muted-foreground">ما فيش تفاصيل قطع.</p>}
            {Number(r.discount_ld) > 0 && (
              <div className="flex justify-between px-2.5 py-1.5 text-emerald-800"><span>خصم</span><span dir="ltr">−{n0(Number(r.discount_ld))}</span></div>
            )}
            {r.customer_name && <p className="px-2.5 py-1.5 text-muted-foreground">الاسم في الفاتورة: {r.customer_name}</p>}
          </div>
        </div>
      )}
    </li>
  );
}

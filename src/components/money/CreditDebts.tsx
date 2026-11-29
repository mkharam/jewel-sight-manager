// «الديون»: الزبائن اللي شروا بالآجل («بيع بالآجل» = SELL في أمارسوفت) وقدّاش باقي عليهم.
// أمارسوفت يبعتلنا فاتورة الآجل بس، مش السداد — فالسداد يتسجّل هنا («تسجيل دفعة»)، والباقي = الآجل − المدفوع.
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ChevronDown, Loader2, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { sb, branchLabel, formatLD, tripoliToday } from "@/lib/amarsoft";
import { waPhone } from "@/lib/loyalty";

type Inv = {
  invoice_id: number; branch_code: string; invoice_no: string; sold_at: string; customer: string | null; phone9: string | null; seller: string | null;
  credit_dirhams: number; paid_dirhams: number; last_paid_on: string | null;
};
type Group = { key: string; name: string; phone9: string | null; invs: Inv[]; credit: number; paid: number; left: number; oldest: string; nameless: boolean };
const daysAgo = (iso: string) => Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
const day = (iso: string) => new Intl.DateTimeFormat("ar-LY", { timeZone: "Africa/Tripoli", day: "numeric", month: "short", year: "numeric" }).format(new Date(iso));

export default function CreditDebts() {
  const qc = useQueryClient();
  const [show, setShow] = useState<"open" | "paid">("open");
  const [branch, setBranch] = useState("all");
  const [open, setOpen] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const { data, isLoading, error } = useQuery({
    queryKey: ["credit-debts"],
    queryFn: async () => {
      const { data, error } = await sb.rpc("credit_debts");
      if (error) throw error;
      return ((data ?? []) as Inv[]).map((r) => ({ ...r, credit_dirhams: Number(r.credit_dirhams), paid_dirhams: Number(r.paid_dirhams) }));
    },
  });
  const pay = useMutation({
    mutationFn: async (p: { invoice_id: number; amount: number; note: string }) => {
      const { error } = await sb.from("credit_payments").insert({ invoice_id: p.invoice_id, amount_dirhams: Math.round(p.amount * 1000), note: p.note || null, paid_on: tripoliToday() });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("تسجّلت الدفعة"); qc.invalidateQueries({ queryKey: ["credit-debts"] }); },
    onError: (e: Error) => toast.error(e.message),
  });

  const groups = useMemo(() => {
    const m = new Map<string, Group>();
    for (const r of data ?? []) {
      if (branch !== "all" && r.branch_code !== branch) continue;
      // نفس الزبون: بالرقم، ولا بالاسم، ولا الفاتورة وحدها لو ما فيهاش لا اسم ولا رقم.
      const key = r.phone9 ? `p:${r.phone9}` : r.customer ? `n:${r.customer}` : `i:${r.invoice_id}`;
      const g = m.get(key) ?? { key, name: r.customer ?? "بلا اسم", phone9: r.phone9, invs: [], credit: 0, paid: 0, left: 0, oldest: r.sold_at, nameless: !r.customer && !r.phone9 };
      g.invs.push(r); g.credit += r.credit_dirhams; g.paid += r.paid_dirhams;
      if (r.customer && g.name === "بلا اسم") g.name = r.customer;
      if (r.credit_dirhams - r.paid_dirhams > 0 && r.sold_at < g.oldest) g.oldest = r.sold_at;
      m.set(key, g);
    }
    return [...m.values()].map((g) => ({ ...g, left: Math.max(g.credit - g.paid, 0) }))
      .filter((g) => (show === "open" ? g.left > 0 : g.left === 0))
      .filter((g) => !q.trim() || g.name.includes(q.trim()) || (g.phone9 ?? "").includes(q.replace(/\D/g, "").slice(-9) || "§"))
      .sort((a, b) => b.left - a.left || b.credit - a.credit);
  }, [data, branch, show, q]);
  const totalLeft = groups.reduce((t, g) => t + g.left, 0);
  const nameless = groups.filter((g) => g.nameless).length;
  const branches = useMemo(() => [...new Set((data ?? []).map((r) => r.branch_code))].sort(), [data]);

  if (isLoading) return <div className="flex justify-center py-12"><Loader2 className="size-6 animate-spin text-primary" /></div>;
  if (error) return <Card className="p-4 text-sm text-destructive">ما قدرناش نجيبو الديون.</Card>;

  return (
    <div className="mx-auto max-w-3xl space-y-3">
      <Card className="p-3 space-y-1">
        <p className="text-sm">{show === "open" ? "باقي على الزبائن" : "ديون تسدّدت"}: <b className="text-lg">{formatLD(totalLeft || groups.reduce((t, g) => t + g.credit, 0))}</b> — {groups.length} زبون</p>
        <p className="text-[11px] text-muted-foreground">
          من فواتير «بيع بالآجل» في أمارسوفت. أمارسوفت ما يبعتش السداد، فلما الزبون يدفع سجّلها هنا («تسجيل دفعة») باش الباقي يكون صحيح.
        </p>
        {show === "open" && nameless > 0 && (
          <p className="flex items-center gap-1 text-xs text-red-600"><AlertTriangle className="size-3.5 shrink-0" />{nameless} فاتورة آجل بلا اسم ولا رقم زبون — ما نعرفوش على مين الدين. لازم البائع يكتبهم.</p>
        )}
      </Card>
      <div className="grid grid-cols-2 gap-1.5">
        <Button size="sm" variant={show === "open" ? "default" : "outline"} onClick={() => setShow("open")}>عليهم دين</Button>
        <Button size="sm" variant={show === "paid" ? "default" : "outline"} onClick={() => setShow("paid")}>سدّدوا</Button>
      </div>
      <div className="flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
        <Button size="sm" variant={branch === "all" ? "default" : "outline"} className="shrink-0" onClick={() => setBranch("all")}>كل الفروع</Button>
        {branches.map((b) => <Button key={b} size="sm" variant={branch === b ? "default" : "outline"} className="shrink-0" onClick={() => setBranch(b)}>{branchLabel(b)}</Button>)}
      </div>
      <Input placeholder="دوّر بالاسم ولا الرقم" value={q} onChange={(e) => setQ(e.target.value)} />

      <Card className="divide-y">
        {!groups.length && <p className="p-4 text-center text-sm text-muted-foreground">ما فيش.</p>}
        {groups.map((g) => (
          <div key={g.key} className="p-2">
            <button type="button" className="flex w-full items-start justify-between gap-2 text-right" onClick={() => setOpen(open === g.key ? null : g.key)}>
              <div className="min-w-0">
                <p className={`truncate font-semibold ${g.nameless ? "text-red-600" : ""}`}>{g.name}</p>
                {g.phone9 && <p className="text-xs text-muted-foreground" dir="ltr">0{g.phone9}</p>}
                <p className="text-[11px] text-muted-foreground">{g.invs.length} فاتورة · أقدم دين من {daysAgo(g.oldest)} يوم</p>
              </div>
              <div className="shrink-0 text-left">
                <p className="font-bold tabular-nums">{formatLD(show === "open" ? g.left : g.credit)}</p>
                {g.paid > 0 && show === "open" && <p className="text-[10px] text-emerald-700">دفع {formatLD(g.paid)} من {formatLD(g.credit)}</p>}
                <ChevronDown className={`mr-auto size-4 text-muted-foreground transition ${open === g.key ? "rotate-180" : ""}`} />
              </div>
            </button>
            {open === g.key && (
              <div className="mt-2 space-y-2">
                {g.phone9 && waPhone(g.phone9) && (
                  <a href={`https://wa.me/${waPhone(g.phone9)}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-emerald-700"><MessageCircle className="size-3.5" />واتساب</a>
                )}
                {g.invs.map((r) => <InvoiceLine key={r.invoice_id} r={r} onPay={(amount, note) => pay.mutate({ invoice_id: r.invoice_id, amount, note })} busy={pay.isPending} />)}
              </div>
            )}
          </div>
        ))}
      </Card>
    </div>
  );
}

function InvoiceLine({ r, onPay, busy }: { r: Inv; onPay: (amountLd: number, note: string) => void; busy: boolean }) {
  const left = Math.max(r.credit_dirhams - r.paid_dirhams, 0);
  const [amt, setAmt] = useState(String(Math.round(left / 1000)));
  const [note, setNote] = useState("");
  const [form, setForm] = useState(false);
  return (
    <div className="rounded-lg bg-muted/40 p-2 text-xs space-y-1">
      <div className="flex justify-between gap-2">
        <span>فاتورة {r.invoice_no} · {branchLabel(r.branch_code)} · {r.seller ?? "—"} · {day(r.sold_at)}</span>
        <span className="shrink-0 font-semibold tabular-nums">{formatLD(left)}</span>
      </div>
      <p className="text-muted-foreground">آجل {formatLD(r.credit_dirhams)}{r.paid_dirhams > 0 && ` · دفع ${formatLD(r.paid_dirhams)}`}{r.last_paid_on && ` · آخر دفعة ${r.last_paid_on}`}</p>
      {left > 0 && (form ? (
        <div className="flex flex-wrap gap-1.5">
          <Input className="h-8 w-28" inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value)} placeholder="د.ل" />
          <Input className="h-8 flex-1" value={note} onChange={(e) => setNote(e.target.value)} placeholder="ملاحظة (نقدي، حوالة…)" />
          <Button size="sm" className="h-8" disabled={busy || !(Number(amt) > 0) || Number(amt) * 1000 > left + 1}
            onClick={() => { onPay(Number(amt), note); setForm(false); }}>سجّل</Button>
        </div>
      ) : <Button size="sm" variant="outline" className="h-7" onClick={() => setForm(true)}>تسجيل دفعة</Button>)}
    </div>
  );
}

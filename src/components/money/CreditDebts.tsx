// «الديون»: الزبائن اللي شروا بالآجل («بيع بالآجل» = SELL في أمارسوفت) وقدّاش باقي عليهم.
// أمارسوفت يبعتلنا فاتورة الآجل بس، مش السداد — فالسداد يتسجّل هنا («تسجيل دفعة»)، والباقي = الآجل − المدفوع.
//
// من 6 ديسمبر 2026 أي دين جديد يتحسب بالدولار بسعر يوم البيع (credit_usd في قاعدة البيانات)، والزبون يدفع
// بالدولار ولا بالدينار بسعر الدولار يوم الدفع. الديون القديمة تبقى بالدينار. الزبون يتبلّغ بواتساب برسالة
// جاهزة، والتطبيق يسجّل منو بلّغه ومتى. مشرف الفرع يشوف ديون فرعه بس (قاعدة البيانات تفلترها).
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, ChevronDown, Loader2, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { sb, branchLabel, formatLD, tripoliToday } from "@/lib/amarsoft";
import { waPhone } from "@/lib/loyalty";
import { debtMessage, formatUSD } from "@/lib/creditUsd";

type Inv = {
  invoice_id: number; branch_code: string; invoice_no: string; sold_at: string; customer: string | null; phone9: string | null; seller: string | null;
  /** للدين بالدولار: الآجل والمدفوع بالدينار بسعر اليوم — فالفرق دايماً «الباقي بالدينار اليوم». */
  credit_dirhams: number; paid_dirhams: number; last_paid_on: string | null;
  is_usd: boolean; credit_usd: number; paid_usd: number; usd_rate: number | null; rate_day: string | null; sale_dirhams: number | null;
  notified_at: string | null; notified_by: string | null;
};
type Group = {
  key: string; name: string; phone9: string | null; branch_code: string; invs: Inv[]; credit: number; paid: number; left: number; oldest: string; nameless: boolean;
  /** الباقي بالدولار (الديون الجديدة)، والباقي بالدينار من الديون القديمة. */
  usdLeft: number; usdCredit: number; oldLeft: number; unnotified: number;
};
type Pay = { invoice_id: number; currency: "LYD" | "USD"; amount: number; note: string };

const daysAgo = (iso: string) => Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
const day = (iso: string) => new Intl.DateTimeFormat("ar-LY", { timeZone: "Africa/Tripoli", day: "numeric", month: "short", year: "numeric" }).format(new Date(iso));
const usdLeftOf = (r: Inv) => (r.is_usd ? Math.max(Math.round((r.credit_usd - r.paid_usd) * 100) / 100, 0) : 0);
const num = (v: unknown) => (v == null ? 0 : Number(v));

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
      return (data ?? []) as Record<string, unknown>[];
    },
  });
  const rows = useMemo<Inv[]>(() => (data ?? []).map((r) => ({
    ...(r as unknown as Inv),
    credit_dirhams: num(r.credit_dirhams), paid_dirhams: num(r.paid_dirhams),
    is_usd: !!r.is_usd, credit_usd: num(r.credit_usd), paid_usd: num(r.paid_usd),
    usd_rate: r.usd_rate == null ? null : Number(r.usd_rate), sale_dirhams: r.sale_dirhams == null ? null : Number(r.sale_dirhams),
  })), [data]);
  // سعر الدولار اليوم — نفسه في كل السطور.
  const rate = data?.[0]?.rate_today == null ? null : Number(data[0].rate_today);
  const rateDay = (data?.[0]?.rate_today_day as string | undefined) ?? null;

  const pay = useMutation({
    mutationFn: async (p: Pay) => {
      // الدفعة بالدينار تتسجّل زي ما كانت؛ قاعدة البيانات تحسب قيمتها بالدولار لو الدين بالدولار.
      const row = p.currency === "USD"
        ? { invoice_id: p.invoice_id, currency: "USD", amount_usd: Math.round(p.amount * 100) / 100, note: p.note || null, paid_on: tripoliToday() }
        : { invoice_id: p.invoice_id, amount_dirhams: Math.round(p.amount * 1000), note: p.note || null, paid_on: tripoliToday() };
      const { error } = await sb.from("credit_payments").insert(row);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("تسجّلت الدفعة"); qc.invalidateQueries({ queryKey: ["credit-debts"] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  const notify = useMutation({
    mutationFn: async (ids: number[]) => {
      const { error } = await sb.rpc("credit_mark_notified", { p_invoice_ids: ids });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["credit-debts"] }),
    onError: (e: Error) => toast.error(`ما تسجّلش التبليغ: ${e.message}`),
  });

  const groups = useMemo(() => {
    const m = new Map<string, Group>();
    for (const r of rows) {
      if (branch !== "all" && r.branch_code !== branch) continue;
      // نفس الزبون: بالرقم، ولا بالاسم، ولا الفاتورة وحدها لو ما فيهاش لا اسم ولا رقم.
      const key = r.phone9 ? `p:${r.phone9}` : r.customer ? `n:${r.customer}` : `i:${r.invoice_id}`;
      const g = m.get(key) ?? {
        key, name: r.customer ?? "بلا اسم", phone9: r.phone9, branch_code: r.branch_code, invs: [], credit: 0, paid: 0, left: 0,
        oldest: r.sold_at, nameless: !r.customer && !r.phone9, usdLeft: 0, usdCredit: 0, oldLeft: 0, unnotified: 0,
      };
      const leftInv = Math.max(r.credit_dirhams - r.paid_dirhams, 0);
      g.invs.push(r); g.credit += r.credit_dirhams; g.paid += r.paid_dirhams;
      if (r.is_usd) {
        g.usdCredit += r.credit_usd; g.usdLeft += usdLeftOf(r);
        if (usdLeftOf(r) > 0 && !r.notified_at) g.unnotified += 1;
      } else g.oldLeft += leftInv;
      if (r.customer && g.name === "بلا اسم") g.name = r.customer;
      if (leftInv > 0 && r.sold_at < g.oldest) g.oldest = r.sold_at;
      m.set(key, g);
    }
    return [...m.values()].map((g) => ({ ...g, left: Math.max(g.credit - g.paid, 0) }))
      .filter((g) => (show === "open" ? g.left > 0 : g.left === 0))
      .filter((g) => !q.trim() || g.name.includes(q.trim()) || (g.phone9 ?? "").includes(q.replace(/\D/g, "").slice(-9) || "§"))
      .sort((a, b) => b.left - a.left || b.credit - a.credit);
  }, [rows, branch, show, q]);
  const totalLeft = groups.reduce((t, g) => t + g.left, 0);
  const totalUsd = groups.reduce((t, g) => t + g.usdLeft, 0);
  const nameless = groups.filter((g) => g.nameless).length;
  const unnotified = groups.filter((g) => g.unnotified > 0).length;
  const branches = useMemo(() => [...new Set(rows.map((r) => r.branch_code))].sort(), [rows]);

  if (isLoading) return <div className="flex justify-center py-12"><Loader2 className="size-6 animate-spin text-primary" /></div>;
  if (error) return <Card className="p-4 text-sm text-destructive">ما قدرناش نجيبو الديون.</Card>;

  return (
    <div className="mx-auto max-w-3xl space-y-3">
      <Card className="p-3 space-y-1">
        <p className="text-sm">{show === "open" ? "باقي على الزبائن" : "ديون تسدّدت"}: <b className="text-lg">{formatLD(totalLeft || groups.reduce((t, g) => t + g.credit, 0))}</b> — {groups.length} زبون</p>
        {show === "open" && totalUsd > 0 && (
          <p className="text-sm">منها بالدولار: <b className="tabular-nums" dir="ltr">{formatUSD(totalUsd)}</b>{rate && <span className="text-muted-foreground"> = {formatLD(totalUsd * rate * 1000)} بسعر اليوم</span>}</p>
        )}
        {rate && <p className="text-xs text-muted-foreground">دولار اليوم (الموازي): <b className="tabular-nums">{rate}</b> د.ل{rateDay && rateDay !== tripoliToday() && ` — آخر سعر مسجّل ${rateDay}`}</p>}
        <p className="text-[11px] text-muted-foreground">
          من 6 ديسمبر 2026 أي بيع بالآجل يتحسب دينه بالدولار بسعر الدولار يوم البيع. الزبون يدفع بالدولار، ولا بالدينار بسعر الدولار يوم الدفع. الديون اللي قبلها تبقى بالدينار.
          أمارسوفت ما يبعتش السداد، فلما الزبون يدفع سجّلها هنا («تسجيل دفعة») باش الباقي يكون صحيح.
        </p>
        {show === "open" && unnotified > 0 && (
          <p className="flex items-center gap-1 text-xs text-red-600"><AlertTriangle className="size-3.5 shrink-0" />{unnotified} زبون عليه دين بالدولار وما تبلّغش — افتحه واضغط «بلّغه بواتساب».</p>
        )}
        {show === "open" && nameless > 0 && (
          <p className="flex items-center gap-1 text-xs text-red-600"><AlertTriangle className="size-3.5 shrink-0" />{nameless} فاتورة آجل بلا اسم ولا رقم زبون — ما نعرفوش على مين الدين. لازم البائع يكتبهم.</p>
        )}
      </Card>
      <div className="grid grid-cols-2 gap-1.5">
        <Button size="sm" variant={show === "open" ? "default" : "outline"} onClick={() => setShow("open")}>عليهم دين</Button>
        <Button size="sm" variant={show === "paid" ? "default" : "outline"} onClick={() => setShow("paid")}>سدّدوا</Button>
      </div>
      {/* مشرف الفرع يجيه فرعه بس — ما فيش داعي للأزرار. */}
      {branches.length > 1 && (
        <div className="flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
          <Button size="sm" variant={branch === "all" ? "default" : "outline"} className="shrink-0" onClick={() => setBranch("all")}>كل الفروع</Button>
          {branches.map((b) => <Button key={b} size="sm" variant={branch === b ? "default" : "outline"} className="shrink-0" onClick={() => setBranch(b)}>{branchLabel(b)}</Button>)}
        </div>
      )}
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
                {show === "open" && g.unnotified > 0 && <p className="text-[11px] font-semibold text-red-600">ما تبلّغش بالدولار</p>}
              </div>
              <div className="shrink-0 text-left">
                <GroupAmount g={g} show={show} />
                <ChevronDown className={`mr-auto size-4 text-muted-foreground transition ${open === g.key ? "rotate-180" : ""}`} />
              </div>
            </button>
            {open === g.key && (
              <div className="mt-2 space-y-2">
                <Notify g={g} rate={rate} busy={notify.isPending} onNotified={(ids) => notify.mutate(ids)} />
                {g.invs.map((r) => (
                  <InvoiceLine key={r.invoice_id} r={r} rate={rate} busy={pay.isPending}
                    onPay={(currency, amount, note) => pay.mutate({ invoice_id: r.invoice_id, currency, amount, note })} />
                ))}
              </div>
            )}
          </div>
        ))}
      </Card>
    </div>
  );
}

function GroupAmount({ g, show }: { g: Group; show: "open" | "paid" }) {
  if (show === "paid" || g.usdCredit === 0) {
    return (
      <>
        <p className="font-bold tabular-nums">{formatLD(show === "open" ? g.left : g.credit)}</p>
        {g.paid > 0 && show === "open" && <p className="text-[10px] text-emerald-700">دفع {formatLD(g.paid)} من {formatLD(g.credit)}</p>}
      </>
    );
  }
  // عليه دين بالدولار: الدولار هو الأساس، والدينار تقريبي بسعر اليوم.
  return (
    <>
      <p className="font-bold tabular-nums" dir="ltr">{formatUSD(g.usdLeft)}{g.oldLeft > 0 && <span className="text-sm"> + {formatLD(g.oldLeft)}</span>}</p>
      <p className="text-[10px] text-muted-foreground">≈ {formatLD(g.left)} اليوم</p>
    </>
  );
}

/** زر واتساب برسالة جاهزة فيها الدين بالدولار — لما ينضغط يتسجّل إن الزبون تبلّغ. */
function Notify({ g, rate, busy, onNotified }: { g: Group; rate: number | null; busy: boolean; onNotified: (ids: number[]) => void }) {
  const phone = g.phone9 ? waPhone(g.phone9) : null;
  const usdOpen = g.invs.filter((r) => usdLeftOf(r) > 0);
  if (!usdOpen.length) {
    return phone ? (
      <a href={`https://wa.me/${phone}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-emerald-700"><MessageCircle className="size-3.5" />واتساب</a>
    ) : null;
  }
  if (!phone) {
    return <p className="text-xs text-red-600">ما فيش رقم للزبون — ما نقدروش نبلّغوه بالدولار. لازم يتكتب رقمه في الفاتورة في أمارسوفت.</p>;
  }
  const text = debtMessage({
    name: g.name === "بلا اسم" ? null : g.name, branchCode: g.branch_code, rate,
    invoices: usdOpen.map((r) => ({ invoice_no: r.invoice_no, sold_at: r.sold_at, credit_usd: r.credit_usd, left_usd: usdLeftOf(r) })),
  });
  const last = usdOpen.filter((r) => r.notified_at).sort((a, b) => (b.notified_at! > a.notified_at! ? 1 : -1))[0];
  return (
    <div className="space-y-1">
      <Button asChild size="sm" className="h-8 bg-emerald-600 hover:bg-emerald-700" aria-busy={busy}>
        <a href={`https://wa.me/${phone}?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer"
          onClick={() => onNotified(usdOpen.map((r) => r.invoice_id))}>
          <MessageCircle className="size-4 ml-1" />بلّغه بواتساب
        </a>
      </Button>
      {last && g.unnotified === 0 && (
        <p className="flex items-center gap-1 text-[11px] text-emerald-700">
          <CheckCircle2 className="size-3.5" />تبلّغ {day(last.notified_at!)}{last.notified_by && ` · ${last.notified_by}`}
        </p>
      )}
    </div>
  );
}

function InvoiceLine({ r, rate, onPay, busy }: { r: Inv; rate: number | null; onPay: (currency: "LYD" | "USD", amount: number, note: string) => void; busy: boolean }) {
  const left = Math.max(r.credit_dirhams - r.paid_dirhams, 0);
  const leftUsd = usdLeftOf(r);
  const [currency, setCurrency] = useState<"LYD" | "USD">("LYD");
  const [amt, setAmt] = useState(String(Math.round(left / 1000)));
  const [note, setNote] = useState("");
  const [form, setForm] = useState(false);
  const value = Number(amt);

  if (!r.is_usd) {
    return (
      <div className="rounded-lg bg-muted/40 p-2 text-xs space-y-1">
        <div className="flex justify-between gap-2">
          <span>فاتورة {r.invoice_no} · {branchLabel(r.branch_code)} · {r.seller ?? "—"} · {day(r.sold_at)}</span>
          <span className="shrink-0 font-semibold tabular-nums">{formatLD(left)}</span>
        </div>
        <p className="text-muted-foreground">آجل {formatLD(r.credit_dirhams)}{r.paid_dirhams > 0 && ` · دفع ${formatLD(r.paid_dirhams)}`}{r.last_paid_on && ` · آخر دفعة ${r.last_paid_on}`} · دين قديم بالدينار</p>
        {left > 0 && (form ? (
          <div className="flex flex-wrap gap-1.5">
            <Input className="h-8 w-28" inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value)} placeholder="د.ل" />
            <Input className="h-8 flex-1" value={note} onChange={(e) => setNote(e.target.value)} placeholder="ملاحظة (نقدي، حوالة…)" />
            <Button size="sm" className="h-8" disabled={busy || !(value > 0) || value * 1000 > left + 1}
              onClick={() => { onPay("LYD", value, note); setForm(false); }}>سجّل</Button>
          </div>
        ) : <Button size="sm" variant="outline" className="h-7" onClick={() => setForm(true)}>تسجيل دفعة</Button>)}
      </div>
    );
  }

  // دين بالدولار: قيمة الدفعة بالدولار (الدينار يتحوّل بسعر اليوم) ما تفوتش الباقي.
  const asUsd = currency === "USD" ? value : rate ? value / rate : NaN;
  const tooMuch = asUsd > leftUsd + 0.1;
  const pick = (c: "LYD" | "USD") => {
    setCurrency(c);
    setAmt(c === "USD" ? String(leftUsd) : rate ? String(Math.round(leftUsd * rate)) : "");
  };
  return (
    <div className="rounded-lg bg-muted/40 p-2 text-xs space-y-1">
      <div className="flex justify-between gap-2">
        <span>فاتورة {r.invoice_no} · {branchLabel(r.branch_code)} · {r.seller ?? "—"} · {day(r.sold_at)}</span>
        <span className="shrink-0 font-semibold tabular-nums" dir="ltr">{formatUSD(leftUsd)}</span>
      </div>
      <p className="text-muted-foreground">
        دين <b dir="ltr">{formatUSD(r.credit_usd)}</b> = {formatLD(r.sale_dirhams)} بسعر {r.usd_rate} يوم {r.rate_day}
        {r.paid_usd > 0 && <> · دفع <span dir="ltr">{formatUSD(r.paid_usd)}</span></>}
        {r.last_paid_on && ` · آخر دفعة ${r.last_paid_on}`}
      </p>
      {leftUsd > 0 && rate && <p className="text-muted-foreground">الباقي اليوم ≈ {formatLD(left)} (دولار {rate})</p>}
      {leftUsd > 0 && (form ? (
        <div className="space-y-1.5">
          <div className="flex gap-1.5">
            <Button size="sm" className="h-7" variant={currency === "LYD" ? "default" : "outline"} onClick={() => pick("LYD")}>دفع بالدينار</Button>
            <Button size="sm" className="h-7" variant={currency === "USD" ? "default" : "outline"} onClick={() => pick("USD")}>دفع بالدولار</Button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Input className="h-8 w-28" inputMode="decimal" dir="ltr" value={amt} onChange={(e) => setAmt(e.target.value)}
              placeholder={currency === "USD" ? "$" : "د.ل"} aria-label={currency === "USD" ? "المبلغ بالدولار" : "المبلغ بالدينار"} />
            <Input className="h-8 flex-1" value={note} onChange={(e) => setNote(e.target.value)} placeholder="ملاحظة (نقدي، حوالة…)" />
            <Button size="sm" className="h-8" disabled={busy || !(value > 0) || !(asUsd > 0) || tooMuch}
              onClick={() => { onPay(currency, value, note); setForm(false); }}>سجّل</Button>
          </div>
          {currency === "LYD" && value > 0 && rate && (
            <p className={tooMuch ? "text-red-600" : "text-muted-foreground"}>= <span dir="ltr">{formatUSD(asUsd)}</span> بسعر اليوم {rate}{tooMuch && " — أكثر من الباقي"}</p>
          )}
          {currency === "USD" && tooMuch && <p className="text-red-600">أكثر من الباقي ({formatUSD(leftUsd)})</p>}
        </div>
      ) : <Button size="sm" variant="outline" className="h-7" onClick={() => { pick("LYD"); setForm(true); }}>تسجيل دفعة</Button>)}
    </div>
  );
}

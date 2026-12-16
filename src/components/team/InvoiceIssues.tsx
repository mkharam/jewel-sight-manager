// «فواتيره بالتفصيل» في تفاصيل الموظف في «المتصدرون» (الإدارة بس): كل فاتورة بوقت البيع ووقت ما دخلت المنظومة ووقت
// الطباعة، وشن ناقصها (في وقتها، الولاء، اسم/رقم الزبون، القطع القديمة). مسكّرة، تتحمّل بالضغط. الحسبة في src/lib/invoiceIssues.ts.
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, Loader2 } from "lucide-react";
import { sb } from "@/lib/amarsoft";
import { FILTERS, fmtSale, fmtWhen, issuesOf, matches, summaryOf, type InvoiceIssueRow, type IssueFilter } from "@/lib/invoiceIssues";
import { cn } from "@/lib/utils";

type Props = { start: string; end: string; branch: string; sman: string };

export default function InvoiceIssues(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-3 rounded-lg border">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
        className="flex min-h-10 w-full items-center justify-between gap-2 px-3 py-2 text-start text-sm font-bold">
        <span>🔎 فواتيره بالتفصيل — شن ناقص في كل فاتورة وامتى صارت</span>
        <ChevronDown className={cn("size-4 shrink-0 transition-transform", open && "rotate-180")} />
      </button>
      {open && <Body {...props} />}
    </div>
  );
}

function Body({ start, end, branch, sman }: Props) {
  const [f, setF] = useState<IssueFilter>("bad");
  const { data, isLoading, error } = useQuery({
    queryKey: ["leaderboard-invoice-issues", start, end, branch, sman],
    queryFn: async () => {
      const { data, error } = await sb.rpc("leaderboard_invoice_issues", { p_start: start, p_end: end, p_branch: branch, p_sman: sman });
      if (error) throw error;
      return (data ?? []) as InvoiceIssueRow[];
    },
  });
  if (isLoading) return <div className="flex justify-center py-6"><Loader2 className="size-5 animate-spin text-primary" /></div>;
  if (error) return <p className="px-3 pb-3 text-xs text-red-600">ما قدرناش نجيبوا الفواتير.</p>;
  const rows = data ?? [];
  if (!rows.length) return <p className="px-3 pb-3 text-xs text-muted-foreground">ما فيش فواتير في الشهر هذا.</p>;
  const s = summaryOf(rows);
  const count: Record<IssueFilter, number> = { bad: s.bad, late: s.late, card: s.card, rec: s.rec, old: s.old, skip: s.skip, all: s.total };
  const shown = rows.filter((r) => matches(r, f));

  return (
    <div className="space-y-2 px-3 pb-3 text-xs">
      <p className="leading-relaxed tabular-nums">
        من <b>{s.total}</b> فاتورة: <b className={s.late ? "text-red-600" : "text-emerald-600"}>{s.late}</b> مش في وقتها
        (من {s.known} عرفنا وقت دخولها) · <b className={s.card ? "text-red-600" : "text-emerald-600"}>{s.card}</b> بلا ولاء ·{" "}
        <b className={s.rec ? "text-red-600" : "text-emerald-600"}>{s.rec}</b> ناقصة اسم أو رقم · 🔁 {s.repeat} زبون راجع · 🆕 {s.fresh} جديد
        {s.old ? <> · 🕰️ {s.old} فيها قطع قديمة</> : null}
      </p>
      <details className="text-muted-foreground">
        <summary className="cursor-pointer">كيف تنحسب «في وقتها»؟</summary>
        <p className="mt-1 leading-relaxed">
          الفاتورة في وقتها لو دخلت المنظومة نفس يوم البيع. الطباعة مش شرط من ديسمبر 2026 (الطابعة توقف مرات) — تبان هنا
          للمعلومة بس؛ قبل ديسمبر كانت لازم تنطبع في 10 دقايق. «دخلت» = وقت ما انحفظت في أمارسوفت
          (ساعة السيرفر ورا بحوالي 7 دقايق). اليوم اللي الإدارة وافقت إن «المنظومة طاحت» فيه، والفاتورة اللي ما لقيناش وقت دخولها،
          ما ينحسبوش لا له لا عليه.
        </p>
      </details>
      <div className="flex gap-1.5 overflow-x-auto pb-1" role="tablist">
        {FILTERS.filter((x) => x.key === "bad" || x.key === "all" || count[x.key] > 0).map((x) => (
          <button key={x.key} type="button" role="tab" aria-selected={f === x.key} onClick={() => setF(x.key)}
            className={cn("min-h-9 shrink-0 rounded-full border px-3 tabular-nums", f === x.key ? "bg-primary text-primary-foreground" : "bg-background")}>
            {x.label} ({count[x.key]})
          </button>
        ))}
      </div>
      {!shown.length && <p className="py-2 text-center text-emerald-600">✓ ما فيش فواتير هنا</p>}
      <div className="space-y-1.5">
        {shown.map((r) => <InvoiceCard key={`${r.invoice_date}-${r.invoice_no}`} r={r} />)}
      </div>
    </div>
  );
}

function InvoiceCard({ r }: { r: InvoiceIssueRow }) {
  const issues = issuesOf(r);
  return (
    <div className={cn("rounded-md border p-2", issues.some((x) => x.bad) ? "border-red-500/30 bg-red-500/5" : "")}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <b className="tabular-nums">فاتورة {r.invoice_no}</b>
        <span className="tabular-nums text-muted-foreground">{Number(r.grams).toLocaleString("en-US", { maximumFractionDigits: 2 })} جم · {r.pcs} قطعة</span>
      </div>
      <p className="text-muted-foreground">
        {r.customer ?? "بلا اسم"}{r.phone ? <span className="tabular-nums" dir="ltr"> · {r.phone}</span> : " · بلا رقم"}
        {r.repeat_customer === true ? " · 🔁 راجع" : r.repeat_customer === false ? " · 🆕 جديد" : ""}
      </p>
      <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-2 tabular-nums">
        <dt className="text-muted-foreground">البيع</dt><dd>{fmtSale(r)}</dd>
        <dt className="text-muted-foreground">دخلت المنظومة</dt>
        <dd className={r.late_days ? "font-semibold text-red-600" : ""}>{fmtWhen(r.added_at)}{r.machine ? <span className="text-muted-foreground"> ({r.machine})</span> : null}</dd>
        <dt className="text-muted-foreground">انطبعت</dt>
        <dd className={r.on_time === false && !r.late_days && r.printed_ok === false ? "font-semibold text-red-600" : "text-muted-foreground"}>{r.printed_at ? fmtWhen(r.printed_at) : "ما انطبعتش"}</dd>
      </dl>
      {issues.length > 0 && (
        <ul className="mt-1 space-y-0.5">
          {issues.map((x) => <li key={x.key} className={x.bad ? "text-red-600" : "text-muted-foreground"}>{x.text}</li>)}
        </ul>
      )}
    </div>
  );
}

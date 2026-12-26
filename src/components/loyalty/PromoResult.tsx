// نتيجة عرض الولاء (داخل «عروض الولاء»، مسكّرة وتتحمّل بالضغط): مين شرى وقت العرض، بطاقته كانت عنده قبل ولا طلعت مع الشرية،
// وكم إشعار انبعتله قبل ما يشري. الفواتير من loyalty_promo_report، والإشعارات من MSTRMND (mstrmnd-push op=log).
// MSTRMND يعطي للإشعار العام العدد بس (مش بالاسم)، فالإشعار ينحسب للزبون لو بطاقته كانت مركّبة وقتها.
// رسالة القرب من المحل يطلّعها التليفون وحده وما يبلّغش بيها حد — ما فيش عدد ليها.
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { BellRing, ChevronDown, Loader2, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TZ, branchLabel, sb } from "@/lib/amarsoft";
import type { Promo } from "@/lib/loyaltyPromo";
import { groupPushes, pushesBefore, receivers, type Holder, type LogPush } from "@/lib/promoPushes";

type Row = {
  cid: string; name: string | null; phone9: string; serial: string | null; made: string | null; inst: string | null; status: string | null;
  invoice_id: number; branch_code: string; invoice_no: string; sold_at: string; ld: number; grams: number; disc: number;
};
type Report = {
  start: string; end: string; installed_before: number; installed_now: number; new_cards: number; sales: number; sales_ld: number;
  prev_sales: number; prev_sales_ld: number; no_phone: number; rows: Row[]; holders?: Holder[];
};
const LOYALTY = 908119;
const n0 = (n: number) => Math.round(Number(n)).toLocaleString("en-US");
const when = (s: string) => new Date(s).toLocaleString("en-GB", { timeZone: TZ, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

export default function PromoResult({ promo }: { promo: Promo }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <Button variant="outline" className="w-full gap-1.5" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        نتيجة العرض: مين جي وشن وصله<ChevronDown className={`size-4 transition-transform ${open ? "rotate-180" : ""}`} />
      </Button>
      {open && <Result promo={promo} />}
    </div>
  );
}

function Result({ promo }: { promo: Promo }) {
  const rep = useQuery({
    queryKey: ["loyalty-promo-report", promo.id, promo.ends_at],
    queryFn: async () => {
      const { data, error } = await sb.rpc("loyalty_promo_report", { p_promo: promo.id });
      if (error) throw error;
      return data as Report;
    },
  });
  const log = useQuery({
    queryKey: ["promo-push-log", promo.id, promo.starts_at, promo.ends_at],
    queryFn: async () => {
      // من يوم قبل العرض: إشعار التشويق يدخل في الحسبة.
      const from = new Date(new Date(promo.starts_at).getTime() - 86_400_000).toISOString();
      const { data, error } = await sb.functions.invoke("mstrmnd-push", { body: { op: "log", from, to: promo.ends_at } });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      return data as { pushes: LogPush[]; complete: boolean };
    },
  });
  const people = useMemo(() => {
    const m = new Map<string, Row[]>();
    for (const r of rep.data?.rows ?? []) m.set(r.cid, [...(m.get(r.cid) ?? []), r]);
    return [...m.values()].map((rows) => {
      const first = rows[rows.length - 1]; // الأقدم: أول شرية في العرض
      const had = !!first.made && !!rep.data && new Date(first.made) < new Date(rep.data.start); // قبل ما يبدا العرض
      const got = pushesBefore(log.data?.pushes ?? [], first, LOYALTY);
      return { rows, first, had, got, came: got.some((p) => !p.cardId) };
    });
  }, [rep.data, log.data]);

  if (rep.isLoading) return <div className="flex justify-center py-6"><Loader2 className="size-5 animate-spin text-primary" /></div>;
  if (!rep.data) return <p className="p-3 text-sm text-destructive">ما قدرناش نجيبو النتيجة: {(rep.error as Error)?.message ?? "—"}</p>;
  const r = rep.data;
  const { broadcasts, automatic } = groupPushes(log.data?.pushes ?? []);
  const sum = (rows: Row[]) => rows.reduce((a, x) => a + Number(x.ld), 0);
  const groups = [
    { key: "came", title: "وصله إشعار العرض وجي شرى", list: people.filter((p) => p.came) },
    { key: "had", title: "عنده البطاقة قبل العرض، وما وصلهش الإشعار قبل ما يشري", list: people.filter((p) => !p.came && p.had) },
    { key: "new", title: "البطاقة طلعتله وقت العرض، مع شريته", list: people.filter((p) => !p.came && !p.had) },
  ];

  return (
    <div className="space-y-3 pt-3">
      <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
        <Box v={log.data ? String(groups[0].list.length) : "…"} k="وصله الإشعار وجي" />
        <Box v={String(people.length)} k="زبون ببطاقة شرى" />
        <Box v={n0(sum(r.rows))} k="شرياتهم د.ل" />
        <Box v={String(r.new_cards)} k="بطاقة جديدة" />
      </div>
      <p className="text-xs text-muted-foreground">
        كل الفروع وقت العرض: {r.sales} فاتورة بـ {n0(r.sales_ld)} د.ل. نفس المدة قبله: {r.prev_sales} فاتورة بـ {n0(r.prev_sales_ld)} د.ل.
        {r.no_phone > 0 && ` فيه ${r.no_phone} فاتورة بلا رقم زبون، فما نعرفوش لو صاحبها عنده بطاقة.`}
      </p>

      <section className="space-y-1.5">
        <h3 className="flex items-center gap-1.5 text-sm font-bold"><BellRing className="size-4 text-primary" />الإشعارات</h3>
        {log.isLoading && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
        {log.error && <p className="text-xs text-destructive">الإشعارات ما وصلتش من MSTRMND: {(log.error as Error).message}</p>}
        {log.data && !log.data.complete && <p className="text-xs text-amber-700">السجل طويل: ممكن فيه إشعارات أقدم ما طلعتش هني.</p>}
        {log.data && !broadcasts.length && <p className="text-xs text-muted-foreground">ما انبعتش إشعار عام وقت العرض.</p>}
        {broadcasts.map((p) => <Broadcast key={p.id} p={p} to={receivers(p, r.holders ?? [], LOYALTY)} />)}
        {automatic.length > 0 && (
          <details className="rounded-lg border p-2 text-sm">
            <summary className="cursor-pointer font-medium">إشعارات تلقائية لزبون واحد ({automatic.reduce((a, x) => a + x.n, 0)})</summary>
            {automatic.map((a) => <p key={a.message} className="mt-1.5 text-xs"><b>{a.n}</b> × {a.message}{a.waiting ? ` (${a.waiting} مجدول)` : ""}</p>)}
          </details>
        )}
        <p className="flex items-start gap-1 text-xs text-muted-foreground">
          <MapPin className="mt-0.5 size-3.5 shrink-0" />رسالة القرب من المحل يطلّعها تليفون الزبون وحده، وما ترجعش لينا، فما نقدروش نعرفو مين خطم من جنب المحل.
        </p>
      </section>

      {groups.map((g) => (g.list.length > 0 || g.key === "came") && (
        <section key={g.key} className="space-y-1.5">
          <h3 className="text-sm font-bold">{g.title} ({log.data || g.key === "new" ? g.list.length : "…"})</h3>
          {log.data && !g.list.length && <p className="text-xs text-muted-foreground">ولا واحد لين توا.</p>}
          {g.list.map((p) => (
            <details key={p.first.cid} className="rounded-lg bg-muted/40 p-2 text-sm">
              <summary className="cursor-pointer">
                <span className="font-semibold">{p.first.name || `0${p.first.phone9}`}</span>
                <span className="tabular-nums"> · {n0(sum(p.rows))} د.ل</span>
                <span className="block text-xs text-muted-foreground">
                  {branchLabel(p.first.branch_code)} · {when(p.first.sold_at)}{log.data ? ` · ${p.got.length} إشعار قبل ما يشري` : ""}
                </span>
              </summary>
              <div className="mt-2 space-y-1.5 text-xs">
                <p>البطاقة طلعت: {p.first.made ? when(p.first.made) : "—"} · ركّبها: {p.first.inst ? when(p.first.inst) : "ما ركّبهاش"}</p>
                {p.rows.map((x) => (
                  <Link key={x.invoice_id} to={`/shops?tab=invoices&q=${x.phone9}`} className="block rounded-md bg-background p-1.5">
                    فاتورة #{x.invoice_no} · {branchLabel(x.branch_code)} · {when(x.sold_at)} · {n0(x.ld)} د.ل · {Number(x.grams).toLocaleString("en-US", { maximumFractionDigits: 1 })} جم · {Number(x.disc) > 0 ? `خصم ${n0(x.disc)}` : "بلا خصم مسجّل"}
                  </Link>
                ))}
                {p.got.map((x) => <p key={x.id} className="text-muted-foreground">🔔 {when(x.scheduledAt)} · {x.message}</p>)}
              </div>
            </details>
          ))}
        </section>
      ))}
    </div>
  );
}

function Broadcast({ p, to }: { p: LogPush; to: [string | null, Holder[]][] }) {
  return (
    <div className="rounded-lg border p-2 text-sm">
      <p>{p.message}</p>
      <p className="mt-1 text-xs text-muted-foreground">
        {when(p.scheduledAt)} · {p.status === "new" ? "مجدول، ما انبعتش" : <>انبعت لـ <b>{p.sentAmount}</b> · وصل <b>{p.deliveredAmount}</b></>}
      </p>
      {to.length > 0 && (
        <details className="mt-1.5">
          <summary className="cursor-pointer text-xs font-semibold text-primary">من وصله ({to.reduce((a, [, l]) => a + l.length, 0)})</summary>
          {to.map(([b, list]) => (
            <div key={b ?? "-"} className="mt-2 text-xs">
              <p className="font-bold">{b ? branchLabel(b) : "ما عندهمش فاتورة برقمهم"} ({list.length})</p>
              <ul className="mt-1 grid grid-cols-1 gap-1 sm:grid-cols-2">
                {list.map((h) => (
                  <li key={h.cid} className="flex justify-between gap-2 rounded-md bg-muted/40 px-2 py-1">
                    <span className="min-w-0 truncate">{h.name || "بلا اسم"}</span>
                    {h.phone9 && <span dir="ltr" className="shrink-0 tabular-nums text-muted-foreground">0{h.phone9}</span>}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </details>
      )}
    </div>
  );
}

function Box({ v, k }: { v: string; k: string }) {
  return <div className="rounded-lg bg-muted/40 px-1 py-1.5"><p className="text-xl font-black tabular-nums">{v}</p><p className="text-[11px] text-muted-foreground">{k}</p></div>;
}

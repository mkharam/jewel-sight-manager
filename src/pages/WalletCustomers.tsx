// بطاقات الـ Wallet (MSTRMND): كل زبون عنده بطاقة وبطاقاته — الولاء، الأختام، الهدايا — وشن بعتله الربط
// من فواتير أمارسوفت. البيانات نسخة يحدّثها mstrmnd-link، فالخانات هذي ما تكلّمش MSTRMND.
import { Fragment, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2, Search, AlertTriangle, ChevronDown } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { sb } from "@/lib/amarsoft";
import { SYNC_REASON_AR } from "@/lib/loyalty";

const LOYALTY = 908119, STAMPS = 908120, GIFT = 908118;

type WCard = {
  template_id: number; card_id: number; status: string | null; expires: number | null; level: string | null;
  discount_pct: number | null; to_next: number | null; visits: number; stamps_total: number; stamps_now: number | null;
  rewards_unused: number; rewards_received: number; balance: number | null; last_money_at: number | null;
};
type WCustomer = { id: string; full_name: string | null; phone9: string | null; created_at: string | null; cards: WCard[]; synced_at: string };
type Status = { mode: string; live_start_at: string | null; last_run_at: string | null; last_result: Record<string, unknown> | null; mirror_at: string | null; auth_error: string | null };
type SyncRow = {
  invoice_id: number; template_id: number; action: string; amount_ld: number; status: string; reason: string | null;
  mstrmnd_customer_id: string | null; updated_at: string;
  amarsoft_invoices: { branch_code: string; invoice_no: string; sold_at: string; details: { customer?: string } | null } | null;
};

const STATUS_AR: Record<string, string> = { installed: "مركّبة", not_installed: "مش مركّبة", deleted: "ممسوحة" };
const MODE_AR: Record<string, string> = { live: "حقيقي", dry: "تجربة", off: "واقف" };
const SYNC_AR: Record<string, string> = {
  sent: "تبعتت", reversed: "تنقصت (حذف)", error: "خطأ", skipped: "تخطّاها", would_send: "تجربة", would_reverse: "تجربة حذف",
};
const REASON_AR = SYNC_REASON_AR;

// بطاقة الولاء وبطاقة الأختام بطاقتين منفصلتين: فلتر «عنده البطاقتين / ولاء بس / أختام بس».
type CardsFilter = "all" | "both" | "loyalty" | "stamps";
const CARDS_FILTERS: [CardsFilter, string][] = [["all", "الكل"], ["both", "البطاقتين"], ["loyalty", "ولاء بس"], ["stamps", "أختام بس"]];
const cardsKind = (c: WCustomer): CardsFilter => {
  const l = c.cards.some((k) => k.template_id === LOYALTY), s = c.cards.some((k) => k.template_id === STAMPS);
  return l && s ? "both" : l ? "loyalty" : s ? "stamps" : "all";
};

const ld = (n: number | null | undefined) => (n == null ? "—" : `${Math.round(n).toLocaleString("en-US")} د.ل`);
const day = (v: string | number | null | undefined) => {
  if (v == null) return "—";
  const d = typeof v === "number" ? new Date(v * 1000) : new Date(v);
  return d.toLocaleDateString("en-GB", { timeZone: "Africa/Tripoli" });
};
const time = (v: string | null) => (v ? new Date(v).toLocaleString("en-GB", { timeZone: "Africa/Tripoli", dateStyle: "short", timeStyle: "short" }) : "—");

// خانة «بطاقات Wallet» في صفحة الولاء (المدير العام بس)، وفوقها حالة الربط (نفسها فوق خانة «الفواتير»).
export function WalletCards() {
  return (<div className="space-y-3"><LinkStatus /><Customers /></div>);
}

export function LinkStatus() {
  const { data: s } = useQuery({
    queryKey: ["mstrmnd-status"],
    queryFn: async () => {
      const { data, error } = await sb.rpc("mstrmnd_link_status");
      if (error) throw error;
      return (data?.[0] ?? null) as Status | null;
    },
  });
  if (!s) return null;
  const stale = s.last_run_at && Date.now() - new Date(s.last_run_at).getTime() > 30 * 60_000;
  return (
    <Card className="p-3 text-sm space-y-1">
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        <span>الربط: <b>{MODE_AR[s.mode] ?? s.mode}</b></span>
        <span>آخر تشغيل: {time(s.last_run_at)}</span>
        <span>آخر تحديث للزبائن: {time(s.mirror_at)}</span>
      </div>
      {(s.auth_error || stale) && (
        <p className="flex items-center gap-1.5 text-destructive">
          <AlertTriangle className="size-4 shrink-0" />
          {s.auth_error
            ? /401|403|api key/i.test(s.auth_error)
              ? "مفتاح MSTRMND تبدّل ولا انمسح: حط الجديد في السر MSTRMND_API_KEY."
              : `آخر دورة للربط طاحت: ${s.auth_error}`
            : "الربط ما اشتغلش من أكثر من نص ساعة."}
        </p>
      )}
    </Card>
  );
}

function Customers() {
  const [q, setQ] = useState("");
  const [branch, setBranch] = useState<string>("all");
  const [which, setWhich] = useState<CardsFilter>("all");
  const [open, setOpen] = useState<string | null>(null);
  const { data, isLoading } = useQuery({
    queryKey: ["mstrmnd-customers"],
    queryFn: async () => {
      const { data, error } = await sb.from("mstrmnd_customers").select("*").order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as WCustomer[];
    },
  });
  // فرع بطاقة كل زبون (محسوب في قاعدة البيانات) وأسامي الفروع.
  const { data: branchOf } = useQuery({
    queryKey: ["mstrmnd-customer-branches"],
    queryFn: async () => {
      const [b, names] = await Promise.all([
        sb.rpc("mstrmnd_customer_branches"),
        sb.from("amarsoft_branch_map").select("code, branches(name)"),
      ]);
      if (b.error) throw b.error;
      const nm = new Map<string, string>(((names.data ?? []) as { code: string; branches: { name: string } | null }[])
        .map((r) => [r.code, String(r.branches?.name ?? r.code).replace(/^\d+\s*-\s*/, "")]));
      type Raw = { customer_id: string; branch_code: string | null; how: string; office: boolean; used: { code: string; invoices: number }[] };
      return new Map<string, { code: string | null; name: string; how: string; used: string }>(
        ((b.data ?? []) as Raw[]).map((r) => [r.customer_id, {
          code: r.branch_code ?? (r.office ? "office" : null), how: r.how,
          name: r.branch_code ? nm.get(r.branch_code) ?? r.branch_code : r.office ? "الإدارة" : "غير معروف",
          // وين يستعمل البطاقة: فواتيره بعد ما طلّعها لكل فرع، الأكثر أول.
          used: (r.used ?? []).map((u) => `${nm.get(u.code) ?? u.code} ${u.invoices}`).join(" · "),
        }]),
      );
    },
  });
  const branchNames = useMemo(() => {
    const s = new Map<string, string>();
    branchOf?.forEach((v) => s.set(v.code ?? "none", v.name));
    return [...s.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [branchOf]);

  const stats = useMemo(() => {
    const all = data ?? [];
    const by = (t: number) => all.map((c) => c.cards.find((k) => k.template_id === t)).filter(Boolean) as WCard[];
    const loyal = by(LOYALTY), stamps = by(STAMPS);
    const levels: Record<string, number> = {};
    loyal.forEach((k) => { const l = (k.level ?? "—").trim(); levels[l] = (levels[l] ?? 0) + 1; });
    return {
      members: all.length, installed: all.filter((c) => c.cards.some((k) => k.status === "installed")).length,
      levels, stampCards: stamps.length, rewardsUnused: stamps.reduce((s, k) => s + (k.rewards_unused || 0), 0),
    };
  }, [data]);

  const whichCount = useMemo(() => {
    const n: Record<CardsFilter, number> = { all: 0, both: 0, loyalty: 0, stamps: 0 };
    (data ?? []).forEach((c) => { const k = cardsKind(c); n.all++; if (k !== "all") n[k]++; });
    return n;
  }, [data]);

  const list = useMemo(() => {
    const term = q.trim(); const d = term.replace(/\D/g, "");
    return (data ?? []).filter((c) => (branch === "all" || (branchOf?.get(c.id)?.code ?? "none") === branch)
      && (which === "all" || cardsKind(c) === which)
      && (!term || (c.full_name ?? "").includes(term) || (d.length >= 3 && (c.phone9 ?? "").includes(d))));
  }, [data, q, branch, branchOf, which]);

  if (isLoading) return <div className="flex justify-center py-12"><Loader2 className="size-6 animate-spin text-primary" /></div>;
  if (!data?.length) return <Card className="p-8 text-center text-muted-foreground">ما فيش بيانات لين توا. تجي بعد ما الربط ينسخ زبائن MSTRMND أول مرة.</Card>;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <Tile n={stats.members} label="زبون في MSTRMND" />
        <Tile n={stats.installed} label="بطاقة مركّبة" />
        <Tile n={stats.stampCards} label="بطاقة أختام" />
        <Tile n={stats.rewardsUnused} label="مكافأة أختام ما استعملتش" warn={stats.rewardsUnused > 20} />
      </div>
      <p className="text-xs text-muted-foreground">
        مستويات الولاء: {Object.entries(stats.levels).map(([l, n]) => `${l} ${n}`).join(" · ") || "—"}
      </p>
      <div className="grid grid-cols-4 gap-1.5">
        {CARDS_FILTERS.map(([k, label]) => (
          <button key={k} onClick={() => setWhich(k)}
            className={`rounded-lg border p-1.5 text-center ${which === k ? "ring-2 ring-primary" : ""}`}>
            <p className="font-black tabular-nums">{whichCount[k]}</p>
            <p className="text-[11px] text-muted-foreground">{label}</p>
          </button>
        ))}
      </div>
      <div className="relative">
        <Search className="absolute right-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث بالاسم أو الهاتف" className="pr-9" />
      </div>
      {branchNames.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          {[["all", "كل الفروع"] as [string, string], ...branchNames].map(([code, label]) => (
            <button key={code} onClick={() => setBranch(code)}
              className={`text-xs rounded-full border px-2.5 py-1 ${branch === code ? "bg-primary text-primary-foreground border-primary" : ""}`}>
              {label}
            </button>
          ))}
        </div>
      )}
      {list.map((c) => {
        const br = branchOf?.get(c.id);
        const loyal = c.cards.find((k) => k.template_id === LOYALTY);
        const stamps = c.cards.find((k) => k.template_id === STAMPS);
        const gift = c.cards.find((k) => k.template_id === GIFT);
        return (
          <Card key={c.id} className="p-3 space-y-2">
            <button className="w-full text-right flex items-center gap-2" onClick={() => setOpen(open === c.id ? null : c.id)}>
              <div className="flex-1 min-w-0">
                <p className="font-bold truncate">{c.full_name || "بلا اسم"}</p>
                <p className="text-xs text-muted-foreground">
                  <span dir="ltr">{c.phone9 ? `0${c.phone9}` : ""}</span>{br ? ` · ${br.name}` : ""}
                </p>
              </div>
              {loyal && <span className="text-xs rounded-full bg-amber-100 text-amber-900 px-2 py-0.5">{(loyal.level ?? "").trim()} {loyal.discount_pct ?? 0}%</span>}
              {stamps && <span className="text-xs rounded-full bg-emerald-100 text-emerald-900 px-2 py-0.5">{stamps.stamps_now ?? 0}/5{stamps.rewards_unused ? ` · ${stamps.rewards_unused} مكافأة` : ""}</span>}
              <ChevronDown className={`size-4 transition ${open === c.id ? "rotate-180" : ""}`} />
            </button>
            {open === c.id && (
              <div className="space-y-2 text-sm">
                <p className="text-xs text-muted-foreground">
                  فرع البطاقة: {br?.name ?? "—"}{br && br.how !== "غير معروف" ? ` (${br.how})` : ""} · طلّعها {day(c.created_at)}
                </p>
                <p className="text-xs text-muted-foreground">
                  وين يستعملها (فواتير بعد البطاقة): {br?.used || "لسه ما شراش برقمه من بعدها"}
                </p>
                {loyal && (
                  <Detail title="بطاقة الولاء" status={loyal.status} rows={[
                    ["المستوى", `${(loyal.level ?? "—").trim()} — خصم ${loyal.discount_pct ?? 0}%`],
                    ["باقي للمستوى الجاي", ld(loyal.to_next)], ["الزيارات", String(loyal.visits)],
                    ["آخر شرية", day(loyal.last_money_at)], ["تنتهي", day(loyal.expires)],
                  ]} />
                )}
                {stamps && (
                  <Detail title="بطاقة الأختام" status={stamps.status} rows={[
                    ["الأختام توا", `${stamps.stamps_now ?? 0} من 5`], ["مكافآت ما استعملهاش", String(stamps.rewards_unused)],
                    ["مكافآت استعملها", String(stamps.rewards_received)], ["كل الأختام", String(stamps.stamps_total)],
                  ]} warn={stamps.stamps_total > 100 ? "عدد الأختام غير طبيعي — غالباً الموظف كتب المبلغ في خانة الأختام." : undefined} />
                )}
                {gift && <Detail title="بطاقة الهدايا" status={gift.status} rows={[["الرصيد", ld(gift.balance)]]} />}
                <CustomerActivity c={c} />
              </div>
            )}
          </Card>
        );
      })}
    </div>
  );
}

function Tile({ n, label, warn }: { n: number; label: string; warn?: boolean }) {
  return (
    <div className={`rounded-xl border p-3 text-center ${warn ? "border-destructive" : ""}`}>
      <p className="text-2xl font-black tabular-nums">{n.toLocaleString("en-US")}</p>
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  );
}

function Detail({ title, status, rows, warn }: { title: string; status: string | null; rows: [string, string][]; warn?: string }) {
  return (
    <div className="rounded-lg bg-muted/40 p-2.5">
      <div className="flex items-center justify-between mb-1">
        <p className="font-bold">{title}</p>
        <span className="text-xs text-muted-foreground">{STATUS_AR[status ?? ""] ?? status}</span>
      </div>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-0.5">
        {rows.map(([k, v]) => (<Fragment key={k}><dt className="text-muted-foreground">{k}</dt><dd>{v}</dd></Fragment>))}
      </dl>
      {warn && <p className="text-xs text-destructive mt-1">{warn}</p>}
    </div>
  );
}

const SYNC_SELECT = "invoice_id, template_id, action, amount_ld, status, reason, mstrmnd_customer_id, updated_at, amarsoft_invoices(branch_code, invoice_no, sold_at, details)";

type Inv = { id: number; branch_code: string; invoice_no: string; sold_at: string | null; first_seen_at: string | null; net_dirhams: number | null; details: { customer?: string; phone?: string } | null };
const INV_SELECT = "id, branch_code, invoice_no, sold_at, first_seen_at, net_dirhams, details";
const NEAR_HOURS = 3;

// فواتير الزبون: اللي بعتها الربط، وبعدها أي فاتورة برقمه في أمارسوفت. لو ما لقيناش شي،
// نطلّعو الفواتير اللي تسجّلت قريب من وقت ما طلّع البطاقة (تخمين: غالباً وحدة منهم فاتورته).
function CustomerActivity({ c }: { c: WCustomer }) {
  const { data } = useQuery({
    queryKey: ["mstrmnd-sync-customer", c.id],
    queryFn: async () => {
      const { data, error } = await sb.from("mstrmnd_sync").select(SYNC_SELECT).eq("mode", "live").eq("mstrmnd_customer_id", c.id)
        .order("updated_at", { ascending: false }).limit(20);
      if (error) throw error;
      return (data ?? []) as SyncRow[];
    },
  });
  const { data: inv } = useQuery({
    queryKey: ["mstrmnd-customer-invoices", c.id],
    queryFn: async () => {
      const base = () => sb.from("amarsoft_invoices").select(INV_SELECT).eq("kind", "sale").eq("is_deleted", false);
      const p8 = (c.phone9 ?? "").slice(-8);
      const byPhone = p8.length === 8
        ? ((await base().ilike("details->>phone", `%${p8}%`).order("sold_at", { ascending: false }).limit(20)).data ?? []) as Inv[]
        : [];
      let near: Inv[] = [];
      if (!byPhone.length && c.created_at) {
        const t = new Date(c.created_at).getTime(), span = NEAR_HOURS * 3600_000;
        const a = new Date(t - span).toISOString(), b = new Date(t + span).toISOString();
        const { data } = await base()
          .or(`and(first_seen_at.gte.${a},first_seen_at.lte.${b}),and(sold_at.gte.${a},sold_at.lte.${b})`).limit(60);
        const gap = (i: Inv) => Math.min(...[i.first_seen_at, i.sold_at].filter(Boolean).map((v) => Math.abs(new Date(v!).getTime() - t)));
        near = ((data ?? []) as Inv[]).sort((x, y) => gap(x) - gap(y)).slice(0, 15);
      }
      const { data: names } = await sb.from("amarsoft_branch_map").select("code, branches(name)");
      const nm = new Map<string, string>(((names ?? []) as { code: string; branches: { name: string } | null }[])
        .map((r) => [r.code, String(r.branches?.name ?? r.code).replace(/^\d+\s*-\s*/, "")]));
      return { byPhone, near, nm };
    },
  });
  const sent = new Set((data ?? []).map((r) => r.invoice_id));
  const byPhone = (inv?.byPhone ?? []).filter((i) => !sent.has(i.id));
  return (
    <div className="space-y-2">
      {data?.length ? <SyncList rows={data} /> : <p className="text-xs text-muted-foreground">الربط ما بعتش لهذا الزبون حتى فاتورة لين توا.</p>}
      {!!byPhone.length && <InvList title="فواتير برقمه في أمارسوفت" rows={byPhone} nm={inv!.nm} />}
      {!data?.length && !!inv?.near.length && (
        <InvList title={`فواتير محتملة — تسجّلت قريب من وقت ما طلّع البطاقة (${time(c.created_at)})`} rows={inv.near} nm={inv.nm}
          note="تخمين مش أكيد: ما فيش فاتورة برقمه، فهذي الفواتير اللي دخلت في نفس الوقت تقريباً." />
      )}
    </div>
  );
}

function InvList({ title, rows, nm, note }: { title: string; rows: Inv[]; nm: Map<string, string>; note?: string }) {
  return (
    <div className="rounded-lg bg-muted/40 p-2.5">
      <p className="font-bold">{title}</p>
      {note && <p className="text-xs text-muted-foreground">{note}</p>}
      <div className="divide-y text-sm">
        {rows.map((i) => (
          <div key={i.id} className="py-1.5 flex items-center gap-2">
            <div className="flex-1 min-w-0">
              <p className="truncate">{nm.get(i.branch_code) ?? i.branch_code} · فاتورة {i.branch_code}-{i.invoice_no}{i.details?.customer ? ` · ${i.details.customer}` : ""}</p>
              <p className="text-xs text-muted-foreground">{time(i.sold_at)}{i.first_seen_at ? ` · دخلت ${time(i.first_seen_at)}` : ""}</p>
            </div>
            <span className="tabular-nums">{ld((i.net_dirhams ?? 0) / 1000)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function SyncList({ rows, showCustomer }: { rows: SyncRow[]; showCustomer?: boolean }) {
  return (
    <div className="divide-y text-sm">
      {rows.map((r) => {
        const inv = r.amarsoft_invoices;
        const what = r.template_id === STAMPS ? "ختم" : `${r.action === "subtract" ? "−" : "+"}${ld(r.amount_ld)}`;
        return (
          <div key={`${r.invoice_id}-${r.template_id}`} className="py-1.5 flex items-center gap-2">
            <div className="flex-1 min-w-0">
              <p className="truncate">
                {r.template_id === STAMPS ? "أختام" : "ولاء"} · فاتورة {inv?.branch_code}-{inv?.invoice_no}
                {showCustomer && inv?.details?.customer ? ` · ${inv.details.customer}` : ""}
              </p>
              <p className="text-xs text-muted-foreground">{time(inv?.sold_at ?? r.updated_at)}{r.reason ? ` · ${REASON_AR[r.reason] ?? r.reason}` : ""}</p>
            </div>
            <span className="tabular-nums">{what}</span>
            <span className={`text-xs rounded-full px-2 py-0.5 ${r.status === "sent" ? "bg-emerald-100 text-emerald-900" : r.status === "error" ? "bg-red-100 text-red-900" : "bg-muted"}`}>
              {SYNC_AR[r.status] ?? r.status}
            </span>
          </div>
        );
      })}
    </div>
  );
}

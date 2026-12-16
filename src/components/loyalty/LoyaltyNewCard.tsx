// «بطاقة جديدة»: الزبون الجديد يختار أي بطاقة يبيها (ولاء، أختام، هدايا) ويمسح الـ QR من شاشة الموظف.
// كل QR فيه الفرع (utm_source=b05)، فالبطاقة تتسجّل على الفرع اللي ركّبها فيه بلا ما حد يكتب حاجة.
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { QRCodeSVG } from "qrcode.react";
import { Copy, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { BRANCH_NAMES, sb } from "@/lib/amarsoft";
import { WALLET_CARDS, cardInstallUrl, cardPhone } from "@/lib/loyalty";
import { issueLoyaltyCard } from "@/lib/loyaltyIssue";

type Branch = { code: string; name: string; mine: boolean };
type Issued = { serial: string | null; existed: boolean; via_manager: boolean; office?: boolean; url: string | null; phone9: string };
type Recent = {
  customer_id: string | null; full_name: string | null; phone9: string; at: string; branch_code: string | null; via_app: boolean; seller?: string | null; invoice_no?: string | null;
  cards: { template_id: number; status: string | null; level: string | null }[];
  office: boolean; used_code: string | null;
};
// «من الإدارة»: بطاقة بلا فرع (الإدارة طلّعتها من برّا الفروع)، فما تنحسبش لحتى فرع في البطاقات اللي طلّعها.
const OFFICE = "office";

const LOYALTY_TPL = WALLET_CARDS.find((c) => c.key === "loyalty")!.template;
const SHORT: Record<number, string> = Object.fromEntries(WALLET_CARDS.map((c) => [c.template, c.label.replace(/^بطاقة\s+/, "")]));
const FAST_MS = 10 * 60_000;

// البطاقات الجديدة وقتها: كل شوية نسألو MSTRMND (mstrmnd-link?action=live يحدّث النسخة باللي تبدّل بس) ونقراو آخر البطاقات.
// كل 6 ثواني عشر دقايق بعد ما تطلع بطاقة ولا تبان بطاقة جديدة، وغير هكي كل 45 ثانية. الشاشة مطفية ولا الخانة مسكّرة: ما يسألش.
function useLiveCards() {
  const fastUntil = useRef(Date.now() + FAST_MS);
  const seen = useRef<Map<string, string> | null>(null);
  const q = useQuery({
    queryKey: ["loyalty-recent-cards"],
    queryFn: async () => {
      await sb.functions.invoke("mstrmnd-link?action=live").catch(() => undefined);
      const { data, error } = await sb.rpc("loyalty_recent_cards", { p_hours: 6 });
      if (error) throw error;
      return (data ?? []) as Recent[];
    },
    refetchInterval: () => (Date.now() < fastUntil.current ? 6_000 : 45_000),
  });

  // تنبيه لما تبان بطاقة جديدة، ولما الزبون يضيفها لتليفونه.
  useEffect(() => {
    if (!q.data) return;
    const now = new Map<string, string>();
    for (const r of q.data) for (const c of r.cards) now.set(`${r.phone9}:${c.template_id}`, c.status ?? "");
    const prev = seen.current;
    seen.current = now;
    if (!prev) return;
    let fresh = false;
    for (const r of q.data) {
      for (const c of r.cards) {
        const was = prev.get(`${r.phone9}:${c.template_id}`);
        const who = r.full_name ?? `0${r.phone9}`, card = `بطاقة ${SHORT[c.template_id] ?? ""}`.trim();
        if (was === undefined) fresh = true;
        if (c.status === "installed" && was !== "installed") toast.success(`${who} ضاف ${card} لتليفونه ✅`);
        else if (was === undefined) toast(`بطاقة جديدة: ${who} (${card}) — لسه ما ضافهاش لتليفونه`);
      }
    }
    if (fresh) fastUntil.current = Date.now() + FAST_MS;
  }, [q.data]);

  const { refetch } = q;
  return {
    recent: q.data ?? [],
    loaded: q.isFetched,
    fast: () => { fastUntil.current = Date.now() + FAST_MS; void refetch(); },
  };
}

function statusOf(status: string | null | undefined) {
  if (status === "installed") return { text: "✅ في تليفونه", cls: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" };
  if (status === "deleted") return { text: "🗑 انمسحت", cls: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300" };
  return { text: "⏳ لسه ما ضافهاش", cls: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300" };
}

// حالة بطاقة الولاء اللي طلعت توا: تتحدّث وحدها لين الزبون يضيفها لتليفونه.
function IssuedStatus({ status }: { status: string | null | undefined }) {
  if (status === "installed") {
    return <p className="w-full rounded-lg bg-emerald-100 px-3 py-2 text-sm font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">✅ انضافت في تليفون الزبون</p>;
  }
  if (status === "deleted") {
    return <p className="w-full rounded-lg bg-red-100 px-3 py-2 text-sm font-bold text-red-800 dark:bg-red-950 dark:text-red-300">🗑 البطاقة انمسحت من تليفونه — خليه يمسح الـ QR من جديد</p>;
  }
  return (
    <p className="flex w-full items-center justify-center gap-2 rounded-lg bg-amber-100 px-3 py-2 text-sm font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
      <Loader2 className="size-4 animate-spin" />مستني الزبون يضيفها لـ Wallet… (تتحدّث وحدها)
    </p>
  );
}

// آخر البطاقات (آخر 6 ساعات): مين طلّع بطاقة، من البرنامج ولا بالـ QR، وهل ضافها لتليفونه.
function RecentCards({ recent, loaded, branches }: { recent: Recent[]; loaded: boolean; branches: Branch[] }) {
  const [all, setAll] = useState(false);
  if (!loaded) return null;
  const shown = all ? recent : recent.slice(0, 5);
  const branchName = (code: string | null) => branches.find((b) => b.code === code)?.name ?? "";
  return (
    <Card className="p-4 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="font-bold text-sm">آخر البطاقات <span className="text-xs font-normal text-muted-foreground">(آخر 6 ساعات)</span></p>
        <span className="flex items-center gap-1 text-[11px] text-emerald-700 dark:text-emerald-400"><span className="size-2 rounded-full bg-emerald-500 animate-pulse" />مباشر</span>
      </div>
      {!recent.length ? (
        <p className="text-xs text-muted-foreground">ما طلعتش بطاقات جديدة. أول ما زبون يطلّع بطاقة تبان هنا وقتها، ومتى يضيفها لتليفونه.</p>
      ) : (
        <ul className="divide-y text-sm">
          {shown.map((r) => (
            <li key={r.customer_id ?? r.phone9} className="py-2 space-y-1">
              <div className="flex items-start justify-between gap-2">
                <span className="min-w-0 truncate font-semibold">{r.full_name ?? "—"} <span dir="ltr" className="text-xs font-normal text-muted-foreground">0{r.phone9}</span></span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {new Date(r.at).toLocaleTimeString("ar-LY", { hour: "2-digit", minute: "2-digit" })}
                  {branches.length > 1 ? (r.office ? " · الإدارة" : r.branch_code ? ` · ${branchName(r.branch_code)}` : "") : ""}
                  {/* الفرع والبائع من فاتورة الزبون (البطاقة تنربط بفاتورتها وحدها). */}
                  {r.invoice_no ? ` · فاتورة ${r.invoice_no}${r.seller ? ` · ${r.seller}` : ""}` : ""}
                </span>
              </div>
              <div className="flex flex-wrap gap-1">
                {r.via_app && <span className="rounded-full bg-muted px-2 py-0.5 text-[11px]">من البرنامج</span>}
                {r.used_code && <span className="rounded-full bg-muted px-2 py-0.5 text-[11px]">يستعملها أكثر في {branchName(r.used_code) || r.used_code}</span>}
                {!r.cards.length ? (
                  <span className={`rounded-full px-2 py-0.5 text-[11px] ${statusOf(null).cls}`}>⏳ لسه ما وصلتش من MSTRMND</span>
                ) : r.cards.map((c) => {
                  const st = statusOf(c.status);
                  return (
                    <span key={c.template_id} className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${st.cls}`}>
                      {SHORT[c.template_id] ?? "بطاقة"}{c.level ? ` (${c.level.trim()})` : ""}: {st.text}
                    </span>
                  );
                })}
              </div>
            </li>
          ))}
        </ul>
      )}
      {recent.length > 5 && (
        <Button variant="ghost" size="sm" className="w-full" onClick={() => setAll(!all)}>{all ? "أقل" : `شوف الكل (${recent.length})`}</Button>
      )}
    </Card>
  );
}

// الموظف يكتب اسم الزبون ورقمه، والبطاقة تطلع في MSTRMND بحساب مدير الفرع (تتسجّل بفرعه)، ويطلع QR خاص بيها.
// من «بيع من التلفون» (زبون بلا بطاقة) يجي بـ ?name=&phone= معبّيين.
function IssueCard({ branch, recent, onIssued }: { branch: string; recent: Recent[]; onIssued: () => void }) {
  const [params] = useSearchParams();
  const [name, setName] = useState(() => params.get("name") ?? "");
  const [phone, setPhone] = useState(() => params.get("phone") ?? "");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Issued | null>(null);

  const checked = phone.replace(/\D/g, "").length >= 9 ? cardPhone(phone) : null;
  const submit = async () => {
    if (!checked || "error" in checked) return;
    setBusy(true);
    const r = await issueLoyaltyCard(branch, name, phone);
    setBusy(false);
    if ("error" in r) { toast.error(r.error); return; }
    const data = r;
    setDone({ ...data, phone9: checked.phone9 });
    onIssued();
    if (!data.via_manager && !data.office) toast.warning("طلعت بالحساب الرئيسي (حساب مدير الفرع مش مربوط)، فما تنحسبش على الفرع في MSTRMND");
  };

  if (done) {
    const status = recent.find((r) => r.phone9 === done.phone9)?.cards.find((c) => c.template_id === LOYALTY_TPL)?.status;
    return (
      <Card className="p-5 flex flex-col items-center gap-3 text-center">
        <p className="font-bold">{done.existed ? "الزبون عنده بطاقة من قبل" : "طلعت البطاقة"} {done.serial && <span dir="ltr" className="text-xs text-muted-foreground">{done.serial}</span>}</p>
        {done.url ? (
          <>
            <div className="bg-white p-3 rounded-xl"><QRCodeSVG value={done.url} size={220} /></div>
            <p className="text-sm">خلي الزبون يمسح الـ QR ويضيف البطاقة لـ Wallet. ما يحتاجش يكتب حاجة.</p>
            <IssuedStatus status={status} />
          </>
        ) : (
          <p className="text-sm text-muted-foreground">البطاقة طلعت، لكن رابطها مازال ما بانش. جرّب بعد شوية من «بطاقات Wallet».</p>
        )}
        <Button variant="outline" size="sm" onClick={() => { setDone(null); setName(""); setPhone(""); }}>زبون ثاني</Button>
      </Card>
    );
  }
  return (
    <Card className="p-4 space-y-2">
      <p className="font-bold">طلّع بطاقة ولاء للزبون</p>
      <input className="w-full rounded-md border px-3 py-2 text-sm bg-background" placeholder="اسم الزبون" value={name} onChange={(e) => setName(e.target.value)} />
      <input className="w-full rounded-md border px-3 py-2 text-sm bg-background" placeholder="رقم الموبايل 09xxxxxxxx (أجنبي: +90…)" dir="ltr" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
      {checked && "error" in checked && <p className="text-xs text-destructive">{checked.error}</p>}
      {checked && "e164" in checked && !checked.e164.startsWith("+218") && <p className="text-xs text-muted-foreground" dir="ltr" style={{ textAlign: "right" }}>{checked.e164}</p>}
      <Button className="w-full" disabled={busy || !name.trim() || !checked || "error" in checked} onClick={submit}>
        {busy ? "لحظة…" : "طلّع البطاقة"}
      </Button>
    </Card>
  );
}

type NoInvoice = { customer_id: string; full_name: string | null; phone9: string; created_at: string; branch_code: string | null; issued_here: boolean;
  /** منين طلعت: من البرنامج، QR الفرع، أول مسح، الإدارة… */ how: string | null; /** مين طلّعها من البرنامج. */ issuer: string | null };

// بطاقات جديدة (آخر 7 أيام) وصاحبها ما عندهش فاتورة في أمارسوفت برقمه.
function NoInvoiceCards() {
  const { data } = useQuery({
    queryKey: ["loyalty-cards-no-invoice"],
    queryFn: async () => {
      const { data, error } = await sb.rpc("loyalty_cards_no_invoice", { p_days: 7 });
      if (error) throw error;
      return (data ?? []) as NoInvoice[];
    },
  });
  if (!data?.length) return null;
  return (
    <Card className="p-4 space-y-2 border-amber-500/50">
      <p className="font-bold text-sm">بطاقات جديدة بلا فاتورة ({data.length})</p>
      <p className="text-xs text-muted-foreground">زبون طلّع بطاقة وما فيش فاتورة أمارسوفت برقمه. لو شرا، حط رقمه في الفاتورة باش تنحسبله.</p>
      <ul className="text-sm divide-y">
        {data.map((r) => (
          <li key={r.customer_id} className="py-1.5 space-y-0.5">
            <div className="flex justify-between gap-2">
              <span>{r.full_name ?? "—"} <span dir="ltr" className="text-xs text-muted-foreground">0{r.phone9}</span></span>
              <span className="text-xs text-muted-foreground">{new Date(r.created_at).toLocaleString("ar-LY", { timeZone: "Africa/Tripoli", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
            </div>
            {/* منين طلعت البطاقة: الفرع، الطريقة، ومين طلّعها. */}
            <p className="text-xs text-muted-foreground">
              📍 {r.branch_code ? BRANCH_NAMES[r.branch_code] ?? r.branch_code : "بلا فرع"} · {r.how ?? "غير معروف"}{r.issuer ? ` · طلّعها ${r.issuer}` : ""}
            </p>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export default function LoyaltyNewCard() {
  const { data: branches } = useQuery({
    queryKey: ["loyalty-counter-branches"],
    queryFn: async () => {
      const { data, error } = await sb.rpc("loyalty_counter_branches");
      if (error) throw error;
      return (data ?? []) as Branch[];
    },
  });
  const [picked, setPicked] = useState<string | null>(null);
  const live = useLiveCards();
  const office = picked === OFFICE;
  const branch = office ? null : picked ?? branches?.find((b) => b.mine)?.code ?? (branches?.length === 1 ? branches[0].code : null);
  const ready = office || !!branch;
  const [card, setCard] = useState<(typeof WALLET_CARDS)[number]["key"]>("loyalty");
  const c = WALLET_CARDS.find((x) => x.key === card)!;
  const url = cardInstallUrl(c.hash, branch);

  // MSTRMND ما يحفظش الفرع من الرابط، فنسجّلو عندنا أي فرع الـ QR ظاهر فيه توا (وكل دقيقتين ما دام مفتوح).
  useEffect(() => {
    if (!branch) return;
    const ping = () => { if (document.visibilityState === "visible") sb.rpc("loyalty_qr_shown", { p_branch: branch }).then(() => undefined, () => undefined); };
    ping();
    const t = setInterval(ping, 120_000);
    return () => clearInterval(t);
  }, [branch]);

  const copy = async () => {
    try { await navigator.clipboard.writeText(url); toast.success("تم نسخ الرابط"); } catch { toast.error("ما قدرتش ننسخ الرابط"); }
  };

  return (
    <div className="space-y-3">
      {(branches?.length ?? 0) > 1 && (
        <div className="space-y-1.5">
          <p className="text-xs text-muted-foreground">الفرع اللي الزبون فيه توا (البطاقة تنحسب عليه في البطاقات اللي طلّعها):</p>
          <div className="flex flex-wrap gap-1.5">
            {branches!.map((b) => (
              <button key={b.code} onClick={() => setPicked(b.code)}
                className={`text-xs rounded-full border px-2.5 py-1 ${branch === b.code ? "bg-primary text-primary-foreground border-primary" : ""}`}>
                {b.name}
              </button>
            ))}
            <button onClick={() => setPicked(OFFICE)}
              className={`text-xs rounded-full border border-dashed px-2.5 py-1 ${office ? "bg-primary text-primary-foreground border-primary" : ""}`}>
              من الإدارة (مش فرع)
            </button>
          </div>
          {office && (
            <p className="text-xs text-muted-foreground">
              البطاقة تخدم في كل الفروع عادي، لكن ما تنحسبش لحتى فرع في البطاقات اللي طلّعها. وين يستعملها الزبون يبان بعدين في «بطاقات Wallet» و«الفروع».
            </p>
          )}
        </div>
      )}

      <div className="grid grid-cols-3 gap-2">
        {WALLET_CARDS.map((x) => (
          <Button key={x.key} variant={card === x.key ? "default" : "outline"} onClick={() => setCard(x.key)} className="h-auto py-2 whitespace-normal">
            {x.label}
          </Button>
        ))}
      </div>

      {card === "loyalty" && ready && <IssueCard key={branch ?? OFFICE} branch={branch ?? ""} recent={live.recent} onIssued={live.fast} />}
      <RecentCards recent={live.recent} loaded={live.loaded} branches={branches ?? []} />
      <NoInvoiceCards />

      <Card className="p-5 flex flex-col items-center gap-3 text-center">
        <p className="text-lg font-bold">{c.label}</p>
        <p className="text-sm text-muted-foreground">{c.desc}</p>
        {ready ? (
          <>
            <div className="bg-white p-3 rounded-xl"><QRCodeSVG value={url} size={220} /></div>
            <p className="text-sm">خلي الزبون يمسح الـ QR بكاميرا موبايله، ويسجّل باسمه ورقم موبايله، ويضيفها لـ Wallet.</p>
            <p className="text-xs text-muted-foreground">
              {office ? "البطاقة ما تتسجّلش على حتى فرع (من الإدارة)." : `البطاقة تتسجّل على فرع ${branches?.find((b) => b.code === branch)?.name ?? ""}.`} واكتب نفس رقمه في فاتورة أمارسوفت باش شرياته تنحسبله.
            </p>
            <Button variant="outline" size="sm" onClick={copy}><Copy className="size-4 me-1" /> انسخ الرابط (للواتساب)</Button>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">اختار الفرع فوق باش يطلع الـ QR.</p>
        )}
      </Card>
    </div>
  );
}

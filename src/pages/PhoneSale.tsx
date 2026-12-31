// «بيع من التلفون»: للفروع الزحمة (زي الجرابة) — البياع ما يستناش المكتب:
//  1. يكتب باركود القطعة زي أمارسوفت (بداية الرقم وتطلعله الاقتراحات من مخزون فرعه)، ولا يمسحه بالقارئ.
//  2. يصوّر القطعة (الصورة على جنب، والباركود على جنب).
//  3. يكتب رقم الزبون (تطلع بطاقة الولاء وخصمها)، قيمة الفاتورة، وطريقة الدفع (والمقدّم لو آجل)، ويسجّل.
//  4. تطلعله «فاتورة أمارسوفت»: كل خانة وشن يكتب فيها (الزبون، الباركود، الخصم، الصافي، الدفع)، ويدخّلها في
//     أمارسوفت من التلفون بسطح المكتب البعيد، وتنطبع في المحل زي العادة.
// قاعدة البيانات تربط التسجيل بالفاتورة وحدها أول ما توصل مع المزامنة (عادة في دقايق)، وتطلّع أي فرق
// (قطعة مش في الفاتورة، قطعة بلا صورة، رقم الزبون، السعر، خصم الولاء، الآجل) — حتى لو الفاتورة دخلت بعد أيام.
// الصور تقعد — هي الإثبات.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Award, Camera, Check, Copy, Download, Loader2, Plus, Printer, ScanLine, Search, Smartphone, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import TagScanDialog from "@/components/TagScanDialog";
import SystemDownPanel from "@/components/SystemDownPanel";
import TyperDevices from "@/components/TyperDevices";
import { useAuth, isLead } from "@/hooks/useAuth";
import { sb, addDays, branchLabel, formatLD, formatTripoli, periodDays, periodLabel, tripoliToday, type MonthPeriod } from "@/lib/amarsoft";
import MonthPicker from "@/components/MonthPicker";
import { usePeriodParam } from "@/hooks/usePeriodParam";
import { compressImage } from "@/lib/image-compress";
import { tagKey } from "@/lib/tagReader";
import { rpcAll } from "@/lib/rpcAll";
import {
  ACCOUNTS, AMARSOFT_PAYMENT, GEN_CODE, LATE_MINUTES, PAYMENTS, READ_LABEL, codeFloorDirhams, codeKarat, floorDirhams, isBarcode, invoiceMoney, issueText, itemWarning, paymentLabel, phoneOk,
  hasLetters, itemCode, piecesMoney, splitProblem, statusView, suggestTags,
  type AmarsoftAccount, type PayRow, type PhoneItem, type PhonePayment, type PhoneSaleRow, type StockTag, type TagRead,
} from "@/lib/phoneSale";
import { discountNow, type TierKey, type TierSettings } from "@/lib/loyaltyDiscount";
import { promoPctAt, usePromos } from "@/lib/loyaltyPromo";
import PromoBanner from "@/components/loyalty/PromoBanner";
import { TIERS } from "@/lib/loyalty";
import { issueLoyaltyCard } from "@/lib/loyaltyIssue";
import { QRCodeSVG } from "qrcode.react";

type Branch = { code: string; branch_id: string | null; name: string };
type Info = {
  found: boolean; in_stock: boolean; stock_branch: string | null; type_name: string | null; karat: string | null; grams: number | null;
  purity?: number | null; making_sale_rate?: number | null;
};
type Piece = { key: string; tag: string | null; code?: string; weight?: string; read: TagRead; info: Info | null; file: File | null; preview: string | null; price: string };
type Salesman = { code: string; name: string; shared: boolean; mine: boolean };

/** سعر الذهب اليومي زي ما قراه كمبيوتر المحل من أمارسوفت (اليوم بس). */
function useDayRate(code: string) {
  return useQuery({
    queryKey: ["phone-sale-rate", code],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await sb.rpc("phone_sale_rate", { p_branch: code });
      if (error) throw error;
      return (((data ?? []) as { gold_rate: number }[])[0]?.gold_rate ?? null) as number | null;
    },
  });
}

/** بياعين الفرع في أمارسوفت (الناقل)، و«mine» اللي يطابق حساب البياع. */
function useSalesmen(code: string) {
  return useQuery({
    queryKey: ["phone-sale-salesmen", code],
    staleTime: 30 * 60_000,
    queryFn: async () => {
      const { data, error } = await sb.rpc("phone_sale_salesmen", { p_branch: code });
      if (error) throw error;
      return (data ?? []) as Salesman[];
    },
  });
}

function useBranches() {
  return useQuery({
    queryKey: ["phone-sale-branches"],
    queryFn: async () => {
      const { data } = await sb.from("amarsoft_branch_map").select("code, branch_id, separate, branches(name)").order("code");
      return ((data ?? []) as { code: string; branch_id: string | null; separate: boolean; branches: { name: string } | null }[])
        .filter((b) => !b.separate).map((b) => ({ code: b.code, branch_id: b.branch_id, name: b.branches?.name ?? b.code })) as Branch[];
    },
  });
}

/** مخزون الفرع في أمارسوفت (حوالي 2000 قطعة) — الاقتراحات تتفلتر في التلفون مع كل رقم. يتجدد وحده كل دقيقتين
 *  والصفحة مفتوحة (وكل ما ترجعلها): فاتورة تلغت في أمارسوفت ترجّع قطعتها للاقتراحات بعد المزامنة. */
function useBranchStock(code: string) {
  return useQuery({
    queryKey: ["phone-sale-stock", code],
    staleTime: 60_000,
    refetchInterval: 2 * 60_000,
    queryFn: () => rpcAll<StockTag>("phone_sale_stock", { p_branch: code }, "tag"),
  });
}

export default function PhoneSale() {
  const { roles, profile } = useAuth();
  const lead = isLead(roles);
  const manager = roles.includes("manager");
  const branches = useBranches();
  const myCode = branches.data?.find((b) => b.branch_id && b.branch_id === profile?.branch_id)?.code ?? null;
  const [picked, setPicked] = useState<string | null>(null);
  const code = picked ?? myCode;
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div>
        <h1 className="flex items-center gap-2 text-xl font-bold"><Smartphone className="size-5" /> بيع من التلفون</h1>
        <p className="text-sm text-muted-foreground">
          اكتب باركود القطعة ولا امسحه، صوّرها، اكتب رقم الزبون وقيمة الفاتورة، وسجّل — يطلعلك كل اللي تكتبه في فاتورة أمارسوفت (والخصم لو عنده بطاقة ولاء).
          دخّلها من التلفون (سطح المكتب البعيد) واطبعها — السيستم يربطها بالتسجيل وحده ويطلّع أي فرق.
        </p>
      </div>
      <SystemDownPanel />
      {roles.includes("admin") && <TyperDevices />}
      {lead && branches.data && (
        <div className="flex flex-wrap gap-1.5">
          {branches.data.map((b) => (
            <Button key={b.code} size="sm" className="h-8" variant={code === b.code ? "default" : "outline"} onClick={() => setPicked(b.code)}>{branchLabel(b.code)}</Button>
          ))}
        </div>
      )}
      {branches.isLoading ? null : code ? (
        <NewSale key={code} code={code} />
      ) : (
        <Card className="p-4 text-sm text-muted-foreground">{lead ? "اختار الفرع اللي صارت فيه البيعة." : "حسابك مش مربوط بفرع — كلّم المدير يربطه."}</Card>
      )}
      <SalesList branch={lead ? code : null} showSeller={lead || manager} canCancelAll={lead || manager} />
    </div>
  );
}

// ===================== تسجيل بيعة =====================
type Person = {
  name: string | null; phone9: string; has_card: boolean; card_level: string | null; card_pct: number | null;
  purchases: number | null; history_ld?: number | null; rewards_unused: number | null;
};
type LoyaltySettings = TierSettings;
/** بطاقة الولاء برقم الزبون (نفس «خصم الزبون»): مستواه وخصمه، واسمه لو مسجّل. */
function useLoyalty(phone9: string | null) {
  const settings = useQuery({
    queryKey: ["loyalty-settings"],
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const { data, error } = await sb.from("loyalty_settings").select("*").eq("id", 1).single();
      if (error) throw error;
      return data as LoyaltySettings;
    },
  });
  const person = useQuery({
    queryKey: ["phone-sale-loyalty", phone9],
    enabled: !!phone9,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await sb.rpc("loyalty_lookup", { p_q: phone9 });
      if (error) throw error;
      return ((data ?? []) as Person[]).find((x) => x.phone9 === phone9) ?? null;
    },
  });
  return { person: phone9 ? person.data ?? null : null, settings: settings.data ?? null, loading: !!phone9 && person.isLoading };
}

/**
 * زبون موجود: يكتب 4 أرقام من الرقم (بعد 09…) ولا حرفين من الاسم ويطلعوله الزباين اللي يشبهوا (loyalty_lookup — زباين
 * الولاء والبرنامج، 6 بالكثير، للحسابات اللي داخلة بس). الضغط يعبّي الرقم والاسم.
 */
function CustomerSuggest({ term, onPick }: { term: string; onPick: (p: Person) => void }) {
  const [q, setQ] = useState(term.trim());
  useEffect(() => {
    const t = setTimeout(() => setQ(term.trim()), 300);
    return () => clearTimeout(t);
  }, [term]);
  // نفس قاعدة loyalty_lookup: 4 أرقام بعد 0/218. الرقم الكامل يجيبه شريط الولاء تحت.
  const d = q.replace(/\D/g, "").replace(/^(00218|218|0)/, "");
  const ok = /\d/.test(q) ? d.length >= 4 && d.length < 9 : q.length >= 2;
  const r = useQuery({
    queryKey: ["phone-sale-customers", q],
    enabled: ok,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await sb.rpc("loyalty_lookup", { p_q: q });
      if (error) throw error;
      return (data ?? []) as Person[];
    },
  });
  const list = ok ? r.data ?? [] : [];
  if (!list.length) return null;
  return (
    <div className="rounded-lg border bg-card p-1" data-testid="customer-suggest">
      <p className="px-2 pt-1 text-[11px] text-muted-foreground">زباين موجودين — اضغط على الزبون:</p>
      {list.map((c) => (
        <button key={c.phone9} type="button" onClick={() => onPick(c)}
          className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-2 text-start text-sm active:bg-muted/60 hover:bg-muted/40">
          <span className="truncate">{c.name ?? "—"}{c.has_card && <Award className="mr-1 inline size-3.5 text-primary" />}</span>
          <span className="font-mono text-xs text-muted-foreground" dir="ltr">0{c.phone9}</span>
        </button>
      ))}
    </div>
  );
}

/** كل اللي يلزم البياع باش يدخّل الفاتورة في أمارسوفت، بنفس ترتيب شاشة أمارسوفت. */
type Sheet = {
  seller: string | null; name: string | null; phone: string;
  items: { tag: string | null; code?: string | null; type_name?: string | null; karat?: string | null; grams?: number | null; photo?: string | null }[];
  money: ReturnType<typeof invoiceMoney>; pct: number; payment: PhonePayment; paid: number | null; note: string | null;
  hasCard: boolean | null;
};

function NewSale({ code }: { code: string }) {
  const qc = useQueryClient();
  const { user, profile } = useAuth();
  const stock = useBranchStock(code);
  const goldRate = useDayRate(code).data ?? null;
  const salesmen = useSalesmen(code);
  const [pieces, setPieces] = useState<Piece[]>([]);
  const piecesRef = useRef<Piece[]>([]);
  piecesRef.current = pieces;
  const [name, setName] = useState("");
  // الخانة اللي يكتب فيها (رقم ولا اسم) — تحتها الزباين الموجودين اللي يشبهوا.
  const [typing, setTyping] = useState<"phone" | "name" | null>(null);
  // بطاقة ولاء طلعت من هنا: الـ QR متاعها للزبون.
  const [issued, setIssued] = useState<{ phone9: string; url: string | null } | null>(null);
  const [phone, setPhone] = useState("");
  const [payment, setPayment] = useState<PhonePayment>("cash");
  const [split, setSplit] = useState<{ account: AmarsoftAccount; amount: string }[]>([
    { account: "CASH", amount: "" }, { account: "BANK", amount: "" },
  ]);
  const [smanPick, setSmanPick] = useState<string | null>(null);
  const mineSman = salesmen.data?.find((s) => s.mine)?.code ?? null;
  const sman = smanPick ?? mineSman;
  const [paid, setPaid] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState<Sheet | null>(null);
  const camera = useRef<HTMLInputElement>(null);
  const photoFor = useRef<string | null>(null);

  useEffect(() => () => piecesRef.current.forEach((p) => p.preview && URL.revokeObjectURL(p.preview)), []);

  /** وزن القطعة اللي بلا باركود (يكتبه البياع): رقم موجب ولا ما فيش. */
  const gramsOf = (v?: string) => { const g = Number((v ?? "").replace(",", ".").trim()); return v?.trim() && g > 0 ? Math.round(g * 100) / 100 : null; };
  // الآيفون: لما الكيبورد يتسكّر بعد الكتابة الصفحة تقعد نازلة لتحت — نرجّعوها لمكانها.
  useEffect(() => {
    const vv = window.visualViewport;
    const onOut = () => setTimeout(() => {
      const a = document.activeElement;
      if (a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.tagName === "SELECT")) return;
      window.scrollTo(window.scrollX, Math.min(window.scrollY, document.documentElement.scrollHeight - (vv?.height ?? window.innerHeight)));
    }, 120);
    document.addEventListener("focusout", onOut);
    return () => document.removeEventListener("focusout", onOut);
  }, []);
  const patch = (key: string, v: Partial<Piece>) => setPieces((ps) => ps.map((p) => (p.key === key ? { ...p, ...v } : p)));

  /** يزيد قطعة بباركودها. من مخزون الفرع: المعلومات جاهزة. غير هكي: نسألوا أمارسوفت وين هي (ولا مبيوعة). */
  const addTag = async (raw: string, read: TagRead) => {
    const tag = tagKey(raw);
    if (!tag) { toast.error("الرقم قصير — باركود أمارسوفت 8 أرقام"); return false; }
    if (piecesRef.current.some((p) => p.tag === tag)) { toast.error(`الباركود ${tag} مكتوب قبل في نفس البيعة`); return false; }
    if (piecesRef.current.length >= 20) { toast.error("20 قطعة في البيعة الوحدة كحد أقصى"); return false; }
    const key = crypto.randomUUID();
    const s = stock.data?.find((x) => x.tag === tag);
    const info: Info | null = s ? {
      found: true, in_stock: true, stock_branch: code, type_name: s.type_name, karat: s.karat, grams: s.grams,
      purity: s.purity ?? null, making_sale_rate: s.making_sale_rate ?? null,
    } : null;
    setPieces((ps) => [...ps, { key, tag, read, info, file: null, preview: null, price: "" }]);
    if (!s) {
      const { data } = await sb.rpc("amarsoft_lookup_tag", { p_code: tag });
      const row = ((data ?? [])[0] ?? null) as { found: boolean; in_stock: boolean; branch_code: string | null; type_name: string | null; karat: string | null; grams: number | null } | null;
      if (row) patch(key, { info: { found: row.found, in_stock: row.in_stock, stock_branch: row.branch_code, type_name: row.type_name, karat: row.karat, grams: row.grams } });
      // in this branch's stock but missing from the list on the phone (came back after a cancelled invoice): refresh it
      if (row?.in_stock && row.branch_code === code) qc.invalidateQueries({ queryKey: ["phone-sale-stock", code] });
    }
    return true;
  };
  const addNoTag = (code = "") => {
    if (piecesRef.current.length >= 20) return;
    // بلا كود = «18K GEN» (الكود المجرّب في أمارسوفت لذهب مشكل عيار 18).
    setPieces((ps) => [...ps, { key: crypto.randomUUID(), tag: null, code: itemCode(code).trim() || GEN_CODE, read: "none", info: null, file: null, preview: null, price: "" }]);
  };

  const takePhoto = (key: string) => {
    photoFor.current = key;
    camera.current?.click();
  };
  const onPhoto = async (files: FileList | null) => {
    const file = files?.[0];
    const key = photoFor.current;
    if (camera.current) camera.current.value = "";
    if (!file || !key) return;
    const small = await compressImage(file, { maxDimension: 1600, quality: 0.82 });
    setPieces((ps) => ps.map((p) => {
      if (p.key !== key) return p;
      if (p.preview) URL.revokeObjectURL(p.preview);
      return { ...p, file: small, preview: URL.createObjectURL(small) };
    }));
  };

  const remove = (key: string) => setPieces((ps) => {
    const p = ps.find((x) => x.key === key);
    if (p?.preview) URL.revokeObjectURL(p.preview);
    return ps.filter((x) => x.key !== key);
  });

  const digits = phone.replace(/\D/g, "");
  const phone9 = phoneOk(phone) && digits.length >= 9 ? digits.slice(-9) : null;
  const loyalty = useLoyalty(phone9);
  const person = loyalty.person;
  const num = (v: string) => (v.trim() === "" ? null : Number(v.replace(/[,\s]/g, "")));
  const prices = pieces.map((p) => num(p.price));
  const floors = pieces.map((p) => (p.tag ? floorDirhams(p.info?.grams, p.info?.purity, p.info?.making_sale_rate, goldRate)
    : codeFloorDirhams(p.code, gramsOf(p.weight), goldRate)));
  const total = prices.every((x) => x != null && x > 0) ? prices.reduce<number>((a, x) => a + (x as number), 0) : null;
  const paidNum = payment === "credit" ? num(paid) : null;
  const disc = person?.has_card && loyalty.settings ? discountNow(person, total ?? 0, loyalty.settings) : null;
  const basePct = disc?.pct ?? (person?.has_card ? Number(person.card_pct ?? 0) : 0);
  // عرض الولاء الشغال توا (loyalty_promos) يتزاد على خصم البطاقة.
  usePromos();
  const promoPct = basePct > 0 ? promoPctAt() : 0;
  const cardPct = basePct + promoPct;
  // خصم الولاء اختياري: البياع يختار يزيده ولا لا (مرات يساعد الزبون في السعر بدل الخصم).
  const [useDisc, setUseDisc] = useState(true);
  const pct = useDisc ? cardPct : 0;
  const money = pieces.length ? piecesMoney(prices, pct) : null;
  const custName = name.trim() || person?.name?.trim() || "";
  const splitRows = split.map((r) => ({ account: r.account, ld: num(r.amount) }));

  const problems: string[] = [];
  if (!pieces.length) problems.push("اكتب باركود القطعة ولا امسحه");
  const noPhoto = pieces.findIndex((p) => !p.file);
  if (noPhoto >= 0) problems.push(`صوّر القطعة ${noPhoto + 1}`);
  const noCode = pieces.findIndex((p) => !p.tag && !p.code?.trim());
  if (noCode >= 0) problems.push(`اكتب كود القطعة ${noCode + 1} (18K GEN)`);
  const noWeight = pieces.findIndex((p) => !p.tag && gramsOf(p.weight) == null);
  if (noWeight >= 0) problems.push(`اكتب وزن القطعة ${noWeight + 1} بالجرام`);
  const noPrice = prices.findIndex((x) => x == null || !(x > 0));
  if (noPrice >= 0) problems.push(`اكتب سعر القطعة ${noPrice + 1}`);
  const low = prices.findIndex((x, i) => x != null && floors[i] != null && Math.round(x * 1000) < (floors[i] as number));
  if (low >= 0) problems.push(`سعر القطعة ${low + 1} تحت الحد الأدنى (${formatLD(floors[low])}) — أمارسوفت ما يقبلهوش`);
  if (!phoneOk(phone) || !phone9) problems.push("اكتب رقم الزبون صحيح (09xxxxxxxx)");
  if (!custName) problems.push("اكتب اسم الزبون");
  if (salesmen.data && salesmen.data.length && !sman) problems.push("اختار البياع (الناقل في أمارسوفت)");
  if (paidNum != null && !(paidNum >= 0)) problems.push("المقدّم غلط");
  if (paidNum != null && money && paidNum * 1000 > money.net) problems.push("المقدّم أكثر من الصافي");
  if (payment === "split") { const sp = splitProblem(splitRows, money?.net ?? null); if (sp) problems.push(sp); }
  // الخصم يتحسب من بطاقته: نستنوه قبل ما نسجّلوا الصافي.
  if (loyalty.loading) problems.push("يشيّك في بطاقة الولاء…");

  const save = async () => {
    if (problems.length || !user) return;
    setSaving(true);
    try {
      // الصور مع بعض، مش وحدة ورا وحدة.
      const items: PhoneItem[] = await Promise.all(pieces.map(async (p, i) => {
        const path = `${code}/${user.id}/${crypto.randomUUID()}.jpg`;
        const up = await sb.storage.from("sale-photos").upload(path, p.file as File, { contentType: p.file?.type || "image/jpeg" });
        if (up.error) throw up.error;
        return {
          // القطعة اللي بلا باركود: الكود نفسه في tag («18K GEN») — كاتب الفواتير يلصقه في خانة الكود ويكتب الوزن والسعر.
          tag: p.tag ?? (p.code?.trim() || null), code: p.tag ? null : p.code?.trim() || null, photo: path, read: p.read,
          type_name: p.info?.type_name ?? null, karat: p.info?.karat ?? (p.tag ? null : codeKarat(p.code)), grams: p.info?.grams ?? gramsOf(p.weight),
          in_stock: p.info?.found ? p.info.in_stock : null, stock_branch: p.info?.stock_branch ?? null,
          price_dirhams: Math.round((prices[i] as number) * 1000), floor_dirhams: floors[i],
        };
      }));
      const paidDirhams = paidNum == null ? null : Math.round(paidNum * 1000);
      const payments: PayRow[] | null = payment === "split"
        ? splitRows.map((r) => ({ account: r.account, dirhams: Math.round((r.ld as number) * 1000) }))
        : null;
      const { error } = await sb.from("phone_sales").insert({
        branch_code: code,
        customer_name: custName || null,
        customer_phone: digits || null,
        payment,
        payments,
        sman: smanPick ?? mineSman ?? null,
        // اللي يدفعه الزبون (بعد خصم الولاء) — يتقارن بصافي فاتورة أمارسوفت.
        agreed_dirhams: money?.net ?? null,
        gross_dirhams: money?.gross ?? null,
        loyalty_pct: pct > 0 ? pct : null,
        paid_dirhams: paidDirhams,
        note: [note.trim(), !useDisc && cardPct > 0 ? `بلا خصم الولاء (${cardPct}%) — اختيار البياع` : ""].filter(Boolean).join(" · ") || null,
        items,
      });
      if (error) throw error;
      setDone({
        seller: profile?.full_name ?? null, name: custName || null, phone: digits, items, money, pct, payment,
        paid: paidDirhams, note: note.trim() || null, hasCard: phone9 ? !!person?.has_card : null,
      });
      pieces.forEach((p) => p.preview && URL.revokeObjectURL(p.preview));
      setPieces([]); setName(""); setPhone(""); setPayment("cash"); setPaid(""); setNote(""); setSmanPick(null);
      setSplit([{ account: "CASH", amount: "" }, { account: "BANK", amount: "" }]);
      qc.invalidateQueries({ queryKey: ["phone-sales"] });
    } catch (e) {
      toast.error(`ما تسجّلتش: ${(e as Error).message}`);
    } finally {
      setSaving(false);
    }
  };

  if (done) return <InvoiceSheet s={done} onNext={() => setDone(null)} />;

  const taken = pieces.map((p) => p.tag).filter((t): t is string => isBarcode(t));
  return (
    <Card className="space-y-4 p-3">
      <div className="flex items-center justify-between">
        <p className="font-bold">بيعة جديدة — {branchLabel(code)}</p>
        {pieces.length > 0 && <span className="text-xs text-muted-foreground">{pieces.length} قطعة</span>}
      </div>

      <BarcodeEntry code={code} stock={stock.data ?? []} state={stock.isError ? "error" : stock.isLoading ? "loading" : "ok"} taken={taken} onAdd={addTag} onNoTag={addNoTag} />

      {pieces.map((p, i) => (
        <PieceCard key={p.key} p={p} n={i + 1} code={code} floor={floors[i]} rateKnown={goldRate != null}
          onPrice={(v) => patch(p.key, { price: v })} onCode={(v) => patch(p.key, { code: itemCode(v) })} onWeight={(v) => patch(p.key, { weight: v })} onPhoto={() => takePhoto(p.key)} onRemove={() => remove(p.key)} />
      ))}
      {pieces.length >= 2 && <SplitTotal pieces={pieces} gramsOf={(p) => (p.tag ? p.info?.grams ?? null : gramsOf(p.weight))}
        onSplit={(vals) => setPieces((ps) => ps.map((p, i) => ({ ...p, price: String(vals[i]) })))} />}
      {/* قطعة ثانية في نفس البيعة: يرجع لخانة الباركود فوق. */}
      {pieces.length > 0 && pieces.length < 20 && (
        <Button type="button" variant="outline" className="h-11 w-full border-dashed"
          onClick={() => { const el = document.getElementById("phone-sale-barcode") as HTMLInputElement | null; el?.scrollIntoView({ behavior: "smooth", block: "center" }); el?.focus(); }}>
          <Plus className="size-4 me-1" /> زيد قطعة ثانية
        </Button>
      )}
      {money && (
        <p className="rounded-lg bg-muted/50 p-2 text-sm" data-testid="totals">
          المجموع <b className="tabular-nums">{formatLD(money.gross)}</b>
          {money.discount > 0 && <> · خصم الولاء {pct}% <b className="tabular-nums">{formatLD(money.discount)}</b></>}
          {" · "}الصافي <b className="tabular-nums">{formatLD(money.net)}</b>
        </p>
      )}
      {salesmen.data && salesmen.data.length > 0 && (
        <div className="space-y-1">
          <p className="text-xs text-muted-foreground">البياع (الناقل في أمارسوفت)</p>
          <div className="flex flex-wrap gap-1.5">
            {salesmen.data.map((s) => (
              <Button key={s.code} size="sm" className="h-8" variant={sman === s.code ? "default" : "outline"} onClick={() => setSmanPick(s.code)}>
                {s.code} · {s.name}
              </Button>
            ))}
          </div>
        </div>
      )}
      <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" data-testid="piece-camera" onChange={(e) => void onPhoto(e.target.files)} />

      <div className="grid gap-2 sm:grid-cols-2">
        <div>
          <label className="text-xs text-muted-foreground" htmlFor="ps-phone">رقم الزبون</label>
          <Input id="ps-phone" inputMode="tel" dir="ltr" placeholder="09xxxxxxxx" value={phone} autoComplete="off"
            onFocus={() => setTyping("phone")} onChange={(e) => { setPhone(e.target.value); setTyping("phone"); }} />
        </div>
        <div>
          <label className="text-xs text-muted-foreground" htmlFor="ps-name">اسم الزبون</label>
          <Input id="ps-name" value={name} placeholder={person?.name ?? ""} autoComplete="off"
            onFocus={() => setTyping("name")} onChange={(e) => { setName(e.target.value); setTyping("name"); }} />
        </div>
      </div>
      {typing && (
        <CustomerSuggest term={typing === "phone" ? phone : name}
          onPick={(c) => { setPhone(`0${c.phone9}`); setName(c.name ?? ""); setTyping(null); }} />
      )}
      {phone9 && <LoyaltyStrip loading={loyalty.loading} person={person} pct={pct} why={disc?.why ?? null} tier={disc?.tier ?? null} money={money} phone9={phone9} name={custName} code={code}
        onIssued={(url) => { setIssued({ phone9: phone9!, url }); void qc.invalidateQueries({ queryKey: ["phone-sale-loyalty", phone9] }); }} />}
      {phone9 && cardPct > 0 && promoPct > 0 && <PromoBanner />}
      {phone9 && cardPct > 0 && (
        <label className="flex items-center gap-2 rounded-lg border px-3 py-2.5 text-sm" data-testid="use-discount">
          <input type="checkbox" className="size-5" checked={useDisc} onChange={(e) => setUseDisc(e.target.checked)} />
          <span className="flex-1">زيد خصم الولاء {cardPct}% على الفاتورة{promoPct > 0 && <span className="block text-xs text-muted-foreground">البطاقة {basePct}% + عرض {promoPct}%</span>}</span>
          {!useDisc && <span className="text-xs text-muted-foreground">بلا خصم (ساعدته في السعر)</span>}
        </label>
      )}
      {issued && issued.phone9 === phone9 && issued.url && (
        <div className="flex flex-col items-center gap-2 rounded-lg border p-3 text-center" data-testid="new-card-qr">
          <div className="rounded-xl bg-white p-2"><QRCodeSVG value={issued.url} size={180} /></div>
          <p className="text-xs">خلي الزبون يمسح الـ QR ويضيف البطاقة لتليفونه — ما يحتاجش يكتب حاجة.</p>
        </div>
      )}
      <div className="space-y-1">
        <p className="text-xs text-muted-foreground">الدفع</p>
        <div className="grid grid-cols-5 gap-1.5">
          {PAYMENTS.map((x) => (
            <Button key={x.key} size="sm" variant={payment === x.key ? "default" : "outline"} onClick={() => setPayment(x.key)}>{x.label}</Button>
          ))}
        </div>
      </div>
      {payment === "split" && (
        <div className="space-y-1.5" data-testid="split">
          {split.map((r, i) => (
            <div key={i} className="flex gap-1.5">
              <select aria-label={`حساب الدفع ${i + 1}`} className="h-9 rounded-md border bg-background px-2 text-sm" value={r.account}
                onChange={(e) => setSplit((rs) => rs.map((x, k) => (k === i ? { ...x, account: e.target.value as AmarsoftAccount } : x)))}>
                {ACCOUNTS.map((a) => <option key={a.key} value={a.key}>{a.label}</option>)}
              </select>
              <Input aria-label={`مبلغ الدفع ${i + 1}`} inputMode="decimal" dir="ltr" value={r.amount}
                onChange={(e) => setSplit((rs) => rs.map((x, k) => (k === i ? { ...x, amount: e.target.value } : x)))} />
              {split.length > 2 && (
                <Button size="sm" variant="ghost" aria-label={`شيل سطر الدفع ${i + 1}`} onClick={() => setSplit((rs) => rs.filter((_, k) => k !== i))}><Trash2 className="size-4" /></Button>
              )}
            </div>
          ))}
          {split.length < 3 && (
            <button type="button" className="text-xs text-muted-foreground underline" onClick={() => setSplit((rs) => [...rs, { account: "C", amount: "" }])}>زيد سطر دفع</button>
          )}
        </div>
      )}
      <div className="grid gap-2 sm:grid-cols-2">
        {payment === "credit" ? (
          <div>
            <label className="text-xs text-muted-foreground" htmlFor="ps-paid">المقدّم توا (والباقي دين)</label>
            <Input id="ps-paid" inputMode="decimal" dir="ltr" placeholder="0" value={paid} onChange={(e) => setPaid(e.target.value)} />
          </div>
        ) : (
          <div>
            <label className="text-xs text-muted-foreground" htmlFor="ps-note">ملاحظة</label>
            <Input id="ps-note" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
        )}
      </div>
      {payment === "credit" && (
        <div>
          <label className="text-xs text-muted-foreground" htmlFor="ps-note">ملاحظة</label>
          <Input id="ps-note" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
      )}

      {problems.length > 0 && pieces.length > 0 && <p className="text-xs text-amber-700 dark:text-amber-400">{problems[0]}</p>}
      <Button className="h-12 w-full text-base" disabled={saving || problems.length > 0} onClick={() => void save()}>
        {saving ? <Loader2 className="ml-2 size-5 animate-spin" /> : <Check className="ml-2 size-5" />}
        {saving ? "يرفع الصور…" : "سجّل البيعة"}
      </Button>
    </Card>
  );
}

/** بطاقة الولاء تحت رقم الزبون: الخصم اللي ينكتب في أمارسوفت (نفس «خصم الزبون»). */
/**
 * «اصنعله بطاقة ولاء» من صفحة البيع نفسها (بلا ما يخرج للولاء): البطاقة تطلع في MSTRMND بفرع البيعة وتبان
 * وقتها، فشريط الولاء يتحدّث والخصم يدخل في الفاتورة. الـ QR يطلع تحت باش الزبون يضيفها لتليفونه.
 */
function IssueHere({ code, phone9, name, onIssued }: { code: string; phone9: string; name: string; onIssued: (url: string | null) => void }) {
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    const r = await issueLoyaltyCard(code, name, `0${phone9}`);
    setBusy(false);
    if ("error" in r) { toast.error(r.error); return; }
    toast.success(r.existed ? "الزبون عنده بطاقة من قبل" : "طلعت البطاقة ✅");
    onIssued(r.url);
  };
  if (!name.trim()) return <p className="text-xs font-semibold">اكتب اسم الزبون وبعدين تقدر تطلّعله البطاقة من هنا.</p>;
  return (
    <Button size="sm" className="w-full" disabled={busy} onClick={() => void go()}>
      {busy ? <Loader2 className="ml-2 size-4 animate-spin" /> : <Award className="ml-2 size-4" />} اصنعله بطاقة ولاء توا
    </Button>
  );
}

function LoyaltyStrip({ loading, person, pct, why, tier, money, phone9, name, code, onIssued }: {
  loading: boolean; person: Person | null; pct: number; why: "this" | "history" | null; tier: TierKey | null;
  phone9: string | null; name: string; code: string; onIssued: (url: string | null) => void;
  money: ReturnType<typeof invoiceMoney>;
}) {
  if (loading) return <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><Loader2 className="size-3.5 animate-spin" /> يشيّك في بطاقة الولاء…</p>;
  if (!person?.has_card) {
    // تنبيه واضح: الزبون بلا بطاقة = نقاط ضايعة عليه وعلى البياع. الزر يفتح «بطاقة جديدة» بالاسم والرقم.
    return (
      <div className="space-y-2 rounded-lg border-2 border-amber-400 bg-amber-50 p-2.5 text-sm text-amber-950 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-100" data-testid="loyalty">
        <p className="font-bold">⚠️ الزبون هذا ما عندهش بطاقة ولاء</p>
        <p className="text-xs">اعرضها عليه وطلّعهاله من هنا — يكسب نقاط على الشرية هذي واللي بعدها. مش إجباري: لو ما يبيهاش كمّل الفاتورة عادي.</p>
        {phone9 && <IssueHere code={code} phone9={phone9} name={name} onIssued={onIssued} />}
      </div>
    );
  }
  return (
    <div className="space-y-1 rounded-lg border border-emerald-300 bg-emerald-50 p-2 text-sm text-emerald-950 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-100" data-testid="loyalty">
      <p className="font-bold">💳 بطاقة ولاء {person.card_level ?? ""} — خصم {pct}%</p>
      {why && tier && (
        <p className="text-xs">
          {why === "this" ? `الشرية هذي توصّله ${TIERS[tier].label}: الخصم ${pct}% من توا.` : `شرياته القديمة توصّله ${TIERS[tier].label}: الخصم ${pct}% من توا.`}
        </p>
      )}
      {money && money.discount > 0 && (
        <p className="text-xs">خصم {formatLD(money.discount)} من {formatLD(money.gross)} → الصافي <b>{formatLD(money.net)}</b></p>
      )}
      {!money && <p className="text-xs">اكتب قيمة الفاتورة تحت ويطلعلك الخصم بالدينار.</p>}
      {Number(person.rewards_unused ?? 0) > 0 && <p className="text-xs font-bold">🎁 عنده هدية بطاقة الأختام — شوفها في «خصم الزبون».</p>}
    </div>
  );
}

const copyText = async (text: string, what: string) => {
  try { await navigator.clipboard.writeText(text); toast.success(`${what} تنسخ — الصقه في أمارسوفت`); } catch { toast.error("ما قدرش ينسخ"); }
};

function Row({ n, label, children }: { n: number; label: string; children: ReactNode }) {
  return (
    <li className="flex gap-2 border-b py-2 last:border-b-0">
      <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-xs font-bold text-white">{n}</span>
      <div className="min-w-0 flex-1">
        <p className="text-xs text-muted-foreground">{label}</p>
        <div className="text-sm">{children}</div>
      </div>
    </li>
  );
}

/** بعد التسجيل: الفاتورة زي ما تنكتب في أمارسوفت — كل خانة وقيمتها، والرقم والباركود ينسخوا. */
function InvoiceSheet({ s, onNext }: { s: Sheet; onNext: () => void }) {
  const tags = s.items.map((i) => i.tag).filter((t): t is string => !!t);
  const credit = s.payment === "credit";
  const rest = credit && s.money ? s.money.net - (s.paid ?? 0) : null;
  let n = 0;
  return (
    <Card className="space-y-3 border-emerald-500/40 bg-emerald-500/5 p-4" data-testid="invoice-sheet">
      <p className="flex items-center gap-2 text-lg font-bold text-emerald-700 dark:text-emerald-400"><Check className="size-5" /> تسجّلت البيعة</p>
      <p className="text-sm">كمبيوتر المحل يكتبها في أمارسوفت ويحفظها ويطبعها وحده — تابعها تحت في «تسجيلات اليوم». لو وقف، الموظف يدخّلها بالترتيب هذا:</p>
      <ol className="rounded-lg bg-background px-3">
        <Row n={++n} label="البياع (الناقل)">اختار اسمك{s.seller ? <> — <b>{s.seller}</b></> : null}</Row>
        <Row n={++n} label="الزبون">
          {s.name ? <b>{s.name}</b> : <span className="text-muted-foreground">بلا اسم</span>}
          {s.phone ? (
            <span className="mt-1 flex items-center gap-2">
              <b className="font-mono text-lg" dir="ltr">{s.phone}</b>
              <Button size="sm" variant="outline" className="h-7 px-2" onClick={() => void copyText(s.phone, "الرقم")}><Copy className="size-3.5" /></Button>
            </span>
          ) : <span className="text-muted-foreground"> · بلا رقم</span>}
          {s.phone && <p className="text-xs text-muted-foreground">الرقم لازم في الفاتورة: بيه تنحسب الشرية على بطاقة الولاء.</p>}
        </Row>
        <Row n={++n} label={`القطع (${s.items.length}) — اكتب الباركود في أمارسوفت`}>
          <div className="space-y-1">
            {s.items.filter((x) => x.photo).length > 1 && (
              <Button size="sm" variant="outline" className="h-8" onClick={() => void savePiecePhotos(s.items)}>
                <Download className="me-1 size-4" /> احفظ كل الصور ({s.items.filter((x) => x.photo).length}) ولا ابعتها للزبون
              </Button>
            )}
            {s.items.map((it, i) => (
              <div key={i} className="flex flex-wrap items-baseline gap-x-2">
                <span className="font-mono text-2xl font-bold tracking-wider" dir="ltr">{it.tag ?? (it.code || "بلا باركود")}</span>
                <span className="text-xs text-muted-foreground">{[it.type_name, it.karat, it.grams != null ? `${it.grams} جم` : null].filter(Boolean).join(" · ")}</span>
                <SavePhotoButton item={it} />
              </div>
            ))}
          </div>
        </Row>
        {s.money && <Row n={++n} label="قيمة الفاتورة (قبل الخصم)"><b className="text-base tabular-nums">{formatLD(s.money.gross)}</b></Row>}
        {s.money && s.money.discount > 0 && (
          <Row n={++n} label={`خانة الخصم — خصم الولاء ${s.pct}%`}><b className="text-base tabular-nums text-emerald-700 dark:text-emerald-400">{formatLD(s.money.discount)}</b></Row>
        )}
        {!s.money && s.pct > 0 && <Row n={++n} label="خانة الخصم">خصم الولاء <b>{s.pct}%</b> من قيمة الفاتورة</Row>}
        {s.money && <Row n={++n} label="الصافي (اللي يدفعه الزبون)"><b className="text-lg tabular-nums">{formatLD(s.money.net)}</b></Row>}
        <Row n={++n} label="الدفع">
          {credit && rest != null ? (
            <span className="space-y-0.5">
              {(s.paid ?? 0) > 0 && <span className="block">نقداً (ولا حوالة): <b className="tabular-nums">{formatLD(s.paid)}</b></span>}
              <span className="block">{AMARSOFT_PAYMENT.credit}: <b className="tabular-nums">{formatLD(rest)}</b></span>
            </span>
          ) : <b>{AMARSOFT_PAYMENT[s.payment]}</b>}
        </Row>
      </ol>
      {s.note && <p className="text-xs text-muted-foreground">ملاحظة: {s.note}</p>}
      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" disabled={!tags.length} onClick={() => void copyText(tags.join("\n"), "الباركود")}><Copy className="ml-2 size-4" /> انسخ الباركود</Button>
        <Button onClick={onNext}>بيعة جديدة</Button>
      </div>
      {s.hasCard === false && (
        <Button asChild variant="outline" className="w-full">
          <Link to={`/loyalty?tab=discount&q=0${s.phone.slice(-9)}`}><Award className="ml-2 size-4" /> ما عندهش بطاقة ولاء — طلّعهاله</Link>
        </Button>
      )}
      <p className="text-xs text-muted-foreground">المطابقة مع أمارسوفت تصير وحدها ورا ما تسجّل الفاتورة (عادة في دقايق) — الزبون ما يستناهاش. تابعها تحت في «تسجيلات اليوم».</p>
    </Card>
  );
}

/** خانة الباركود زي أمارسوفت: تكتب بداية الرقم وتطلع الاقتراحات من مخزون الفرع. جنبها القارئ. */
function BarcodeEntry({ code, stock, state, taken, onAdd, onNoTag }: {
  code: string; stock: StockTag[]; state: "loading" | "error" | "ok"; taken: string[];
  onAdd: (tag: string, read: TagRead) => Promise<boolean>; onNoTag: (code?: string) => void;
}) {
  const [q, setQ] = useState("");
  const [scan, setScan] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  // فيه حروف («18k gen»): مش باركود — قطعة بلا باركود بكودها في أمارسوفت.
  const letters = hasLetters(q);
  const digits = letters ? "" : q.replace(/\D/g, "");
  const list = useMemo(() => suggestTags(stock, digits, taken), [stock, digits, taken]);
  // ما طلعش في مخزون الفرع: نسألو أمارسوفت على الباركود كامل (3567 في الأندلس = 01003567) — انباع ولا في فرع ثاني؟
  const full = digits.length === 8 ? digits : digits.length >= 4 && digits.length <= 6 ? `${code}${digits.padStart(6, "0")}` : "";
  const where = useQuery({
    queryKey: ["phone-sale-where", full],
    enabled: !!full && !list.length && state === "ok" && !taken.includes(full),
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await sb.rpc("amarsoft_lookup_tag", { p_code: full });
      if (error) throw error;
      return ((data ?? [])[0] ?? null) as { found: boolean; in_stock: boolean; branch_name: string | null; type_name: string | null; grams: number | null; sold_on: string | null } | null;
    },
  }).data;
  const whereText = !where?.found ? null
    : `${full} (${[where.type_name, where.grams != null ? `${where.grams} جم` : null].filter(Boolean).join(" · ")}): `
      + (where.in_stock ? `موجودة في ${(where.branch_name ?? "فرع ثاني").replace(/^\d+\s*-\s*/, "")}`
        : where.sold_on ? `انباعت يوم ${where.sold_on.split("-").reverse().join("/")}` : "مش في المخزون");
  // على التلفون نسكّروا الكيبورد بعد ما تتزاد القطعة باش الصفحة ما تنزلش تحت. على الكمبيوتر (قارئ البلوتوث) نرجعوا للخانة بلا ما نحرّكوا الصفحة.
  const refocus = () => {
    if (window.matchMedia?.("(pointer: coarse)").matches) input.current?.blur();
    else input.current?.focus({ preventScroll: true });
  };
  const pick = async (tag: string, read: TagRead) => {
    if (await onAdd(tag, read)) setQ("");
    refocus();
  };
  // الرقم كامل (8 أرقام) وموجود في مخزون الفرع: يتزاد طول بلا Enter (وقارئ البلوتوث يخدم زي الكيبورد).
  const onType = (v: string) => {
    setQ(v);
    if (hasLetters(v)) return;
    const d = v.replace(/\D/g, "");
    if (d.length === 8 && !taken.includes(d) && stock.some((s) => s.tag === d)) void pick(d, "typed");
  };
  // Enter: لو في اقتراح واحد ولا الرقم كامل (8 أرقام) يتزاد طول.
  const submit = () => {
    if (letters) { if (q.trim()) { onNoTag(q); setQ(""); refocus(); } return; }
    const exact = list.find((s) => s.tag === digits);
    if (exact) void pick(exact.tag, "typed");
    else if (list.length === 1) void pick(list[0].tag, "typed");
    else if (digits.length >= 8) void pick(digits, "typed");
  };
  return (
    <div className="relative space-y-1.5">
      <div className="flex gap-1.5">
        <Input
          ref={input} id="phone-sale-barcode" aria-label="باركود القطعة" placeholder="الباركود ولا الكود (18K GEN)" inputMode="text" autoCapitalize="characters" autoCorrect="off" spellCheck={false} enterKeyHint="done" dir="ltr" autoComplete="off"
          className="h-12 font-mono text-lg placeholder:font-sans placeholder:text-base" value={q} onChange={(e) => onType(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); submit(); } }} />
        {/* القطعة اللي بلا باركود (ذهب مشكل عيار 18): ضغطة وحدة. */}
        <Button type="button" className="h-12 shrink-0 px-2 font-mono text-xs" variant="outline" aria-label="زيد قطعة 18K GEN"
          onClick={() => { onNoTag(GEN_CODE); setQ(""); refocus(); }}>
          {GEN_CODE}
        </Button>
        <Button type="button" className="h-12 shrink-0 px-3" variant="outline" aria-label="قارئ الباركود" onClick={() => setScan(true)}>
          <ScanLine className="size-5" />
        </Button>
      </div>
      {/* الاقتراحات فوق الصفحة (مش جواها) باش ما تدزّش الصفحة لتحت وانت تكتب. */}
      {digits && (
        <div className="absolute inset-x-0 top-12 z-20 max-h-72 overflow-y-auto rounded-md border bg-card shadow-lg" role="listbox" aria-label="اقتراحات الباركود">
          {list.map((s) => (
            <button key={s.tag} type="button" role="option" aria-selected={false} onClick={() => void pick(s.tag, "typed")}
              className="flex w-full items-center justify-between gap-2 border-b px-3 py-2 text-start last:border-b-0 hover:bg-accent">
              <span className="font-mono" dir="ltr">
                {s.tag.startsWith(digits) ? <><b>{digits}</b>{s.tag.slice(digits.length)}</> : s.tag}
              </span>
              <span className="truncate text-xs text-muted-foreground">
                {[s.type_name, s.karat, s.grams != null ? `${s.grams} جم` : null].filter(Boolean).join(" · ")}
              </span>
            </button>
          ))}
          {!list.length && (
            <p className="px-3 py-2 text-xs text-muted-foreground">
              {taken.includes(digits) ? "القطعة هذي مزيودة في البيعة"
                : state === "loading" ? "يحمّل مخزون الفرع…"
                : state === "error" ? "الاقتراحات مش شغالة توا — اكتب الرقم كامل واضغط Enter"
                : whereText ? whereText
                : digits.length >= 8 ? "مش في مخزون الفرع — اضغط Enter باش تزيده على كل حال"
                : "ما فيش قطعة في مخزون الفرع فيها الرقم هذا"}
            </p>
          )}
        </div>
      )}
      {letters && q.trim() && (
        <button type="button" onClick={() => { onNoTag(q); setQ(""); refocus(); }}
          className="w-full rounded-md border px-3 py-2 text-start text-sm hover:bg-accent">
          زيد قطعة بلا باركود بالكود <b className="font-mono" dir="ltr">{itemCode(q).trim()}</b>
        </button>
      )}
      {scan && (
        <TagScanDialog onDetect={(t) => { setScan(false); void pick(t, "scan"); }} onClose={() => setScan(false)} />
      )}
    </div>
  );
}

function PieceCard({ p, n, code, floor, rateKnown, onPrice, onCode, onWeight, onPhoto, onRemove }: {
  p: Piece; n: number; code: string; floor: number | null; rateKnown: boolean;
  onPrice: (v: string) => void; onCode: (v: string) => void; onWeight: (v: string) => void; onPhoto: () => void; onRemove: () => void;
}) {
  const priceLd = p.price.trim() === "" ? null : Number(p.price.replace(/[,\s]/g, ""));
  const below = floor != null && priceLd != null && Math.round(priceLd * 1000) < floor;
  const warn = p.tag
    ? itemWarning({ tag: p.tag, read: p.read, in_stock: p.info?.found ? p.info.in_stock : null, stock_branch: p.info?.stock_branch ?? null }, code, p.info ? p.info.found : null)
    : null;
  return (
    <div className="flex gap-3 rounded-lg border p-2" data-testid="piece">
      <button type="button" onClick={onPhoto} aria-label={p.preview ? `عاود صورة القطعة ${n}` : `صوّر القطعة ${n}`}
        className={`flex size-20 shrink-0 flex-col items-center justify-center gap-1 overflow-hidden rounded-md text-xs ${p.preview ? "" : "border-2 border-dashed border-primary/60 text-primary"}`}>
        {p.preview ? <img src={p.preview} alt={`القطعة ${n}`} className="size-full object-cover" /> : <><Camera className="size-6" /> صوّرها</>}
      </button>
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex items-start justify-between gap-2">
          {p.tag ? <p className="font-mono text-lg font-bold" dir="ltr">{p.tag}</p> : <p className="font-medium">قطعة بلا باركود{codeKarat(p.code) ? ` · عيار ${codeKarat(p.code)}` : ""}</p>}
          <button onClick={onRemove} aria-label={`شيل القطعة ${n}`} className="text-muted-foreground hover:text-destructive"><Trash2 className="size-4" /></button>
        </div>
        <p className="text-[11px] text-muted-foreground">
          {READ_LABEL[p.read]}
          {p.info?.found && ` · ${[p.info.type_name, p.info.karat, p.info.grams != null ? `${p.info.grams} جم` : null].filter(Boolean).join(" · ")}`}
        </p>
        {warn && <p className="text-xs text-amber-700 dark:text-amber-400">{warn}</p>}
        {!p.tag && (
          <div className="flex flex-wrap items-center gap-1.5">
            <Input aria-label={`كود القطعة ${n} في أمارسوفت`} placeholder="الكود (18K GEN)" dir="ltr" autoComplete="off" autoCapitalize="characters"
              className="h-9 w-36 font-mono" value={p.code ?? ""} onChange={(e) => onCode(e.target.value)} />
            {p.code !== GEN_CODE && (
              <Button type="button" size="sm" className="h-8 font-mono" variant="outline" onClick={() => onCode(GEN_CODE)}>{GEN_CODE}</Button>
            )}
            <Input aria-label={`وزن القطعة ${n} بالجرام`} placeholder="الوزن (جم)" inputMode="decimal" dir="ltr" autoComplete="off"
              className="h-9 w-28" value={p.weight ?? ""} onChange={(e) => onWeight(e.target.value)} />
          </div>
        )}
        {!p.tag && p.code?.trim() && p.code.trim() !== GEN_CODE && (
          <p className="text-xs text-amber-700 dark:text-amber-400">الكود هذا ما تجرّبش في أمارسوفت — المجرّب {GEN_CODE} بس</p>
        )}
        <Input aria-label={`سعر القطعة ${n}`} placeholder="السعر بالدينار" inputMode="decimal" dir="ltr" className="h-9"
          value={p.price} onChange={(e) => onPrice(e.target.value)} />
        {(p.tag || p.weight?.trim()) && (floor != null ? (
          <p className={`text-xs ${below ? "font-bold text-red-600 dark:text-red-400" : "text-muted-foreground"}`}>
            الحد الأدنى: {formatLD(floor)}{below ? " — السعر تحته، أمارسوفت ما يقبلهوش" : ""}
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">{rateKnown ? "الحد الأدنى ما نعرفوش للقطعة هذي — يتأكد في المحل" : "الحد الأدنى يتأكد في المحل"}</p>
        ))}
      </div>
    </div>
  );
}

// ===================== تسجيلات اليوم =====================
function usePhoto(path: string) {
  return useQuery({
    queryKey: ["sale-photo", path],
    staleTime: 50 * 60_000,
    queryFn: async () => (await sb.storage.from("sale-photos").createSignedUrl(path, 3600)).data?.signedUrl as string | undefined,
  });
}
/**
 * صورة القطعة للزبون: على التلفون تنفتح قائمة المشاركة (واتساب للزبون، ولا «حفظ الصورة» في الاستوديو)،
 * وعلى الكمبيوتر تتنزّل.
 */
type PhotoRef = { photo?: string | null; tag?: string | null; code?: string | null };
const photoLabel = (it: PhotoRef) => `قطعة-${it.tag ?? it.code ?? "مخرم"}`;

/** صور القطع (وحدة ولا أكثر) مع بعض: قائمة مشاركة وحدة على التلفون، ولا تنزيل كل وحدة على الكمبيوتر. */
export async function savePiecePhotos(items: PhotoRef[]) {
  const list = items.filter((x): x is PhotoRef & { photo: string } => !!x.photo);
  if (!list.length) return;
  try {
    const files = await Promise.all(list.map(async (it, i) => {
      const { data } = await sb.storage.from("sale-photos").createSignedUrl(it.photo, 600);
      if (!data?.signedUrl) throw new Error("url");
      const blob = await (await fetch(data.signedUrl)).blob();
      const ext = blob.type.includes("png") ? "png" : "jpg";
      return new File([blob], `${photoLabel(it).replace(/[^\w\u0600-\u06FF-]+/g, "_")}${list.length > 1 ? `-${i + 1}` : ""}.${ext}`, { type: blob.type || "image/jpeg" });
    }));
    if (navigator.canShare?.({ files })) { await navigator.share({ files }); return; }
    for (const f of files) {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(f);
      a.download = f.name;
      a.click();
      URL.revokeObjectURL(a.href);
    }
  } catch (e) {
    if ((e as Error)?.name !== "AbortError") toast.error("ما قدرتش نحفظ الصور");
  }
}
function SavePhotoButton({ item, className }: { item: PhotoRef; className?: string }) {
  if (!item.photo) return null;
  return (
    <button type="button" onClick={() => void savePiecePhotos([item])}
      className={`flex items-center justify-center gap-1 rounded-md border px-1.5 py-1 text-[11px] font-semibold hover:bg-muted ${className ?? ""}`} aria-label="حفظ الصورة ولا ابعتها للزبون">
      <Download className="size-3.5" /> الصورة
    </button>
  );
}
/** كل صور البيعة مع بعض (لما فيها أكثر من صورة). */
function SaveAllPhotos({ items }: { items: PhotoRef[] }) {
  const n = items.filter((x) => x.photo).length;
  if (n < 2) return null;
  return (
    <button type="button" onClick={() => void savePiecePhotos(items)} className="flex shrink-0 flex-col items-center justify-center gap-1 rounded-md border border-dashed px-2 text-[11px] font-semibold hover:bg-muted" aria-label="حفظ كل الصور">
      <Download className="size-4" /> كل الصور ({n})
    </button>
  );
}
function Photo({ item }: { item: PhoneItem }) {
  const url = usePhoto(item.photo).data;
  return (
    <div className="flex shrink-0 flex-col gap-1">
      <a href={url} target="_blank" rel="noreferrer" className="block size-16 overflow-hidden rounded-md bg-muted" aria-label={`صورة ${item.tag ?? "قطعة بلا باركود"}`}>
        {url && <img src={url} alt="" className="size-full object-cover" />}
      </a>
      <SavePhotoButton item={item} className="w-16" />
    </div>
  );
}

type ListPeriod = "today" | "3days" | MonthPeriod;

function SalesList({ branch: picked, showSeller, canCancelAll }: { branch: string | null; showSeller: boolean; canCancelAll: boolean }) {
  const qc = useQueryClient();
  const { user } = useAuth();
  // الفترة في الرابط (?period=): اليوم، آخر 3 أيام، ولا أي شهر. البحث بالباركود يدوّر في كل التسجيلات بلا تاريخ.
  const [period, setPeriod] = usePeriodParam<ListPeriod>("today", { keys: ["today", "3days"] });
  const today = tripoliToday();
  const { from, to } = period === "today" ? { from: today, to: null as string | null }
    : period === "3days" ? { from: addDays(today, -2), to: null }
    : periodDays(period);
  const [typed, setTyped] = useState("");
  const [tag, setTag] = useState<string | null>(null);
  useEffect(() => {
    const d = typed.replace(/\D/g, "");
    const t = setTimeout(() => setTag(d.length >= 3 ? d : null), 350);
    return () => clearTimeout(t);
  }, [typed]);
  const branch = tag ? null : picked; // الباركود: في كل الفروع
  const title = tag ? `فيها الباركود ${tag}` : period === "today" ? "تسجيلات اليوم" : period === "3days" ? "تسجيلات آخر 3 أيام" : `تسجيلات ${periodLabel(period)}`;
  const list = useQuery({
    queryKey: ["phone-sales", branch, from, to, tag],
    // فيه بيعة جديدة تستنى أمارسوفت: نشيّك كل 5 ثواني باش ✅ يطلع أول ما الفاتورة توصل. غير هكي كل 30.
    refetchInterval: (q) => {
      const rows = q.state.data as PhoneSaleRow[] | undefined;
      const fresh = rows?.some((r) => r.status === "waiting" && Date.now() - new Date(r.created_at).getTime() < LATE_MINUTES * 60_000);
      return fresh ? 5_000 : 30_000;
    },
    queryFn: async () => {
      const { data, error } = await sb.rpc("phone_sales_list", { p_from: from, p_branch: branch, p_to: to, p_tag: tag });
      if (error) throw error;
      return (data ?? []) as PhoneSaleRow[];
    },
  });
  const cancel = async (r: PhoneSaleRow) => {
    if (!window.confirm("تلغي التسجيل هذا؟ (يقعد في السجل كملغي)")) return;
    const { error } = await sb.rpc("phone_sale_cancel", { p_id: r.id });
    if (error) toast.error(error.message);
    else qc.invalidateQueries({ queryKey: ["phone-sales"] });
  };
  const rows = list.data ?? [];
  const live = rows.filter((r) => r.status !== "cancelled");
  const counts = {
    matched: live.filter((r) => r.status === "matched").length,
    mismatch: live.filter((r) => r.status === "mismatch").length,
    waiting: live.filter((r) => r.status === "waiting").length,
  };
  return (
    <Card className="space-y-3 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-bold">{title}</p>
        <div className="flex gap-1">
          <Button size="sm" className="h-7" variant={!tag && period === "today" ? "default" : "outline"} onClick={() => { setTyped(""); setPeriod("today"); }}>اليوم</Button>
          <Button size="sm" className="h-7" variant={!tag && period === "3days" ? "default" : "outline"} onClick={() => { setTyped(""); setPeriod("3days"); }}>3 أيام</Button>
        </div>
      </div>
      <MonthPicker value={period} onChange={(p) => { setTyped(""); setPeriod(p as ListPeriod); }} />
      <div className="relative">
        <Search className="pointer-events-none absolute right-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="دوّر بالباركود (في كل الأيام)" aria-label="دوّر بالباركود"
          inputMode="numeric" dir="ltr" autoComplete="off" className="h-9 pr-8 text-right" />
      </div>
      {live.length > 0 && (
        <p className="text-xs text-muted-foreground">
          {live.length} بيعة · {counts.matched} مطابقة · {counts.mismatch} فيها فرق · {counts.waiting} تستنى أمارسوفت
          {rows.length >= 300 && " · يطلع آخر 300 بس، اختار فرع ولا ضيّق البحث"}
        </p>
      )}
      {list.isLoading ? <Loader2 className="mx-auto size-5 animate-spin text-muted-foreground" />
        : !rows.length ? <p className="text-sm text-muted-foreground">{tag ? "ما فيش قطعة بالباركود هذا." : "ما فيش تسجيلات."}</p>
        : rows.map((r) => {
          const st = statusView(r);
          const mayCancel = r.status !== "cancelled" && (canCancelAll || (r.created_by === user?.id && r.status === "waiting"));
          return (
            <div key={r.id} className={`space-y-2 rounded-lg border p-2 ${r.status === "cancelled" ? "opacity-60" : ""}`} data-testid="phone-sale">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${st.tone}`}>{st.label}</span>
                <span className="text-xs text-muted-foreground">
                  {formatTripoli(r.created_at)}
                  {showSeller && r.seller ? ` · ${r.seller}` : ""}
                  {!branch && showSeller ? ` · ${branchLabel(r.branch_code)}` : ""}
                </span>
              </div>
              <div className="flex gap-2 overflow-x-auto">
                {r.items.map((it, i) => <Photo key={i} item={it} />)}
                <SaveAllPhotos items={r.items} />
              </div>
              <p className="text-sm">
                <span className="font-mono" dir="ltr">{r.items.map((it) => {
                  const t = it.tag ?? (it.code || "بلا باركود");
                  return isBarcode(t) || it.grams == null ? t : `${t} ${it.grams}g`;
                }).join(" · ")}</span>
                {" — "}{paymentLabel(r.payment)}
                {r.agreed_dirhams != null && ` · ${formatLD(r.agreed_dirhams)}`}
                {Number(r.loyalty_pct ?? 0) > 0 && ` (بعد خصم الولاء ${r.loyalty_pct}%)`}
                {r.payment === "credit" && r.paid_dirhams != null && ` · مقدّم ${formatLD(r.paid_dirhams)}`}
                {(r.customer_name || r.customer_phone) && ` · ${[r.customer_name, r.customer_phone].filter(Boolean).join(" ")}`}
              </p>
              {r.invoice_no && (
                <p className="text-xs text-muted-foreground">
                  في أمارسوفت: فاتورة {r.invoice_no} · {formatLD(r.invoice_net)}{r.invoice_sman ? ` · ${r.invoice_sman}` : ""}{r.invoice_customer ? ` · ${r.invoice_customer}` : ""}
                </p>
              )}
              {r.issues.length > 0 && (
                <ul className="list-inside list-disc text-xs text-amber-700 dark:text-amber-400">
                  {r.issues.map((i, k) => <li key={k}>{issueText(i)}</li>)}
                </ul>
              )}
              {r.note && <p className="text-xs text-muted-foreground">ملاحظة: {r.note}</p>}
              <div className="flex flex-wrap gap-1">
                {r.status !== "cancelled" && (
                  <Button asChild size="sm" variant="outline" className="h-7 text-xs">
                    <Link to={`/phone-sale/${r.id}/invoice`}><Printer className="ml-1 size-3.5" /> الفاتورة</Link>
                  </Button>
                )}
                {mayCancel && (
                  <Button size="sm" variant="ghost" className="h-7 text-xs text-muted-foreground" onClick={() => void cancel(r)}>إلغاء التسجيل</Button>
                )}
              </div>
            </div>
          );
        })}
    </Card>
  );
}

/**
 * القيمة كاملة لأكثر من قطعة: البياع يكتب المجموع اللي اتفق عليه، ويتقسم على القطع على قد وزن كل وحدة
 * (لو وزن ناقص: بالتساوي) — كل قطعة رقم كامل بلا كسور، والباقي على آخر قطعة باش المجموع يقعد نفسه بالضبط.
 */
export function splitByWeight(total: number, grams: (number | null | undefined)[]): number[] {
  const n = grams.length;
  if (!n || !(total > 0)) return grams.map(() => 0);
  const w = grams.every((g) => g != null && g > 0) ? (grams as number[]) : grams.map(() => 1);
  const sum = w.reduce((a, x) => a + x, 0);
  const out = w.map((x) => Math.floor((total * x) / sum));
  out[n - 1] += Math.round(total) - out.reduce((a, x) => a + x, 0);
  return out;
}

function SplitTotal<P>({ pieces, gramsOf, onSplit }: { pieces: P[]; gramsOf: (p: P) => number | null | undefined; onSplit: (vals: number[]) => void }) {
  const [v, setV] = useState("");
  const total = Number(v.replace(/[,\s]/g, ""));
  const byWeight = pieces.every((p) => (gramsOf(p) ?? 0) > 0);
  return (
    <div className="space-y-1.5 rounded-lg border border-dashed p-2.5" data-testid="split-total">
      <p className="text-sm font-semibold">القيمة كاملة للقطع كلها</p>
      <div className="flex gap-1.5">
        <Input value={v} onChange={(e) => setV(e.target.value)} inputMode="numeric" dir="ltr" placeholder="المجموع د.ل" className="h-11 text-lg" />
        <Button type="button" className="h-11 shrink-0" disabled={!(total > 0)} onClick={() => { onSplit(splitByWeight(total, pieces.map(gramsOf))); toast.success("اتقسمت القيمة على القطع"); }}>
          قسّم
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">تتقسم {byWeight ? "على قد وزن كل قطعة" : "بالتساوي (فيه قطعة بلا وزن)"}، كل قطعة رقم كامل بلا كسور، والمجموع نفسه بالضبط. تقدر تعدّل أي قطعة بعدها.</p>
    </div>
  );
}

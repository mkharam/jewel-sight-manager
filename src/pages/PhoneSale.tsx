// «بيع من التلفون»: للفروع الزحمة (زي الجرابة) — البياع ما يستناش المكتب:
//  1. يكتب باركود القطعة زي أمارسوفت (بداية الرقم وتطلعله الاقتراحات من مخزون فرعه)، ولا يمسحه بالقارئ.
//  2. يصوّر القطعة (الصورة على جنب، والباركود على جنب).
//  3. يكتب رقم الزبون وطريقة الدفع (والسعر لو يبي)، ويسجّل.
//  4. يدخّل الفاتورة في أمارسوفت من التلفون بسطح المكتب البعيد، وتنطبع في المحل زي العادة.
// قاعدة البيانات تربط التسجيل بالفاتورة وحدها أول ما توصل مع المزامنة (عادة ثواني لدقيقة)، وتطلّع أي فرق
// (قطعة مش في الفاتورة، قطعة بلا صورة، رقم الزبون، السعر، الآجل). الصور تقعد — هي الإثبات.
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, Check, Copy, Loader2, ScanLine, Smartphone, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import TagScanDialog from "@/components/TagScanDialog";
import { useAuth, isLead } from "@/hooks/useAuth";
import { sb, addDays, branchLabel, formatLD, formatTripoli, tripoliToday } from "@/lib/amarsoft";
import { compressImage } from "@/lib/image-compress";
import { tagKey } from "@/lib/tagReader";
import {
  LATE_MINUTES, PAYMENTS, READ_LABEL, issueText, itemWarning, paymentLabel, phoneOk, statusView, suggestTags,
  type PhoneItem, type PhonePayment, type PhoneSaleRow, type StockTag, type TagRead,
} from "@/lib/phoneSale";

type Branch = { code: string; branch_id: string | null; name: string };
type Info = { found: boolean; in_stock: boolean; stock_branch: string | null; type_name: string | null; karat: string | null; grams: number | null };
type Piece = { key: string; tag: string | null; read: TagRead; info: Info | null; file: File | null; preview: string | null };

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

/** مخزون الفرع في أمارسوفت (حوالي 2000 قطعة) — يتجاب مرة، والاقتراحات تتفلتر في التلفون مع كل رقم. */
function useBranchStock(code: string) {
  return useQuery({
    queryKey: ["phone-sale-stock", code],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await sb.rpc("phone_sale_stock", { p_branch: code });
      if (error) throw error;
      return (data ?? []) as StockTag[];
    },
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
          اكتب باركود القطعة ولا امسحه، صوّرها، اكتب رقم الزبون، وسجّل. بعدها دخّل الفاتورة في أمارسوفت من التلفون (سطح المكتب البعيد) —
          السيستم يربطها بالتسجيل وحده ويطلّع أي فرق.
        </p>
      </div>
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
function NewSale({ code }: { code: string }) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const stock = useBranchStock(code);
  const [pieces, setPieces] = useState<Piece[]>([]);
  const piecesRef = useRef<Piece[]>([]);
  piecesRef.current = pieces;
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [payment, setPayment] = useState<PhonePayment>("cash");
  const [price, setPrice] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState<{ tags: string[]; phone: string; payment: PhonePayment } | null>(null);
  const camera = useRef<HTMLInputElement>(null);
  const photoFor = useRef<string | null>(null);

  useEffect(() => () => piecesRef.current.forEach((p) => p.preview && URL.revokeObjectURL(p.preview)), []);

  const patch = (key: string, v: Partial<Piece>) => setPieces((ps) => ps.map((p) => (p.key === key ? { ...p, ...v } : p)));

  /** يزيد قطعة بباركودها. من مخزون الفرع: المعلومات جاهزة. غير هكي: نسألوا أمارسوفت وين هي (ولا مبيوعة). */
  const addTag = async (raw: string, read: TagRead) => {
    const tag = tagKey(raw);
    if (!tag) { toast.error("الرقم قصير — باركود أمارسوفت 8 أرقام"); return false; }
    if (piecesRef.current.some((p) => p.tag === tag)) { toast.error(`الباركود ${tag} مكتوب قبل في نفس البيعة`); return false; }
    if (piecesRef.current.length >= 20) { toast.error("20 قطعة في البيعة الوحدة كحد أقصى"); return false; }
    const key = crypto.randomUUID();
    const s = stock.data?.find((x) => x.tag === tag);
    const info: Info | null = s ? { found: true, in_stock: true, stock_branch: code, type_name: s.type_name, karat: s.karat, grams: s.grams } : null;
    setPieces((ps) => [...ps, { key, tag, read, info, file: null, preview: null }]);
    if (!s) {
      const { data } = await sb.rpc("amarsoft_lookup_tag", { p_code: tag });
      const row = ((data ?? [])[0] ?? null) as { found: boolean; in_stock: boolean; branch_code: string | null; type_name: string | null; karat: string | null; grams: number | null } | null;
      if (row) patch(key, { info: { found: row.found, in_stock: row.in_stock, stock_branch: row.branch_code, type_name: row.type_name, karat: row.karat, grams: row.grams } });
    }
    return true;
  };
  const addNoTag = () => {
    if (piecesRef.current.length >= 20) return;
    setPieces((ps) => [...ps, { key: crypto.randomUUID(), tag: null, read: "none", info: null, file: null, preview: null }]);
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

  const priceNum = price.trim() === "" ? null : Number(price.replace(/,/g, ""));
  const problems: string[] = [];
  if (!pieces.length) problems.push("اكتب باركود القطعة ولا امسحه");
  const noPhoto = pieces.findIndex((p) => !p.file);
  if (noPhoto >= 0) problems.push(`صوّر القطعة ${noPhoto + 1}`);
  if (!phoneOk(phone)) problems.push("رقم الزبون غلط");
  if (priceNum != null && !(priceNum > 0)) problems.push("السعر غلط");
  if (payment === "credit" && phone.replace(/\D/g, "").length < 9) problems.push("البيع بالآجل لازم رقم الزبون");
  // قطع بلا باركود بس: السيستم يلقى الفاتورة بالسعر والوقت.
  if (pieces.length && pieces.every((p) => p.read === "none") && priceNum == null) problems.push("القطع بلا باركود — اكتب السعر الكامل باش السيستم يلقى الفاتورة");

  const save = async () => {
    if (problems.length || !user) return;
    setSaving(true);
    try {
      // الصور مع بعض، مش وحدة ورا وحدة.
      const items: PhoneItem[] = await Promise.all(pieces.map(async (p) => {
        const path = `${code}/${user.id}/${crypto.randomUUID()}.jpg`;
        const up = await sb.storage.from("sale-photos").upload(path, p.file as File, { contentType: p.file?.type || "image/jpeg" });
        if (up.error) throw up.error;
        return {
          tag: p.tag, photo: path, read: p.read,
          type_name: p.info?.type_name ?? null, karat: p.info?.karat ?? null, grams: p.info?.grams ?? null,
          in_stock: p.info?.found ? p.info.in_stock : null, stock_branch: p.info?.stock_branch ?? null,
        };
      }));
      const { error } = await sb.from("phone_sales").insert({
        branch_code: code,
        customer_name: name.trim() || null,
        customer_phone: phone.replace(/\D/g, "") || null,
        payment,
        agreed_dirhams: priceNum == null ? null : Math.round(priceNum * 1000),
        note: note.trim() || null,
        items,
      });
      if (error) throw error;
      setDone({ tags: items.map((i) => i.tag ?? "قطعة بلا باركود"), phone: phone.replace(/\D/g, ""), payment });
      pieces.forEach((p) => p.preview && URL.revokeObjectURL(p.preview));
      setPieces([]); setName(""); setPhone(""); setPayment("cash"); setPrice(""); setNote("");
      qc.invalidateQueries({ queryKey: ["phone-sales"] });
    } catch (e) {
      toast.error(`ما تسجّلتش: ${(e as Error).message}`);
    } finally {
      setSaving(false);
    }
  };

  if (done) {
    const copy = async () => {
      try { await navigator.clipboard.writeText(done.tags.join("\n")); toast.success("تنسخ — الصقه في أمارسوفت"); } catch { toast.error("ما قدرش ينسخ"); }
    };
    return (
      <Card className="space-y-3 border-emerald-500/40 bg-emerald-500/5 p-4">
        <p className="flex items-center gap-2 text-lg font-bold text-emerald-700 dark:text-emerald-400"><Check className="size-5" /> تسجّلت البيعة</p>
        <p className="text-sm">توا افتح <b>سطح المكتب البعيد</b> ودخّل الفاتورة في أمارسوفت واطبعها — الزبون ياخذ ورقته طول:</p>
        <div className="space-y-1 rounded-lg bg-background p-3 font-mono text-2xl font-bold tracking-wider" dir="ltr">
          {done.tags.map((t, i) => <div key={i}>{t}</div>)}
        </div>
        <div className="text-sm">
          {done.phone && <p>رقم الزبون: <b dir="ltr">{done.phone}</b></p>}
          <p>الدفع: <b>{paymentLabel(done.payment)}</b></p>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" onClick={copy}><Copy className="ml-2 size-4" /> انسخ الباركود</Button>
          <Button onClick={() => setDone(null)}>بيعة جديدة</Button>
        </div>
        <p className="text-xs text-muted-foreground">المطابقة مع أمارسوفت تصير وحدها ورا ما تسجّل الفاتورة (عادة في أقل من دقيقة) — الزبون ما يستناهاش. تابعها تحت في «تسجيلات اليوم».</p>
      </Card>
    );
  }

  const taken = pieces.map((p) => p.tag).filter((t): t is string => !!t);
  return (
    <Card className="space-y-4 p-3">
      <div className="flex items-center justify-between">
        <p className="font-bold">بيعة جديدة — {branchLabel(code)}</p>
        {pieces.length > 0 && <span className="text-xs text-muted-foreground">{pieces.length} قطعة</span>}
      </div>

      <BarcodeEntry stock={stock.data ?? []} state={stock.isError ? "error" : stock.isLoading ? "loading" : "ok"} taken={taken} onAdd={addTag} onNoTag={addNoTag} />

      {pieces.map((p, i) => (
        <PieceCard key={p.key} p={p} n={i + 1} code={code} onPhoto={() => takePhoto(p.key)} onRemove={() => remove(p.key)} />
      ))}
      <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" data-testid="piece-camera" onChange={(e) => void onPhoto(e.target.files)} />

      <div className="grid gap-2 sm:grid-cols-2">
        <div>
          <label className="text-xs text-muted-foreground" htmlFor="ps-phone">رقم الزبون</label>
          <Input id="ps-phone" inputMode="tel" dir="ltr" placeholder="09xxxxxxxx" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </div>
        <div>
          <label className="text-xs text-muted-foreground" htmlFor="ps-name">اسم الزبون</label>
          <Input id="ps-name" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
      </div>
      <div className="space-y-1">
        <p className="text-xs text-muted-foreground">الدفع</p>
        <div className="grid grid-cols-4 gap-1.5">
          {PAYMENTS.map((x) => (
            <Button key={x.key} size="sm" variant={payment === x.key ? "default" : "outline"} onClick={() => setPayment(x.key)}>{x.label}</Button>
          ))}
        </div>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <div>
          <label className="text-xs text-muted-foreground" htmlFor="ps-price">السعر الكامل بالدينار (اختياري)</label>
          <Input id="ps-price" inputMode="decimal" dir="ltr" value={price} onChange={(e) => setPrice(e.target.value)} />
        </div>
        <div>
          <label className="text-xs text-muted-foreground" htmlFor="ps-note">ملاحظة</label>
          <Input id="ps-note" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
      </div>

      {problems.length > 0 && pieces.length > 0 && <p className="text-xs text-amber-700 dark:text-amber-400">{problems[0]}</p>}
      <Button className="h-12 w-full text-base" disabled={saving || problems.length > 0} onClick={() => void save()}>
        {saving ? <Loader2 className="ml-2 size-5 animate-spin" /> : <Check className="ml-2 size-5" />}
        {saving ? "يرفع الصور…" : "سجّل البيعة"}
      </Button>
    </Card>
  );
}

/** خانة الباركود زي أمارسوفت: تكتب بداية الرقم وتطلع الاقتراحات من مخزون الفرع. جنبها القارئ. */
function BarcodeEntry({ stock, state, taken, onAdd, onNoTag }: {
  stock: StockTag[]; state: "loading" | "error" | "ok"; taken: string[];
  onAdd: (tag: string, read: TagRead) => Promise<boolean>; onNoTag: () => void;
}) {
  const [q, setQ] = useState("");
  const [scan, setScan] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const digits = q.replace(/\D/g, "");
  const list = useMemo(() => suggestTags(stock, digits, taken), [stock, digits, taken]);
  const pick = async (tag: string, read: TagRead) => {
    if (await onAdd(tag, read)) setQ("");
    input.current?.focus();
  };
  // الرقم كامل (8 أرقام) وموجود في مخزون الفرع: يتزاد طول بلا Enter (وقارئ البلوتوث يخدم زي الكيبورد).
  const onType = (v: string) => {
    setQ(v);
    const d = v.replace(/\D/g, "");
    if (d.length === 8 && !taken.includes(d) && stock.some((s) => s.tag === d)) void pick(d, "typed");
  };
  // Enter: لو في اقتراح واحد ولا الرقم كامل (8 أرقام) يتزاد طول.
  const submit = () => {
    const exact = list.find((s) => s.tag === digits);
    if (exact) void pick(exact.tag, "typed");
    else if (list.length === 1) void pick(list[0].tag, "typed");
    else if (digits.length >= 8) void pick(digits, "typed");
  };
  return (
    <div className="space-y-1.5">
      <div className="flex gap-1.5">
        <Input
          ref={input} aria-label="باركود القطعة" placeholder="اكتب الباركود" inputMode="numeric" dir="ltr" autoComplete="off"
          className="h-12 font-mono text-lg" value={q} onChange={(e) => onType(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); submit(); } }} />
        <Button type="button" className="h-12 shrink-0 px-3" variant="outline" aria-label="قارئ الباركود" onClick={() => setScan(true)}>
          <ScanLine className="size-5" />
        </Button>
      </div>
      {digits && (
        <div className="overflow-hidden rounded-md border" role="listbox" aria-label="اقتراحات الباركود">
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
                : digits.length >= 8 ? "مش في مخزون الفرع — اضغط Enter باش تزيده على كل حال"
                : "ما فيش قطعة في مخزون الفرع تبدا بالرقم هذا"}
            </p>
          )}
        </div>
      )}
      <button type="button" className="text-xs text-muted-foreground underline" onClick={onNoTag}>قطعة بلا باركود</button>
      {scan && (
        <TagScanDialog onDetect={(t) => { setScan(false); void pick(t, "scan"); }} onClose={() => setScan(false)} />
      )}
    </div>
  );
}

function PieceCard({ p, n, code, onPhoto, onRemove }: { p: Piece; n: number; code: string; onPhoto: () => void; onRemove: () => void }) {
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
          {p.tag ? <p className="font-mono text-lg font-bold" dir="ltr">{p.tag}</p> : <p className="font-medium">قطعة بلا باركود</p>}
          <button onClick={onRemove} aria-label={`شيل القطعة ${n}`} className="text-muted-foreground hover:text-destructive"><Trash2 className="size-4" /></button>
        </div>
        <p className="text-[11px] text-muted-foreground">
          {READ_LABEL[p.read]}
          {p.info?.found && ` · ${[p.info.type_name, p.info.karat, p.info.grams != null ? `${p.info.grams} جم` : null].filter(Boolean).join(" · ")}`}
        </p>
        {warn && <p className="text-xs text-amber-700 dark:text-amber-400">{warn}</p>}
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
function Photo({ item }: { item: PhoneItem }) {
  const url = usePhoto(item.photo).data;
  return (
    <a href={url} target="_blank" rel="noreferrer" className="block size-16 shrink-0 overflow-hidden rounded-md bg-muted" aria-label={`صورة ${item.tag ?? "قطعة بلا باركود"}`}>
      {url && <img src={url} alt="" className="size-full object-cover" />}
    </a>
  );
}

function SalesList({ branch, showSeller, canCancelAll }: { branch: string | null; showSeller: boolean; canCancelAll: boolean }) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const [range, setRange] = useState<"today" | "3days">("today");
  const from = range === "today" ? tripoliToday() : addDays(tripoliToday(), -2);
  const list = useQuery({
    queryKey: ["phone-sales", branch, from],
    // فيه بيعة جديدة تستنى أمارسوفت: نشيّك كل 5 ثواني باش ✅ يطلع أول ما الفاتورة توصل. غير هكي كل 30.
    refetchInterval: (q) => {
      const rows = q.state.data as PhoneSaleRow[] | undefined;
      const fresh = rows?.some((r) => r.status === "waiting" && Date.now() - new Date(r.created_at).getTime() < LATE_MINUTES * 60_000);
      return fresh ? 5_000 : 30_000;
    },
    queryFn: async () => {
      const { data, error } = await sb.rpc("phone_sales_list", { p_from: from, p_branch: branch });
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
      <div className="flex items-center justify-between gap-2">
        <p className="font-bold">تسجيلات {range === "today" ? "اليوم" : "آخر 3 أيام"}</p>
        <div className="flex gap-1">
          <Button size="sm" className="h-7" variant={range === "today" ? "default" : "outline"} onClick={() => setRange("today")}>اليوم</Button>
          <Button size="sm" className="h-7" variant={range === "3days" ? "default" : "outline"} onClick={() => setRange("3days")}>3 أيام</Button>
        </div>
      </div>
      {live.length > 0 && (
        <p className="text-xs text-muted-foreground">
          {live.length} بيعة · {counts.matched} مطابقة · {counts.mismatch} فيها فرق · {counts.waiting} تستنى أمارسوفت
        </p>
      )}
      {list.isLoading ? <Loader2 className="mx-auto size-5 animate-spin text-muted-foreground" />
        : !rows.length ? <p className="text-sm text-muted-foreground">ما فيش تسجيلات.</p>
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
              </div>
              <p className="text-sm">
                <span className="font-mono" dir="ltr">{r.items.map((it) => it.tag ?? "بلا باركود").join(" · ")}</span>
                {" — "}{paymentLabel(r.payment)}
                {r.agreed_dirhams != null && ` · ${formatLD(r.agreed_dirhams)}`}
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
              {mayCancel && (
                <Button size="sm" variant="ghost" className="h-7 text-xs text-muted-foreground" onClick={() => void cancel(r)}>إلغاء التسجيل</Button>
              )}
            </div>
          );
        })}
    </Card>
  );
}

// خانة «التواصل» في صفحة الولاء (المدير العام). فوق: «حملة نهاية السنة» — تبدا باللي بلا بطاقة (البطاقة هدية)، تختار الفرع
// (ورقمه ينكتب في الرسالة)، وتبعت واحد واحد؛ الضغط على واتساب يعلّمه «تم». الرسالة والرقم في lib/yearEnd.ts. تحت: المجموعات القديمة.
// الزبائن اللي يستاهلو مكالمة ولا رسالة — ذهبي بلا بطاقة، 5 شريات
// (هدية 1,250 + 50 على القرام)، ذهبي عنده بطاقة. الرسالة تنفتح في واتساب جاهزة، وانت تبعتها بيدك، وبعدها «تم».
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Loader2, MessageCircle, Phone } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { normalizeAr } from "@/lib/arabic-search";
import { SILVER, TIER_ROWS, outreachPhone, tierOf, yearText, type TierKey } from "@/lib/yearEnd";
import { sb } from "@/lib/amarsoft";
import { CONTACT_LABELS, INSTALL_URL as INSTALL, cardPhone, waPhone } from "@/lib/loyalty";

type Row = {
  phone9: string; phone: string; full_name: string; branch_code: string; branch_name: string; purchase_days: number; total_ld: number;
  last_at: string; has_card: boolean; card_level: string | null; card_installed: boolean; five: boolean; gold: boolean; silver: boolean;
  contacted: string[];
};

const first = (n: string) => (n === "بلا اسم" ? "" : ` ${n.trim().split(/\s+/)[0]}`);

const GROUPS = [
  {
    key: "gold_no_card", label: CONTACT_LABELS.gold_no_card, hint: "أهم ناس: شرياتهم 100,000 د.ل فما فوق وما عندهمش بطاقة.",
    pick: (r: Row) => r.gold && !r.has_card,
    text: (r: Row) => `مرحبا${first(r.full_name)} 💚\nمن مجوهرات مخرّم: لأنك من أغلى زبائننا، عندك بطاقة ولاء ذهبية بخصم 5% على كل شرية.\nركّبها على موبايلك من هنا وسجّل بنفس رقمك، وشرياتك القديمة تنحسبلك وحدها:\n${INSTALL}`,
  },
  {
    key: "five", label: CONTACT_LABELS.five, hint: "شروا في 5 أيام مختلفة أو أكثر: هدية 1,250 على الفاتورة + 50 على القرام.",
    pick: (r: Row) => r.five,
    text: (r: Row) => `مرحبا${first(r.full_name)} 💚\nمن مجوهرات مخرّم: كمّلت معانا 5 شريات، وعندك هدية في شريتك الجاية:\nخصم 1,250 د.ل على قيمة الفاتورة + خصم 50 د.ل على كل قرام.\n(الخصم على الشراء، مش كاش). نستنوك في أقرب فرع.`,
  },
  {
    key: "gold_card", label: CONTACT_LABELS.gold_card, hint: "عندهم بطاقة MSTRMND وشرياتهم توصل ذهبي.",
    pick: (r: Row) => r.gold && r.has_card,
    text: (r: Row) => `مرحبا${first(r.full_name)} 💚\nبطاقتك في مجوهرات مخرّم ذهبية: خصم 5% على كل شرية. ورّي بطاقتك للموظف وقت الشراء. نستنوك.`,
  },
  {
    key: "silver_no_card", label: CONTACT_LABELS.silver_no_card, hint: "شرياتهم بين 70,000 و100,000 وما عندهمش بطاقة.",
    pick: (r: Row) => r.silver && !r.has_card,
    text: (r: Row) => `مرحبا${first(r.full_name)} 💚\nمن مجوهرات مخرّم: عندك بطاقة ولاء فضية بخصم 3% على كل شرية، وقريب توصل الذهبية (5%).\nركّبها على موبايلك من هنا وسجّل بنفس رقمك:\n${INSTALL}`,
  },
] as const;

// ===== حملة نهاية السنة =====
const YEAR_KEY = "year_end_2026";
const PAGE = 40;
const fmt = (n: number) => Math.round(n).toLocaleString("en-US");
type Who = "none" | "card" | "all";
const WHO: { key: Who; label: string; pick: (r: Row) => boolean }[] = [
  { key: "none", label: "بلا بطاقة", pick: (r) => !r.has_card },
  { key: "card", label: "عندهم بطاقة", pick: (r) => r.has_card },
  { key: "all", label: "الكل", pick: () => true },
];

/** رقم الفرع (branches.phone): ينكتب في الرسالة باش الزبون يكلّم فرعه. */
function BranchPhone({ code, name, phone }: { code: string; name: string; phone: string | null }) {
  const qc = useQueryClient();
  const [edit, setEdit] = useState(!phone);
  const [v, setV] = useState(phone ?? "");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const p = cardPhone(v);
    if ("error" in p) return toast.error("رقم الفرع لازم 09x xxx xxxx");
    setBusy(true);
    const { data, error } = await sb.from("branches").update({ phone: `0${p.phone9}` }).eq("code", code).select("code");
    setBusy(false);
    if (error || !data?.length) return toast.error(error?.message ?? "ما تحفظش");
    toast.success(`تحفظ رقم ${name}`);
    setEdit(false);
    qc.invalidateQueries({ queryKey: ["outreach-branch-phones"] });
  };
  if (!edit && phone) return (
    <p className="flex flex-wrap items-center gap-2 text-sm">
      <Phone className="size-4 text-primary" />رقم {name}: <b dir="ltr">{phone}</b>
      <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => setEdit(true)}>بدّله</Button>
    </p>
  );
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <Phone className="size-4 text-primary" />
      <span>رقم واتساب {name}:</span>
      <Input value={v} onChange={(e) => setV(e.target.value)} dir="ltr" inputMode="tel" placeholder="09x xxx xxxx" className="h-9 w-36" />
      <Button size="sm" disabled={busy || !v.trim()} onClick={save}>حفظ</Button>
    </div>
  );
}

function YearEnd({ data }: { data: Row[] }) {
  const qc = useQueryClient();
  const [who, setWho] = useState<Who>("none");
  const [branch, setBranch] = useState("all");
  const [tier, setTier] = useState<TierKey | "all">("all");
  const [hideDone, setHideDone] = useState(true);
  const [find, setFind] = useState("");
  const [shown, setShown] = useState(PAGE);
  const phones = useQuery({
    queryKey: ["outreach-branch-phones"],
    queryFn: async () => {
      const { data, error } = await sb.from("branches").select("code, phone");
      if (error) throw error;
      return new Map(((data ?? []) as { code: string; phone: string | null }[]).map((b) => [b.code, b.phone]));
    },
  }).data;
  const isDone = (r: Row) => r.contacted.includes(YEAR_KEY);
  const branches = useMemo(() => [...new Map(data.map((r) => [r.branch_code, r.branch_name])).entries()].sort(), [data]);
  const picked = data.filter(WHO.find((w) => w.key === who)!.pick);
  const inBranch = picked.filter((r) => branch === "all" || r.branch_code === branch);
  const q = find.trim(), qd = q.replace(/\D/g, "").replace(/^0/, "");
  const list = inBranch.filter((r) => (tier === "all" || tierOf(r) === tier) && (!hideDone || !isDone(r))
    && (!q || normalizeAr(r.full_name).includes(normalizeAr(q)) || (qd.length >= 3 && r.phone9.includes(qd))));
  const doneN = inBranch.filter(isDone).length;
  const cnt = (k: TierKey) => inBranch.filter((r) => tierOf(r) === k).length;
  const reset = () => setShown(PAGE);

  const mark = async (r: Row, done: boolean) => {
    const { error } = await (done ? sb.from("loyalty_contacts").upsert({ phone9: r.phone9, category: YEAR_KEY })
      : sb.from("loyalty_contacts").delete().eq("phone9", r.phone9).eq("category", YEAR_KEY));
    if (error) return toast.error(error.message);
    // القائمة طويلة: نبدّلو الصف هذا بس، بلا ما نعاودو تحميل كل الزباين بعد كل رسالة.
    qc.setQueryData<Row[]>(["loyalty-outreach"], (old) => old?.map((x) => (x.phone9 !== r.phone9 ? x
      : { ...x, contacted: done ? [...x.contacted.filter((c) => c !== YEAR_KEY), YEAR_KEY] : x.contacted.filter((c) => c !== YEAR_KEY) })));
    if (done) toast.success(`${r.full_name}: تم`, { action: { label: "رجّعه", onClick: () => void mark(r, false) } });
  };
  // نفتحو الواتساب والرسالة جاهزة، ونعلّموه «تم» — لو ما بعتهاش يضغط «رجّعه».
  const send = (r: Row) => {
    const ph = outreachPhone(r.phone);
    if (!ph) return toast.error("الرقم مش واضح — راجعه في الفاتورة");
    window.open(`https://wa.me/${ph}?text=${encodeURIComponent(yearText(r, phones?.get(r.branch_code)))}`, "_blank");
    if (!isDone(r)) void mark(r, true);
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-1.5">
        {WHO.map((w) => (
          <Button key={w.key} variant={who === w.key ? "default" : "outline"} className="h-auto flex-col py-2" onClick={() => { setWho(w.key); reset(); }}>
            <span className="text-lg font-black tabular-nums">{data.filter(w.pick).length}</span>
            <span className="text-xs">{w.label}</span>
          </Button>
        ))}
      </div>
      {/* كل فرع: كم زبون، وكم باقي ما تواصلناش معاه، ورقم الفرع. */}
      <div className="grid grid-cols-2 gap-1.5">
        {branches.map(([code, name]) => {
          const rs = picked.filter((r) => r.branch_code === code), d = rs.filter(isDone).length;
          return (
            <button key={code} type="button" onClick={() => { setBranch(branch === code ? "all" : code); reset(); }}
              className={`rounded-xl border p-2.5 text-start ${branch === code ? "border-primary bg-primary/15" : "bg-card"}`}>
              <span className="flex items-baseline justify-between gap-2"><b>{name}</b><b className="text-lg tabular-nums">{rs.length}</b></span>
              <span className="block text-xs text-muted-foreground">بعتنا {d} · باقي {rs.length - d}</span>
              <span className={`block text-xs ${phones?.get(code) ? "text-muted-foreground" : "text-amber-600"}`}>
                {phones?.get(code) ? <span dir="ltr">{phones.get(code)}</span> : phones ? "ناقص رقم الفرع" : "…"}
              </span>
            </button>
          );
        })}
      </div>
      <Card className="space-y-2 p-3 text-sm">
        {branch === "all" ? <p className="text-muted-foreground">اضغط على فرع تشوف زباينه بس وتحط رقمه. توا: كل الفروع.</p>
          : phones && <BranchPhone key={`${branch}-${phones.get(branch) ?? ""}`} code={branch} name={branches.find(([c]) => c === branch)?.[1] ?? branch} phone={phones.get(branch) ?? null} />}
        <Input value={find} onChange={(e) => { setFind(e.target.value); reset(); }} placeholder="دوّر بالاسم ولا الرقم" className="h-9" />
        <div className="flex flex-wrap gap-1.5">
          <Button size="sm" className="h-8 text-xs" variant={tier === "all" ? "default" : "outline"} onClick={() => { setTier("all"); reset(); }}>كل المستويات</Button>
          {TIER_ROWS.map((t) => (
            <Button key={t.key} size="sm" className="h-8 text-xs" variant={tier === t.key ? "default" : "outline"} onClick={() => { setTier(t.key); reset(); }}>{t.label} ({cnt(t.key)})</Button>
          ))}
        </div>
        {tier !== "all" && <p className="text-xs text-muted-foreground">{TIER_ROWS.find((t) => t.key === tier)!.hint}</p>}
        <label className="flex items-center gap-1.5 text-xs"><input type="checkbox" checked={hideDone} onChange={(e) => { setHideDone(e.target.checked); reset(); }} /> خبّي اللي بعتنالهم ({doneN} من {inBranch.length})</label>
        {list[0] && (
          <details className="text-xs">
            <summary className="cursor-pointer font-semibold">شوف الرسالة</summary>
            <p className="mt-1 whitespace-pre-line rounded-md bg-muted/50 p-2">{yearText(list[0], phones?.get(list[0].branch_code))}</p>
          </details>
        )}
      </Card>
      {!list.length && <Card className="p-8 text-center text-muted-foreground">ما فيش حد في القائمة هذي.</Card>}
      {list.slice(0, shown).map((r) => {
        const done = isDone(r), t = tierOf(r), bad = !outreachPhone(r.phone);
        return (
          <Card key={r.phone9} className={`flex items-center gap-2 p-3 ${done ? "opacity-60" : ""}`}>
            <div className="min-w-0 flex-1">
              <p className="truncate font-bold">{r.full_name}
                <span className="ms-1.5 rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-normal">{TIER_ROWS.find((x) => x.key === t)!.label}</span>
                <span className={`ms-1 rounded-full px-1.5 py-0.5 text-[10px] font-normal ${r.has_card ? "bg-emerald-500/15 text-emerald-600" : "bg-amber-500/15 text-amber-600"}`}>
                  {r.has_card ? `عنده بطاقة${r.card_installed ? "" : " (مش مركّبة)"}` : "بلا بطاقة"}
                </span>
              </p>
              <p className="text-xs text-muted-foreground">
                <span dir="ltr">{outreachPhone(r.phone)?.startsWith("218") ? `0${r.phone9}` : r.phone}</span> · {r.branch_name} · {fmt(r.total_ld)} د.ل · {r.purchase_days} شرية
                · آخر شرية {new Date(r.last_at).toLocaleDateString("en-GB", { timeZone: "Africa/Tripoli" })}
                {t === "near" ? ` · باقيله ${fmt(SILVER - r.total_ld)} للفضي` : ""}
                {bad && <span className="font-semibold text-destructive"> · الرقم مش واضح</span>}
              </p>
            </div>
            <Button size="icon" disabled={bad} onClick={() => send(r)} aria-label="افتح الرسالة في واتساب"><MessageCircle className="size-4" /></Button>
            <Button size="icon" variant={done ? "default" : "outline"} onClick={() => mark(r, !done)} aria-label={done ? "إلغاء تم" : "تم التواصل"}><Check className="size-4" /></Button>
          </Card>
        );
      })}
      {list.length > shown && <Button variant="outline" className="w-full" onClick={() => setShown(shown + PAGE)}>وريني أكثر (باقي {list.length - shown})</Button>}
    </div>
  );
}

export default function LoyaltyOutreach() {
  const [mode, setMode] = useState<"year" | "groups">("year");
  const { data, isLoading } = useQuery({
    queryKey: ["loyalty-outreach"],
    queryFn: async () => {
      const { data, error } = await sb.rpc("loyalty_outreach");
      if (error) throw error;
      return (data ?? []) as Row[];
    },
  });
  if (isLoading) return <div className="flex justify-center py-12"><Loader2 className="size-6 animate-spin text-primary" /></div>;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-1.5">
        <Button variant={mode === "year" ? "default" : "outline"} onClick={() => setMode("year")}>🎉 حملة نهاية السنة</Button>
        <Button variant={mode === "groups" ? "default" : "outline"} onClick={() => setMode("groups")}>المجموعات</Button>
      </div>
      {mode === "year" ? <YearEnd data={data ?? []} /> : <Groups data={data ?? []} />}
    </div>
  );
}

function Groups({ data }: { data: Row[] }) {
  const qc = useQueryClient();
  const [group, setGroup] = useState<(typeof GROUPS)[number]["key"]>("gold_no_card");
  const [hideDone, setHideDone] = useState(true);
  const g = GROUPS.find((x) => x.key === group)!;
  const counts = useMemo(() => Object.fromEntries(GROUPS.map((x) => [x.key, (data ?? []).filter(x.pick).length])), [data]);
  const list = useMemo(() => (data ?? []).filter(g.pick).filter((r) => !hideDone || !r.contacted.includes(g.key)), [data, g, hideDone]);

  const mark = async (r: Row, done: boolean) => {
    const q = done
      ? sb.from("loyalty_contacts").upsert({ phone9: r.phone9, category: g.key })
      : sb.from("loyalty_contacts").delete().eq("phone9", r.phone9).eq("category", g.key);
    const { error } = await q;
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["loyalty-outreach"] });
  };
  const send = (r: Row) => {
    const ph = waPhone(r.phone);
    if (!ph) return toast.error("الرقم مش صالح");
    window.open(`https://wa.me/${ph}?text=${encodeURIComponent(g.text(r))}`, "_blank");
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-1.5">
        {GROUPS.map((x) => (
          <Button key={x.key} variant={group === x.key ? "default" : "outline"} onClick={() => setGroup(x.key)} className="h-auto py-2 flex-col">
            <span className="text-lg font-black tabular-nums">{counts[x.key] ?? 0}</span>
            <span className="text-xs">{x.label}</span>
          </Button>
        ))}
      </div>
      <Card className="p-3 space-y-2 text-sm">
        <p className="text-muted-foreground">{g.hint}</p>
        <p className="whitespace-pre-line rounded-md bg-muted/50 p-2 text-xs">{g.text({ full_name: "الاسم" } as Row)}</p>
        <label className="flex items-center gap-2 text-xs">
          <input type="checkbox" checked={hideDone} onChange={(e) => setHideDone(e.target.checked)} /> خبّي اللي تكلّمنا معاهم
        </label>
      </Card>
      {!list.length ? <Card className="p-8 text-center text-muted-foreground">ما فيش حد في القائمة هذي.</Card> : list.map((r) => {
        const done = r.contacted.includes(g.key);
        return (
          <Card key={r.phone9} className={`p-3 flex items-center gap-2 ${done ? "opacity-60" : ""}`}>
            <div className="flex-1 min-w-0">
              <p className="font-bold truncate">{r.full_name}</p>
              <p className="text-xs text-muted-foreground">
                <span dir="ltr">0{r.phone9}</span> · {r.branch_name} · {Math.round(r.total_ld).toLocaleString("en-US")} د.ل · {r.purchase_days} شرية
                · آخر شرية {new Date(r.last_at).toLocaleDateString("en-GB", { timeZone: "Africa/Tripoli" })}
                {r.has_card ? ` · بطاقته ${r.card_level ?? ""}${r.card_installed ? "" : " (مش مركّبة)"}` : ""}
              </p>
            </div>
            <Button size="icon" variant="outline" onClick={() => send(r)} aria-label="فتح الرسالة في واتساب"><MessageCircle className="size-4" /></Button>
            <Button size="icon" variant={done ? "default" : "outline"} onClick={() => mark(r, !done)} aria-label={done ? "إلغاء تم" : "تم التواصل"}>
              <Check className="size-4" />
            </Button>
          </Card>
        );
      })}
    </div>
  );
}

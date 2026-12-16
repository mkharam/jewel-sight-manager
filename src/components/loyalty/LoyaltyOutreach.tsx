// خانة «التواصل» في صفحة الولاء (المدير العام). فوق: «حملة نهاية السنة» — كل الزباين بالرقم، كل فرع لحاله، مفروزين
// بالمستوى (ذهبي، فضي، برونزي قريب للفضي من 50,000، برونزي)، واللي بلا بطاقة تتقدّمله هدية. تحت: المجموعات القديمة.
// الزبائن اللي يستاهلو مكالمة ولا رسالة — ذهبي بلا بطاقة، 5 شريات
// (هدية 1,250 + 50 على القرام)، ذهبي عنده بطاقة. الرسالة تنفتح في واتساب جاهزة، وانت تبعتها بيدك، وبعدها «تم».
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Loader2, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { sb } from "@/lib/amarsoft";
import { CONTACT_LABELS, INSTALL_URL as INSTALL, waPhone } from "@/lib/loyalty";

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
const SILVER = 70_000, GOLD = 100_000, NEAR = 50_000;
const YEAR_KEY = "year_end_2026";
type TierKey = "gold" | "silver" | "near" | "bronze";
const TIER_ROWS: { key: TierKey; label: string; hint: string; pct: number }[] = [
  { key: "gold", label: "ذهبي", hint: "شرياتهم 100,000 فما فوق — خصم 5%", pct: 5 },
  { key: "silver", label: "فضي", hint: "من 70,000 لـ100,000 — خصم 3%", pct: 3 },
  { key: "near", label: "برونزي قريب للفضي", hint: "من 50,000 لـ70,000 — شوية ويوصلوا الفضي", pct: 1 },
  { key: "bronze", label: "برونزي", hint: "تحت 50,000 — خصم 1%", pct: 1 },
];
const tierOf = (r: Row): TierKey => (r.total_ld >= GOLD ? "gold" : r.total_ld >= SILVER ? "silver" : r.total_ld >= NEAR ? "near" : "bronze");
const fmt = (n: number) => Math.round(n).toLocaleString("en-US");
function yearText(r: Row): string {
  const t = TIER_ROWS.find((x) => x.key === tierOf(r))!;
  const lvl = t.key === "near" ? "البرونزية" : t.key === "bronze" ? "البرونزية" : t.key === "silver" ? "الفضية" : "الذهبية";
  const toSilver = t.key === "near" ? `\nباقيلك ${fmt(SILVER - r.total_ld)} د.ل بس وتوصل الفضية (خصم 3%).` : "";
  return r.has_card
    ? `مرحبا${first(r.full_name)} 💚\nكل عام وانت بخير من مجوهرات مخرّم 🎉 شكراً إنك معانا السنة هذي.\nبطاقتك ${lvl}: خصم ${t.pct}% على كل شرية.${toSilver}\nنستنوك في أقرب فرع.`
    : `مرحبا${first(r.full_name)} 💚\nكل عام وانت بخير من مجوهرات مخرّم 🎉 بمناسبة نهاية السنة عندك هدية منا: بطاقة ولاء ${lvl} بخصم ${t.pct}% على كل شرية، وشرياتك القديمة محسوبة.${toSilver}\nركّبها على موبايلك من هنا وسجّل بنفس رقمك:\n${INSTALL}`;
}

function YearEnd({ data }: { data: Row[] }) {
  const qc = useQueryClient();
  const [branch, setBranch] = useState("all");
  const [tier, setTier] = useState<TierKey | "all">("all");
  const [noCard, setNoCard] = useState(false);
  const [hideDone, setHideDone] = useState(true);
  const branches = useMemo(() => [...new Map(data.map((r) => [r.branch_code, r.branch_name])).entries()].sort(), [data]);
  const inBranch = data.filter((r) => branch === "all" || r.branch_code === branch);
  const list = inBranch.filter((r) => (tier === "all" || tierOf(r) === tier) && (!noCard || !r.has_card) && (!hideDone || !r.contacted.includes(YEAR_KEY)));
  const doneN = inBranch.filter((r) => r.contacted.includes(YEAR_KEY)).length;
  const mark = async (r: Row, done: boolean) => {
    const q = done ? sb.from("loyalty_contacts").upsert({ phone9: r.phone9, category: YEAR_KEY })
      : sb.from("loyalty_contacts").delete().eq("phone9", r.phone9).eq("category", YEAR_KEY);
    const { error } = await q;
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["loyalty-outreach"] });
  };
  const send = (r: Row) => {
    const ph = waPhone(r.phone);
    if (!ph) return toast.error("الرقم مش صالح");
    window.open(`https://wa.me/${ph}?text=${encodeURIComponent(yearText(r))}`, "_blank");
  };
  const cnt = (rs: Row[], k: TierKey) => rs.filter((r) => tierOf(r) === k).length;
  return (
    <div className="space-y-3">
      {/* كل فرع: كم زبون في كل مستوى، وكم بلا بطاقة (هديته البطاقة). */}
      <Card className="overflow-x-auto p-0">
        <table className="w-full text-xs tabular-nums">
          <thead className="bg-muted/60"><tr>
            <th className="p-2 text-start">الفرع</th><th className="p-2">الكل</th>
            {TIER_ROWS.map((t) => <th key={t.key} className="p-2">{t.label}</th>)}
            <th className="p-2">بلا بطاقة</th><th className="p-2">تواصلنا</th>
          </tr></thead>
          <tbody>
            {[...branches, ["all", "كل الفروع"] as [string, string]].map(([code, name]) => {
              const rs = data.filter((r) => code === "all" || r.branch_code === code);
              return (
                <tr key={code} onClick={() => setBranch(code)} className={`cursor-pointer border-t ${branch === code ? "bg-primary/10 font-bold" : "hover:bg-muted/30"}`}>
                  <td className="p-2 text-start">{name}</td><td className="p-2 text-center">{rs.length}</td>
                  {TIER_ROWS.map((t) => <td key={t.key} className="p-2 text-center">{cnt(rs, t.key)}</td>)}
                  <td className="p-2 text-center">{rs.filter((r) => !r.has_card).length}</td>
                  <td className="p-2 text-center">{rs.filter((r) => r.contacted.includes(YEAR_KEY)).length}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
      <div className="flex flex-wrap gap-1.5">
        <Button size="sm" variant={tier === "all" ? "default" : "outline"} onClick={() => setTier("all")}>الكل ({inBranch.length})</Button>
        {TIER_ROWS.map((t) => (
          <Button key={t.key} size="sm" variant={tier === t.key ? "default" : "outline"} onClick={() => setTier(t.key)}>{t.label} ({cnt(inBranch, t.key)})</Button>
        ))}
      </div>
      <Card className="space-y-2 p-3 text-sm">
        <p className="text-muted-foreground">
          {tier === "all" ? "كل الزباين اللي عندهم رقم، من الأكبر شرية للأصغر." : TIER_ROWS.find((t) => t.key === tier)!.hint}
          {" "}اللي بلا بطاقة: الرسالة تقدّمله البطاقة هدية. البرونزي القريب: الرسالة تقوله قداش باقيله للفضي. تواصلنا مع {doneN} من {inBranch.length}.
        </p>
        <div className="flex flex-wrap gap-3 text-xs">
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={noCard} onChange={(e) => setNoCard(e.target.checked)} /> بلا بطاقة بس</label>
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={hideDone} onChange={(e) => setHideDone(e.target.checked)} /> خبّي اللي تواصلنا معاهم</label>
        </div>
      </Card>
      {!list.length ? <Card className="p-8 text-center text-muted-foreground">ما فيش حد في القائمة هذي.</Card> : TIER_ROWS.filter((t) => tier === "all" || t.key === tier).map((t) => {
        const rows = list.filter((r) => tierOf(r) === t.key);
        if (!rows.length) return null;
        return (
          <div key={t.key} className="space-y-1.5">
            <p className="text-sm font-bold">{t.label} <span className="font-normal text-muted-foreground">({rows.length})</span></p>
            {rows.map((r) => {
              const done = r.contacted.includes(YEAR_KEY);
              return (
                <Card key={r.phone9} className={`flex items-center gap-2 p-3 ${done ? "opacity-60" : ""}`}>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-bold">{r.full_name}
                      <span className={`ms-1.5 rounded-full px-1.5 py-0.5 text-[10px] font-normal ${r.has_card ? "bg-emerald-500/15 text-emerald-700" : "bg-amber-500/15 text-amber-700"}`}>
                        {r.has_card ? `عنده بطاقة${r.card_installed ? "" : " (مش مركّبة)"}` : "بلا بطاقة — هدية"}
                      </span>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      <span dir="ltr">0{r.phone9}</span> · {r.branch_name} · {fmt(r.total_ld)} د.ل · {r.purchase_days} شرية
                      · آخر شرية {new Date(r.last_at).toLocaleDateString("en-GB", { timeZone: "Africa/Tripoli" })}
                      {t.key === "near" ? ` · باقيله ${fmt(SILVER - r.total_ld)} للفضي` : ""}
                    </p>
                  </div>
                  <Button size="icon" variant="outline" onClick={() => send(r)} aria-label="فتح الرسالة في واتساب"><MessageCircle className="size-4" /></Button>
                  <Button size="icon" variant={done ? "default" : "outline"} onClick={() => mark(r, !done)} aria-label={done ? "إلغاء تم" : "تم التواصل"}><Check className="size-4" /></Button>
                </Card>
              );
            })}
          </div>
        );
      })}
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

// خانة «المستويات»: كل زبون ومستواه اللي يستاهله من مشترياته (آخر 12 شهر، حسب قواعد الولاء)،
// وعنده بطاقة ولا لا، وبطاقته على نفس المستوى ولا لا. باش نعرفوا مين الذهبي اللي ما عندهش بطاقة ونكلموه.
// وأصحاب بطاقة الأختام وبطاقة الهدايا يطلعوا زادة (other_cards)، حتى اللي ما عندهمش بطاقة المستويات.
import { rpcAll } from "@/lib/rpcAll";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2, MessageCircle } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { branchLabel, formatTripoli } from "@/lib/amarsoft";
import { TIERS, type Tier, waPhone } from "@/lib/loyalty";

type Row = {
  phone9: string; full_name: string; branch_code: string | null; total_ld: number; window_ld: number; visits: number; last_at: string | null;
  deserved: Tier; has_card: boolean; card_level: Tier | null; installed: boolean; card_created: string | null;
  other_cards: string[]; other_installed: boolean;
};
const OTHER: Record<string, string> = { stamp: "الأختام", gift: "الهدايا" };
const otherText = (r: Row) => (r.other_cards ?? []).map((k) => OTHER[k] ?? k).join(" و");
type CardFilter = "all" | "no" | "yes" | "notinstalled" | "mismatch" | "other" | "stamp" | "gift";
const ORDER: Tier[] = ["gold", "silver", "bronze"];
const n0 = (v: number) => Math.round(Number(v)).toLocaleString("en-US");

export default function LoyaltyLevels() {
  const [tier, setTier] = useState<Tier | "all">("gold");
  const [card, setCard] = useState<CardFilter>("no");
  const [branch, setBranch] = useState<string>("all");
  const [q, setQ] = useState("");
  const { data, isLoading, error } = useQuery({
    queryKey: ["loyalty-levels"],
    queryFn: async () => {
      const data = await rpcAll<Row>("loyalty_levels", {}, "phone9"); // فوق 1000 زبون
      return data.map((r) => ({ ...r, total_ld: Number(r.total_ld), window_ld: Number(r.window_ld), visits: Number(r.visits) }));
    },
  });

  const rows = useMemo(() => (data ?? []).filter((r) => branch === "all" || r.branch_code === branch), [data, branch]);
  const grid = useMemo(() => ORDER.map((t) => {
    const xs = rows.filter((r) => r.deserved === t);
    return { t, all: xs.length, yes: xs.filter((r) => r.has_card).length, no: xs.filter((r) => !r.has_card).length,
      inst: xs.filter((r) => r.installed).length, mismatch: xs.filter((r) => r.has_card && r.card_level !== t).length,
      other: xs.filter((r) => (r.other_cards ?? []).length > 0).length };
  }), [rows]);
  // فوق: كم زبون عنده كل نوع بطاقة (كل المستويات) — الضغط يفتح القائمة.
  const top = useMemo(() => ({
    tier: rows.filter((r) => r.has_card).length,
    stamp: rows.filter((r) => (r.other_cards ?? []).includes("stamp")).length,
    gift: rows.filter((r) => (r.other_cards ?? []).includes("gift")).length,
  }), [rows]);
  const list = useMemo(() => rows.filter((r) => tier === "all" || r.deserved === tier)
    .filter((r) => card === "all" || (card === "no" && !r.has_card) || (card === "yes" && r.has_card)
      || (card === "notinstalled" && r.has_card && !r.installed) || (card === "other" && (r.other_cards ?? []).length > 0)
      || ((card === "stamp" || card === "gift") && (r.other_cards ?? []).includes(card)) || (card === "mismatch" && r.has_card && r.card_level !== r.deserved))
    .filter((r) => !q.trim() || r.full_name.includes(q.trim()) || r.phone9.includes(q.trim().replace(/\D/g, "").slice(-9)))
    .sort((a, b) => b.window_ld - a.window_ld), [rows, tier, card, q]);
  const branches = useMemo(() => [...new Set((data ?? []).map((r) => r.branch_code).filter(Boolean))].sort() as string[], [data]);

  if (isLoading) return <div className="flex justify-center py-12"><Loader2 className="size-6 animate-spin text-primary" /></div>;
  if (error) return <Card className="p-4 text-sm text-destructive">ما قدرناش نجيبو المستويات.</Card>;

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        المستوى اللي يستاهله الزبون محسوب من مشترياته في أمارسوفت (آخر 12 شهر، برقم تلفونه) حسب قواعد الولاء. «عنده بطاقة» = عنده بطاقة المستويات بنفس الرقم. بطاقة الأختام والهدايا تطلع لحالها تحت اسمه.
      </p>
      <div className="flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
        <Button size="sm" variant={branch === "all" ? "default" : "outline"} className="shrink-0" onClick={() => setBranch("all")}>كل الفروع</Button>
        {branches.map((b) => <Button key={b} size="sm" variant={branch === b ? "default" : "outline"} className="shrink-0" onClick={() => setBranch(b)}>{branchLabel(b)}</Button>)}
      </div>

      <div className="grid grid-cols-3 gap-2">
        {([["yes", "بطاقة المستويات", top.tier], ["stamp", "بطاقة الأختام", top.stamp], ["gift", "بطاقة الهدايا", top.gift]] as const).map(([k, l, v]) => (
          <button key={k} type="button" onClick={() => { setTier("all"); setCard(k); }}
            className={`rounded-xl border-2 p-2 text-right bg-card ${tier === "all" && card === k ? "border-primary" : "border-transparent"}`}>
            <p className="text-[11px] text-muted-foreground">{l}</p>
            <p className="text-2xl font-black tabular-nums">{v}</p>
            <p className="text-[10px] text-muted-foreground">زبون</p>
          </button>
        ))}
      </div>

      <div className="grid grid-cols-3 gap-2">
        {grid.map((g) => (
          <button key={g.t} type="button" onClick={() => setTier(g.t)}
            className={`rounded-xl border-2 p-2 text-right ${tier === g.t ? "border-primary" : "border-transparent"} bg-card`}>
            <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${TIERS[g.t].badge}`}>{TIERS[g.t].label}</span>
            <p className="mt-1 text-2xl font-black tabular-nums">{g.all}</p>
            <p className="text-[11px] text-emerald-700">عنده بطاقة {g.yes}</p>
            <p className="text-[11px] text-red-600">ما عندهش {g.no}</p>
            <p className="text-[11px] text-muted-foreground">مركّبها {g.inst}</p>
            {g.other > 0 && <p className="text-[11px] text-sky-700">بطاقة أختام/هدايا {g.other}</p>}
            {g.mismatch > 0 && <p className="text-[11px] text-amber-700">بطاقته على مستوى ثاني {g.mismatch}</p>}
          </button>
        ))}
      </div>

      <div className="flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
        {([["no", "ما عندهش بطاقة"], ["yes", "عنده بطاقة"], ["notinstalled", "عنده ومش مركّبها"], ["mismatch", "البطاقة على مستوى ثاني"], ["other", "بطاقة أختام/هدايا"], ["all", "الكل"]] as const).map(([k, l]) => (
          <Button key={k} size="sm" variant={card === k ? "default" : "outline"} className="shrink-0" onClick={() => setCard(k)}>{l}</Button>
        ))}
      </div>
      <Input placeholder="دوّر بالاسم ولا الرقم" value={q} onChange={(e) => setQ(e.target.value)} />

      <Card className="divide-y">
        <p className="p-2 text-xs font-semibold text-muted-foreground">{tier === "all" ? "كل المستويات" : TIERS[tier].label}{card === "stamp" ? " · بطاقة الأختام" : card === "gift" ? " · بطاقة الهدايا" : ""}: {list.length} زبون</p>
        {!list.length && <p className="p-4 text-center text-sm text-muted-foreground">ما فيش.</p>}
        {list.slice(0, 200).map((r) => (
          <div key={r.phone9} className="flex items-start justify-between gap-2 p-2 text-sm">
            <div className="min-w-0">
              <p className="truncate font-semibold">{r.full_name}</p>
              <p className="text-xs text-muted-foreground" dir="ltr">0{r.phone9}</p>
              <p className="text-[11px] text-muted-foreground">
                {branchLabel(r.branch_code)} · {r.visits} مرة شرا · آخر شراء {r.last_at ? formatTripoli(r.last_at) : "—"}
              </p>
              <p className="text-[11px]">
                {!r.has_card ? <span className="text-red-600">ما عندهش بطاقة</span>
                  : <>
                      <span className="text-emerald-700">عنده بطاقة {r.card_level ? TIERS[r.card_level].label : ""}</span>
                      {r.card_level && r.card_level !== r.deserved && <span className="text-amber-700"> — يستاهل {TIERS[r.deserved].label}</span>}
                      {!r.installed && <span className="text-muted-foreground"> · مش مركّبها في تلفونه</span>}
                    </>}
              </p>
              {(r.other_cards ?? []).length > 0 && (
                <p className="text-[11px] text-sky-700">
                  عنده بطاقة {otherText(r)}{!r.other_installed && <span className="text-muted-foreground"> · مش مركّبها</span>}
                </p>
              )}
            </div>
            <div className="shrink-0 text-left">
              <p className="font-bold tabular-nums">{n0(r.window_ld)} د.ل</p>
              <p className="text-[10px] text-muted-foreground">في 12 شهر</p>
              {waPhone(r.phone9) && (
                <a href={`https://wa.me/${waPhone(r.phone9)}`} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs text-emerald-700">
                  <MessageCircle className="size-3.5" />واتساب
                </a>
              )}
            </div>
          </div>
        ))}
        {list.length > 200 && <p className="p-2 text-center text-xs text-muted-foreground">أول 200 — دوّر بالاسم باش تلقى الباقي.</p>}
      </Card>
    </div>
  );
}

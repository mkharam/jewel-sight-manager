// «جرد بالصور»: لكل فرع، قطع التطبيق المصوّرة (بالباركود) مقارنة بمخزون أمارسوفت للفرع —
// كم مطابقة، القطع المصوّرة اللي أمارسوفت يقول مش موجودة (بالصورة والسبب)، كم صوّرنا من كل نوع،
// وحسابات أمارسوفت اللي تشتغل في الفرع ومين مسح مستندات قطعه. البيانات من دالة branch_photo_inventory.
import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { sb, branchLabel } from "@/lib/amarsoft";
import UncertainStock from "@/components/stock/UncertainStock";
import { getImageUrl, getThumbUrl } from "@/lib/constants";
import { REASONS, TONE, whenTripoli, liveText, type Reason } from "@/lib/stockIssues";

type Problem = {
  id: string; tag: string; name: string; img: { s: string; t: string | null } | null; type_name: string | null; karat: string | null; grams_in: number | null;
  reason: Reason | "sold"; zeroed_at: string | null; entry_deleted_at: string | null; entry_deleted_on: string | null; replaced_by: string | null;
  invoice_no: string | null; invoice_at: string | null; live_branches: string[] | null;
};
type Lost = { tag: string; type: string | null; grams: number | null; at: string | null; new: string | null };
type Acc = { acct: string; person: string | null; n: number; deleted: number; lost: Lost[] };
type Inv = {
  photographed: number; matched: number; matched_grams: number; amarsoft: number; amarsoft_grams: number; no_code: number;
  types: { type: string | null; karat: string | null; n: number; grams: number; photographed: number }[];
  problems: Problem[]; accounts: Acc[]; lost_other: { acct: string; person: string | null; lost: Lost[] }[];
};
const BRANCHES = ["01", "02", "03", "05"];
const kg = (g: number) => (g >= 1000 ? `${(g / 1000).toFixed(1)} كجم` : `${g} جم`);
const reasonOf = (r: Problem["reason"]): Reason => (r === "sold" ? "sold_before" : r);

function why(p: Problem) {
  switch (p.reason) {
    case "zeroed": return p.zeroed_at ? `وزنها في أمارسوفت صار صفر ${whenTripoli(p.zeroed_at)}، وما عندهاش فاتورة بيع.`
      : `وزنها في أمارسوفت صفر من قبل 3 نوفمبر، وما عندهاش فاتورة بيع — حد صفّرها في أمارسوفت. شوف مستند الإدخال TSF ${Number(p.tag.slice(2)) || "—"}.`;
    case "entry_deleted": return `مستند إدخالها انمسح ${whenTripoli(p.entry_deleted_at)} من حساب ${p.entry_deleted_on?.split("#").pop()?.trim() ?? "—"}.`
      + (p.replaced_by ? ` غالباً انعادت برقم جديد ${p.replaced_by}.` : "");
    case "elsewhere": return `أمارسوفت يقول هي في ${liveText(p.live_branches)} — تحتاج مستند تحويل.`;
    case "sold": case "sold_before": return `مبيوعة في فاتورة ${p.invoice_no ?? "—"} · ${whenTripoli(p.invoice_at)}. يا رجعت من غير ما تدخل، يا الليبل غلط.`;
    case "invoice_deleted": return `تباعت في فاتورة ${p.invoice_no ?? "—"} والفاتورة انمسحت.`;
    case "sold_no_invoice": return "أمارسوفت يقول مبيوعة، وما فيش فاتورة.";
    case "unknown_tag": return "الرقم مش موجود في أمارسوفت.";
    default: return REASONS[reasonOf(p.reason)]?.why ?? "";
  }
}

export default function BranchPhotoInventory() {
  const [branch, setBranch] = useState("01");
  const [allTypes, setAllTypes] = useState(false);
  const { data, isLoading, error } = useQuery({
    queryKey: ["branch-photo-inventory", branch],
    queryFn: async () => {
      const { data, error } = await sb.rpc("branch_photo_inventory", { p_branch: branch });
      if (error) throw error;
      return data as Inv;
    },
  });
  const groups = data ? [...new Set(data.problems.map((p) => reasonOf(p.reason)))].map((k) => [k, data.problems.filter((p) => reasonOf(p.reason) === k)] as const) : [];
  const types = data ? (allTypes ? data.types : data.types.slice(0, 8)) : [];

  return (
    <div className="mx-auto max-w-3xl space-y-3">
      <div className="flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
        {BRANCHES.map((b) => <Button key={b} size="sm" className="shrink-0" variant={branch === b ? "default" : "outline"} onClick={() => setBranch(b)}>{branchLabel(b)}</Button>)}
      </div>

      {isLoading ? <div className="flex justify-center py-12"><Loader2 className="size-6 animate-spin text-primary" /></div>
        : error ? <Card className="p-4 text-sm text-destructive">ما قدرناش نجيبو الجرد: {(error as Error).message}</Card>
        : data && (<>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Card className="p-3"><p className="text-2xl font-black">{data.photographed}</p><p className="text-xs text-muted-foreground">قطعة مصوّرة بباركود{data.no_code ? ` (و${data.no_code} بلا كود)` : ""}</p></Card>
            <Card className="p-3"><p className="text-2xl font-black">{data.matched}</p><p className="text-xs text-muted-foreground">مطابقة لأمارسوفت · {kg(data.matched_grams)}</p></Card>
            <Card className="p-3"><p className={`text-2xl font-black ${data.problems.length ? "text-red-600 dark:text-red-400" : ""}`}>{data.problems.length}</p><p className="text-xs text-muted-foreground">مصوّرة وأمارسوفت يقول مش موجودة</p></Card>
            <Card className="p-3"><p className="text-2xl font-black">{data.amarsoft}</p><p className="text-xs text-muted-foreground">قطعة في الفرع حسب أمارسوفت · {kg(data.amarsoft_grams)}</p></Card>
          </div>
          <UncertainStock branch={branch} />
          {data.amarsoft > data.matched && (
            <p className="text-sm">
              {data.photographed ? <><b>الجرد مش كامل:</b> صوّرنا {data.matched} من {data.amarsoft} قطعة. الباقي يا نصوّروه، يا نعدّوه بقارئ الباركود من خانة «الجرد».</>
                : <><b>ما صوّرناش قطع هذا الفرع لسّه.</b> الجرد بالصور يبدا أول ما ترفع صور القطع بليبلاتها.</>}
            </p>
          )}

          {!!data.problems.length && (
            <Card className="p-3 space-y-3">
              <p className="font-bold">قطع في المحل وأمارسوفت يقول مش موجودة ({data.problems.length})</p>
              {groups.map(([k, list]) => (
                <div key={k} className="space-y-1.5">
                  <p className="text-sm"><span className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${TONE[REASONS[k].tone]}`}>{REASONS[k].label} · {list.length}</span></p>
                  <p className="text-[11px] text-muted-foreground"><b>الحل:</b> {REASONS[k].fix}</p>
                  <div className="divide-y">
                    {list.map((p) => (
                      <div key={p.tag} className="flex gap-2.5 py-2">
                        {p.img && (
                          <a href={getImageUrl(p.img.s) ?? undefined} target="_blank" rel="noreferrer" className="shrink-0">
                            <img src={getThumbUrl({ storage_path: p.img.s, thumb_path: p.img.t }) ?? undefined} alt={p.name} loading="lazy" className="size-16 rounded-md border object-cover" />
                          </a>
                        )}
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-sm"><b dir="ltr" className="tabular-nums">{p.tag}</b> · <Link to={`/products/${p.id}`} className="underline-offset-2 hover:underline">{p.name}</Link></p>
                          <p className="text-xs text-muted-foreground">{p.type_name ?? "—"} · عيار {p.karat ?? "—"} · {p.grams_in ?? "—"} جم</p>
                          <p className="text-xs">{why(p)}</p>
                          <Link to={`/check?tag=${p.tag}`} className="text-xs text-primary underline">التفاصيل</Link>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </Card>
          )}

          {!!data.types.length && (
            <Card className="p-3 space-y-1.5">
              <p className="font-bold">كم صوّرنا من كل نوع</p>
              {types.map((t) => (
                <div key={`${t.type}-${t.karat}`} className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)_auto] items-center gap-2 text-xs">
                  <span className="truncate">{t.type ?? "—"} {t.karat}</span>
                  <div className="h-2.5 overflow-hidden rounded-full bg-muted"><div className="h-full bg-primary" style={{ width: `${(t.photographed * 100) / t.n}%` }} /></div>
                  <span className="tabular-nums">{t.photographed} من {t.n}</span>
                </div>
              ))}
              {data.types.length > 8 && <button type="button" className="text-xs text-primary underline" onClick={() => setAllTypes(!allTypes)}>{allTypes ? "أقل" : `كل الأنواع (${data.types.length})`}</button>}
            </Card>
          )}

          <Card className="p-3 space-y-2">
            <p className="font-bold">حسابات أمارسوفت في الفرع (آخر 6 شهور)</p>
            <p className="text-[11px] text-muted-foreground">تصفير الوزن من غير فاتورة ما ينسجلش في أمارسوفت، فما نقدروش نعرفوا مين صفّر. مسح المستندات ينسجل.</p>
            <div className="divide-y">
              {[...data.accounts, ...data.lost_other.map((o) => ({ ...o, n: 0, deleted: 0 }))].map((a) => (
                <details key={a.acct} className="py-1.5 text-sm">
                  <summary className="cursor-pointer">
                    <b dir="ltr">{a.acct}</b>{a.person && ` · ${a.person}`} · {a.n} عملية · مسح {a.deleted} مستند إدخال
                    {!!a.lost.length && <span className="text-red-600 dark:text-red-400"> · {a.lost.length} قطعة ضاعت من أمارسوفت</span>}
                  </summary>
                  {a.lost.length ? (
                    <ul className="mt-1 space-y-1 ps-4 text-xs">
                      {a.lost.map((l) => (
                        <li key={l.tag}>
                          <Link to={`/check?tag=${l.tag}`} dir="ltr" className="font-bold underline">{l.tag}</Link> · {l.type ?? "—"} · {l.grams ?? "—"} جم · انمسح {whenTripoli(l.at)}
                          {l.new && <span className="text-emerald-700 dark:text-emerald-300"> · انعادت برقم جديد <b dir="ltr">{l.new}</b></span>}
                        </li>
                      ))}
                    </ul>
                  ) : <p className="mt-1 ps-4 text-xs text-muted-foreground">ما فيش قطع ضاعت بسبب مسح من هذا الحساب.</p>}
                </details>
              ))}
            </div>
          </Card>
        </>)}
    </div>
  );
}

// «موجودة و No Stock»: قطع فيه دليل إنها في المحل (مسجّلة في التطبيق، ولا انمسحت في جرد، ولا موظف بلّغ عليها)،
// وأمارسوفت ما يبيعهاش في الفرع هذا — يطلع «No Stock Available». لكل قطعة: السبب من حركاتها في أمارسوفت، وشن يدير
// اللي يصلّحها في أمارسوفت. البيانات من stock_nostock_present().
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { sb, branchLabel, formatTripoli } from "@/lib/amarsoft";
import { getThumbUrl } from "@/lib/constants";
import { TONE, moveLabel, whenTripoli, machineLabel, NOTE_STATUS } from "@/lib/stockIssues";

type Item = {
  tag: string; br: string | null; reason: Why; live: string[] | null;
  product_id: string | null; name: string | null; img: { s: string; t: string | null } | null; app_marked_sold: boolean | null;
  scanned_at: string | null; reported_at: string | null; reports: number | null; reported_by: string | null; report_note: string | null;
  type_name: string | null; karat: string | null; grams_in: number | null; received_on: string | null;
  mv_last_type: string | null; mv_last_no: string | null; mv_last_on: string | null;
  sale: { no: string; branch: string; at: string } | null; entry_del: { at: string; machine: string | null } | null;
  note_status: string | null; note_text: string | null;
  twins: Twin[] | null;
};
type Twin = { tag: string; br: string; type_name: string | null; received_on: string | null; grams_in: number; in_app: boolean };
type Why = "entry_deleted" | "sold" | "transferred" | "elsewhere" | "zeroed" | "unknown_tag";

const WHY: Record<Why, { label: string; tone: "red" | "amber" | "slate"; fix: string }> = {
  entry_deleted: { label: "مستند إدخالها انمسح", tone: "red",
    fix: "في أمارسوفت: رجّع إدخال القطعة بنفس الباركود والوزن. ما تنمسحش مستندات الإدخال — لو فيه غلط، عدّل المستند." },
  sold: { label: "مسجّلة مبيوعة في فاتورة", tone: "red",
    fix: "لو الزبون رجّعها: سجّل فاتورة رجوع. لو الفاتورة غلط ولا الليبل متبدّل: صلّحها في أمارسوفت. ما تبيعش برقم قطعة ثانية." },
  transferred: { label: "تحوّلت لفرع وما تستلمتش", tone: "amber",
    fix: "في أمارسوفت: الفرع اللي جات له يعمل استلام للتحويل، ولو ما مشتش: الغي التحويل." },
  elsewhere: { label: "أمارسوفت يحسبها في فرع ثاني", tone: "amber",
    fix: "في أمارسوفت: اعمل تحويل من الفرع اللي يحسبها فيه للفرع اللي هي فيه فعلاً، وبعدها تتباع عادي." },
  zeroed: { label: "رصيدها صفر بلا سبب واضح", tone: "amber",
    fix: "في أمارسوفت: تسوية مخزون ترجّع القطعة، ولا شيّك على حركاتها مع المسؤول." },
  unknown_tag: { label: "الرقم مش موجود في أمارسوفت", tone: "slate",
    fix: "تأكد من الرقم على الليبل. لو صحيح: القطعة لازم تدخل في أمارسوفت قبل البيع." },
};
const ORDER: Why[] = ["entry_deleted", "sold", "transferred", "elsewhere", "zeroed", "unknown_tag"];
const BRANCHES = ["01", "02", "03", "05"];

function Evidence({ it }: { it: Item }) {
  const bits: string[] = [];
  if (it.product_id) bits.push(it.app_marked_sold ? "مسجّلة في التطبيق (التطبيق علّمها مباعة لما أمارسوفت شالها، بلا فاتورة)" : "مسجّلة في التطبيق");
  if (it.scanned_at) bits.push(`انمسحت في جرد ${whenTripoli(it.scanned_at)}`);
  if (it.reports) bits.push(`بلاغ${it.reports > 1 ? ` (${it.reports})` : ""} من ${it.reported_by ?? "موظف"} ${whenTripoli(it.reported_at)}`);
  return <p className="text-[11px] text-muted-foreground">الدليل إنها في المحل: {bits.join(" · ")}</p>;
}

// قطع مازالت في المخزون بنفس الوزن والعيار. للقطعة «المبيوعة»: بس اللي دخلت قبل البيع — الأرجح هي اللي انباعت فعلاً.
function Twins({ it }: { it: Item }) {
  if (it.reason !== "sold") return null;
  const soldOn = it.sale?.at?.slice(0, 10);
  const list = (it.twins ?? []).filter((t) => !soldOn || !t.received_on || t.received_on <= soldOn);
  if (!list.length) return null;
  return (
    <div className="rounded border border-amber-500/40 bg-amber-500/10 px-2 py-1.5 text-xs">
      <p className="font-bold">الأرجح الليبل متبدّل — نفس الوزن ومازالت في المخزون:</p>
      {list.map((t) => (
        <p key={t.tag}>
          <Link to={`/stock?tab=check&tag=${t.tag}`} dir="ltr" className="font-bold tabular-nums underline">{t.tag}</Link>
          {" "}· {branchLabel(t.br)} · {t.type_name ?? "—"} · {t.grams_in} جم{t.in_app ? " · مسجّلة في التطبيق" : " · مش مصوّرة في التطبيق"}
        </p>
      ))}
      <p className="mt-1">دوّر عليها في المحل. لو مش موجودة، هي اللي خرجت مع الزبون: صلّح الفاتورة {it.sale?.no} في أمارسوفت على الكود هذا، وهكي القطعتين يتصلحوا.</p>
    </div>
  );
}

function WhyLine({ it }: { it: Item }) {
  switch (it.reason) {
    case "entry_deleted": return <>انمسح مستند إدخالها (TSF {Number(it.tag.slice(2))}) {whenTripoli(it.entry_del?.at)} من {machineLabel(it.entry_del?.machine)}.</>;
    case "sold": return <>تباعت في فاتورة {it.sale?.no}{it.sale?.branch ? ` (${branchLabel(it.sale.branch)})` : ""} يوم {it.sale?.at?.slice(0, 10)}، والفاتورة مازالت موجودة.</>;
    case "transferred": return <>آخر حركة: {moveLabel(it.mv_last_type, it.mv_last_no, it.mv_last_on)} — وما فيش استلام في أي فرع.</>;
    case "elsewhere": return <>أمارسوفت يحسبها في {(it.live ?? []).map(branchLabel).join("، ")}، وهي في {branchLabel(it.br ?? "")}.</>;
    case "zeroed": return <>آخر حركة: {moveLabel(it.mv_last_type, it.mv_last_no, it.mv_last_on)}.</>;
    default: return <>الباركود {it.tag} ما لقيناه في أمارسوفت.</>;
  }
}

export default function NoStockPresent() {
  const [branch, setBranch] = useState("all");
  const [why, setWhy] = useState<Why | "all">("all");
  const { data, isLoading, error } = useQuery({
    queryKey: ["stock-nostock-present"],
    queryFn: async () => {
      const { data, error } = await sb.rpc("stock_nostock_present");
      if (error) throw error;
      return data as { synced_at: string | null; items: Item[] };
    },
  });
  const inBranch = useMemo(() => (data?.items ?? []).filter((x) => branch === "all" || x.br === branch), [data, branch]);
  const list = inBranch.filter((x) => why === "all" || x.reason === why);
  const counts = useMemo(() => Object.fromEntries(ORDER.map((w) => [w, inBranch.filter((x) => x.reason === w).length])), [inBranch]);

  if (isLoading) return <div className="flex justify-center py-12"><Loader2 className="size-6 animate-spin text-primary" /></div>;
  if (error) return <Card className="p-4 text-sm text-destructive">ما قدرناش نجيبو القائمة: {(error as Error).message}</Card>;

  return (
    <div className="mx-auto max-w-2xl space-y-3">
      <Card className="space-y-1 p-3">
        <p className="text-2xl font-black">{inBranch.length}</p>
        <p className="text-sm">قطعة في المحل وأمارسوفت يقول «No Stock Available»</p>
        <p className="text-[11px] text-muted-foreground">
          في المحل = مسجّلة في التطبيق، ولا انمسحت في جرد بالباركود، ولا موظف بلّغ إنها ما تتباعش (آخر 90 يوم).
          «No Stock» = ما عندهاش رصيد في الفرع هذا حسب حركاتها في أمارسوفت. آخر تحديث: {formatTripoli(data?.synced_at)}.
        </p>
      </Card>

      <div className="flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
        <Button size="sm" className="h-8 shrink-0" variant={branch === "all" ? "default" : "outline"} onClick={() => setBranch("all")}>كل الفروع</Button>
        {BRANCHES.map((b) => <Button key={b} size="sm" className="h-8 shrink-0" variant={branch === b ? "default" : "outline"} onClick={() => setBranch(b)}>{branchLabel(b)}</Button>)}
      </div>
      <div className="flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
        <Button size="sm" className="h-7 shrink-0 text-xs" variant={why === "all" ? "default" : "outline"} onClick={() => setWhy("all")}>الكل ({inBranch.length})</Button>
        {ORDER.filter((w) => counts[w]).map((w) => (
          <Button key={w} size="sm" className="h-7 shrink-0 text-xs" variant={why === w ? "default" : "outline"} onClick={() => setWhy(w)}>{WHY[w].label} ({counts[w]})</Button>
        ))}
      </div>

      {!list.length ? <Card className="p-6 text-center text-sm text-muted-foreground">ما فيش — كل القطع اللي في المحل تتباع عادي في أمارسوفت.</Card> : (
        <div className="space-y-2">
          {list.map((it) => (
            <Card key={it.tag} className="space-y-1.5 p-3">
              <div className="flex items-start gap-3">
                {it.img && <img src={getThumbUrl({ storage_path: it.img.s, thumb_path: it.img.t }) ?? undefined} alt={it.name ?? it.tag} loading="lazy" className="size-16 shrink-0 rounded-md border object-cover" />}
                <div className="min-w-0 flex-1">
                  <p className="font-bold">
                    <Link to={`/stock?tab=check&tag=${it.tag}`} dir="ltr" className="tabular-nums underline-offset-2 hover:underline">{it.tag}</Link>
                    {it.name && <span className="font-normal"> · {it.product_id ? <Link to={`/products/${it.product_id}`} className="hover:underline">{it.name}</Link> : it.name}</span>}
                  </p>
                  <p className="text-xs text-muted-foreground">{it.br ? branchLabel(it.br) : "—"} · {it.type_name ?? "—"} · عيار {it.karat ?? "—"} · {it.grams_in ?? "—"} جم</p>
                </div>
              </div>
              <div className={`rounded border px-2 py-1.5 text-xs ${TONE[WHY[it.reason].tone]}`}>
                <p className="font-bold">{WHY[it.reason].label}</p>
                <p><WhyLine it={it} /></p>
                <p className="mt-1"><b>الحل:</b> {WHY[it.reason].fix}</p>
              </div>
              <Twins it={it} />
              <Evidence it={it} />
              {it.report_note && <p className="text-[11px] text-muted-foreground">البلاغ: «{it.report_note}»</p>}
              {it.note_status && <p className="text-[11px] font-semibold">{NOTE_STATUS[it.note_status] ?? it.note_status}{it.note_text ? ` — ${it.note_text}` : ""}</p>}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

// القطع اللي رصيدها صفر في أمارسوفت وما انباعتش: عددها ووزنها وحدهم جنب مجموع المخزون، والضغط يفتح القطع.
import { useState } from "react";
import { ChevronLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { branchLabel, formatGrams } from "@/lib/amarsoft";
import { sumUncertain, UNCERTAIN_LABEL, useUncertainStock } from "@/lib/stockPresence";

const PAGE = 50;

export default function UncertainStock({ branch, supplier }: { branch?: string; supplier?: string }) {
  const { data, error } = useUncertainStock();
  const [shown, setShown] = useState(PAGE);
  if (error) return <p className="text-xs text-destructive">ما قدرناش نجيبو القطع اللي {UNCERTAIN_LABEL}.</p>;
  const rows = (data ?? []).filter((r) => (!branch || r.branch_code === branch) && (!supplier || r.supplier_code === supplier));
  if (!rows.length) return null;
  const t = sumUncertain(rows);
  return (
    <details className="group rounded-xl border border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100" data-testid="uncertain-stock">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 p-3 text-sm [&::-webkit-details-marker]:hidden">
        <span>
          <b className="block">{UNCERTAIN_LABEL}: {t.pieces.toLocaleString("en-US")} قطعة · {formatGrams(t.grams)}</b>
          <span className="text-xs">مش محسوبة في مجموع المخزون</span>
        </span>
        <ChevronLeft className="size-4 shrink-0 transition-transform group-open:-rotate-90" />
      </summary>
      <div className="space-y-2 px-3 pb-3 text-sm">
        <p className="text-xs">
          أمارسوفت يقول رصيدها صفر، وما عندهاش بيع. يمكن مازالت في المحل، ويمكن رجعت للمورّد: شيّك عليها في المحل.
          {t.entryDeleted > 0 && ` منها ${t.entryDeleted} انمسح مستند إدخالها (غالباً انعادت برقم جديد).`}
        </p>
        <div className="divide-y divide-amber-200 dark:divide-amber-900">
          {rows.slice(0, shown).map((r) => (
            <div key={`${r.branch_code}-${r.tag}`} className="flex items-start justify-between gap-2 py-2">
              <div className="min-w-0">
                <div className="font-bold"><span dir="ltr">{r.tag}</span> · {r.type_name ?? "—"}{r.karat ? ` · عيار ${r.karat}` : ""}</div>
                <div className="text-xs">
                  {branchLabel(r.branch_code)} · دخلت {r.received_on ?? "—"} · {r.supplier_name ?? "بلا مورّد"}
                  {r.entry_deleted && " · مستند إدخالها انمسح"}
                </div>
              </div>
              <span className="shrink-0 font-bold tabular-nums">{formatGrams(r.grams)}</span>
            </div>
          ))}
        </div>
        {rows.length > shown && (
          <Button variant="outline" className="w-full" onClick={() => setShown(shown + PAGE)}>كمّل القايمة ({rows.length - shown})</Button>
        )}
      </div>
    </details>
  );
}

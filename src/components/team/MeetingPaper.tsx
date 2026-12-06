// ورق الاجتماع: الغلاف (في الطباعة بس)، «قبل الاجتماع — تصليحات»، و«كيف تنحسب كل نقطة» بأمثلة من أرقام الشهر.
// الحسبة في lib/meetingPaper.ts — هنا العرض بس.
import { useState } from "react";
import { ChevronDown, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { FixItem, HowItem } from "@/lib/meetingPaper";

/** زر الطباعة: يطلّع الورق كامل (A4 بالعرض) — ولا «حفظ PDF» من نافذة الطباعة. */
export function PrintButton({ disabled }: { disabled?: boolean }) {
  return (
    <Button size="sm" variant="outline" className="print:hidden" disabled={disabled} onClick={() => window.print()}>
      <Printer className="ml-1 size-4" />اطبع ورق الاجتماع / PDF
    </Button>
  );
}

/** الغلاف: يبان في الورق بس. */
export function PrintCover({ label, printedAt }: { label: string; printedAt: string }) {
  return (
    <div className="hidden space-y-1 border-b-2 border-black pb-2 print:block">
      <h1 className="text-2xl font-black">ورق الاجتماع — {label}</h1>
      <p className="text-xs">انطبع {printedAt} · الأرقام من أمارسوفت والواتساب والتقييم — كل الأعداد للشهر هذا بس.</p>
      <p className="text-xs">
        فيه: تصليحات قبل الاجتماع · كيف تنحسب كل نقطة (بأمثلة من الشهر) · الجوايز والفلوس وكشف الصرف · كل واحد وشن دار ·
        شن ناقص اللي ما ربحوش · جداول الفروع والزباين والموظفين والمشرفين.
      </p>
    </div>
  );
}

const TONE: Record<FixItem["tone"], { cls: string; icon: string }> = {
  red: { cls: "border-red-300 bg-red-50/70 dark:border-red-900 dark:bg-red-950/20", icon: "⛔" },
  amber: { cls: "border-amber-300 bg-amber-50/70 dark:border-amber-900 dark:bg-amber-950/20", icon: "⚠️" },
  info: { cls: "bg-card", icon: "ℹ️" },
};

/** «قبل الاجتماع — تصليحات»: الأحمر يتصلّح قبل ما تعلن، الأصفر يبي مراجعة، والباقي للعلم. */
export function FixCard({ items }: { items: FixItem[] }) {
  return (
    <Card className="min-w-0 space-y-2 p-3 print:border-black print:shadow-none">
      <h3 className="text-lg font-bold">🛠️ قبل الاجتماع — تصليحات وملاحظات</h3>
      {!items.length ? <p className="text-sm">✓ ما فيش حاجة تبي تصليح — الأرقام جاهزة.</p> : (
        <>
          <p className="text-xs text-muted-foreground">⛔ = تتصلّح قبل ما تعلن الجوايز · ⚠️ = تبي مراجعة (ممكن تبدّل الأرقام) · ℹ️ = للعلم.</p>
          <div className="grid grid-cols-1 gap-2 lg:grid-cols-2 print:grid-cols-2">
            {items.map((x) => (
              <div key={x.title} className={`min-w-0 space-y-0.5 rounded-lg border p-2 text-sm print:break-inside-avoid ${TONE[x.tone].cls}`}>
                <p className="font-bold">{TONE[x.tone].icon} {x.title}</p>
                {x.lines.map((l) => <p key={l} className="text-xs leading-relaxed">{l}</p>)}
              </div>
            ))}
          </div>
        </>
      )}
    </Card>
  );
}

/** «كيف تنحسب»: مقفول في الشاشة (ينفتح بضغطة)، ومفتوح دايماً في الورق. */
export function HowCard({ items }: { items: HowItem[] }) {
  const [open, setOpen] = useState(false);
  return (
    <Card className="min-w-0 space-y-2 p-3 print:break-before-page print:border-black print:shadow-none">
      <button type="button" className="flex w-full items-center justify-between gap-2 text-right" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <h3 className="text-lg font-bold">📖 كيف تنحسب كل نقطة — بأمثلة من أرقام الشهر</h3>
        <ChevronDown className={`size-5 shrink-0 transition-transform print:hidden ${open ? "rotate-180" : ""}`} />
      </button>
      <div className={`${open ? "" : "hidden"} space-y-2 print:block`}>
        <p className="text-xs text-muted-foreground">الأمثلة مش مكتوبة باليد: تتحسب من أرقام الشهر نفسه (الأحسن والأقل في كل نقطة) — فهي نفس اللي في الجداول تحت بالضبط.</p>
        <div className="grid grid-cols-1 gap-2 lg:grid-cols-2 print:grid-cols-2">
          {items.map((x) => (
            <div key={x.title} className="min-w-0 space-y-1 rounded-lg border p-2 print:break-inside-avoid">
              <p className="font-bold">{x.title}</p>
              <p className="text-xs leading-relaxed">{x.what}</p>
              {x.examples.map((e) => <p key={e} className="text-xs leading-relaxed text-emerald-800 dark:text-emerald-300">• مثال: {e}</p>)}
            </div>
          ))}
        </div>
      </div>
    </Card>
  );
}

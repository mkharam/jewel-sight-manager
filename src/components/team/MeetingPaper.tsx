// ورق الاجتماع: الغلاف (في الطباعة بس)، «قبل الاجتماع — تصليحات»، و«كيف تنحسب كل نقطة» بأمثلة من أرقام الشهر.
// الحسبة في lib/meetingPaper.ts — هنا العرض بس.
import { useEffect, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Download, ExternalLink, FileText, Loader2, Printer, Share2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { FixItem, HowItem } from "@/lib/meetingPaper";

/** التطبيق مفتوح من الشاشة الرئيسية (الآيفون هنا ما يطبعش بـ window.print). */
const standalone = () => {
  try { return window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true; }
  catch { return false; }
};

type PdfState = { step: "idle" } | { step: "busy"; text: string } | { step: "ready"; file: File; url: string } | { step: "error"; text: string };

/**
 * أزرار الورق: «اطبع» (الكمبيوتر — نافذة الطباعة) و«PDF» (التليفون: يتجهّز الملف في التليفون نفسه،
 * وبعدها شارك ← اطبع / احفظ في الملفات / واتساب). الآيفون يبي ضغطة ثانية للمشاركة بعد ما يجهز الملف.
 */
export function PaperButtons({ disabled, root, fileName }: { disabled?: boolean; root: RefObject<HTMLElement>; fileName: string }) {
  const [st, setSt] = useState<PdfState>({ step: "idle" });
  useEffect(() => () => { if (st.step === "ready") URL.revokeObjectURL(st.url); }, [st]);
  const make = async () => {
    const el = root.current;
    if (!el) return;
    setSt({ step: "busy", text: "يجهّز الورق…" });
    el.classList.add("paper-mode");
    try {
      const { buildPaperPdf } = await import("@/lib/paperPdf");
      const file = await buildPaperPdf(el, fileName, (text) => setSt({ step: "busy", text }));
      setSt({ step: "ready", file, url: URL.createObjectURL(file) });
    } catch (e) {
      setSt({ step: "error", text: e instanceof Error ? e.message : String(e) });
    } finally {
      el.classList.remove("paper-mode");
    }
  };
  const canShare = st.step === "ready" && typeof navigator.canShare === "function" && navigator.canShare({ files: [st.file] });
  const share = async () => {
    if (st.step !== "ready") return;
    try { await navigator.share({ files: [st.file], title: st.file.name }); } catch { /* سكّر نافذة المشاركة */ }
  };
  return (
    <>
      {!standalone() && (
        <Button size="sm" variant="outline" className="print:hidden" disabled={disabled} onClick={() => window.print()}>
          <Printer className="ml-1 size-4" />اطبع (كمبيوتر)
        </Button>
      )}
      <Button size="sm" variant="outline" className="print:hidden" disabled={disabled || st.step === "busy"} onClick={() => void make()}>
        <FileText className="ml-1 size-4" />ورق الاجتماع PDF
      </Button>
      {st.step !== "idle" && createPortal(
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4" dir="rtl">
          <div className="w-full max-w-sm space-y-3 rounded-2xl bg-card p-4 text-card-foreground shadow-xl">
            {st.step === "busy" && <p className="flex items-center gap-2 text-sm font-semibold"><Loader2 className="size-5 animate-spin text-primary" />{st.text}</p>}
            {st.step === "error" && <p className="text-sm text-red-700">ما قدرش يجهّز الملف: {st.text}</p>}
            {st.step === "ready" && (
              <>
                <p className="text-sm font-bold">✓ الورق جاهز</p>
                <p className="text-xs text-muted-foreground">«شارك» يفتح قائمة التليفون: فيها «طباعة» و«حفظ في الملفات» وواتساب.</p>
                <div className="flex flex-wrap gap-2">
                  {canShare && <Button size="sm" onClick={() => void share()}><Share2 className="ml-1 size-4" />شارك / اطبع</Button>}
                  <Button size="sm" variant="outline" asChild><a href={st.url} download={st.file.name}><Download className="ml-1 size-4" />نزّل</a></Button>
                  <Button size="sm" variant="outline" asChild><a href={st.url} target="_blank" rel="noreferrer"><ExternalLink className="ml-1 size-4" />افتح</a></Button>
                </div>
              </>
            )}
            {st.step !== "busy" && (
              <Button size="sm" variant="ghost" className="w-full" onClick={() => setSt({ step: "idle" })}><X className="ml-1 size-4" />سكّر</Button>
            )}
          </div>
        </div>,
        document.body,
      )}
    </>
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

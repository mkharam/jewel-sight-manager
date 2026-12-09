// اختيار الشهر: سطر واحد — «› نوفمبر 2026 ‹» (السهم يجيب الشهر اللي قبل ولا اللي بعد بضغطة)، والضغط على اسم
// الشهر يفتح الشبكة: أزرار السنين (من أول بيانات أمارسوفت 2025 لليوم) وتحتها شهور السنة. باش ما ياخذش نص الشاشة
// في التليفون. allowYear: زر «سنة كاملة» للصفحات اللي تعرف تحسب سنة.
import { useEffect, useState } from "react";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DATA_START_MONTH, isMonthPeriod, isYearPeriod, prevMonth, tripoliToday, type Period } from "@/lib/amarsoft";

const SHORT = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
const nextMonth = (ym: string) => {
  const [y, m] = ym.split("-").map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
};

export default function MonthPicker({ value, onChange, allowYear = false }: { value: Period | string; onChange: (p: Period) => void; n?: number; allowYear?: boolean }) {
  const cur = tripoliToday().slice(0, 7);
  const v = String(value);
  const selYear = isMonthPeriod(v) ? v.slice(2, 6) : isYearPeriod(v) ? v.slice(2, 6) : null;
  const [year, setYear] = useState(selYear ?? cur.slice(0, 4));
  const [open, setOpen] = useState(false);
  useEffect(() => { if (selYear) setYear(selYear); }, [selYear]);
  const years: string[] = [];
  for (let y = Number(cur.slice(0, 4)); y >= Number(DATA_START_MONTH.slice(0, 4)); y--) years.push(String(y));

  // الشهر المختار («month» = الشهر هذا). سنة كاملة ولا فترة ثانية (اليوم، الأسبوع…): ما فيش شهر، والأسهم تقف.
  const ym = isMonthPeriod(v) ? v.slice(2) : v === "month" ? cur : null;
  const label = ym ? `${SHORT[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}` : isYearPeriod(v) ? `سنة ${v.slice(2)} كاملة` : "اختار شهر";
  const older = ym && prevMonth(ym) >= DATA_START_MONTH ? prevMonth(ym) : null;
  const newer = ym && nextMonth(ym) <= cur ? nextMonth(ym) : null;
  const pick = (p: Period) => { onChange(p); setOpen(false); };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-1.5">
        <Button size="sm" variant="outline" className="h-8 w-8 p-0" disabled={!older} onClick={() => older && pick(`m:${older}`)} aria-label="الشهر اللي قبل">
          <ChevronRight className="size-4" />
        </Button>
        <Button size="sm" variant={open ? "secondary" : "outline"} className="h-8 gap-1.5 px-3 font-bold" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          <CalendarDays className="size-4" />
          {label}
          <ChevronDown className={`size-3.5 transition-transform ${open ? "rotate-180" : ""}`} />
        </Button>
        <Button size="sm" variant="outline" className="h-8 w-8 p-0" disabled={!newer} onClick={() => newer && pick(`m:${newer}`)} aria-label="الشهر اللي بعد">
          <ChevronLeft className="size-4" />
        </Button>
      </div>
      {open && (
        <div className="space-y-1.5 rounded-lg border bg-card p-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {years.map((y) => (
              <Button key={y} size="sm" variant={year === y ? "secondary" : "ghost"} className={`h-7 px-3 text-xs font-bold ${year === y ? "ring-1 ring-primary/50" : ""}`} onClick={() => setYear(y)}>
                {y}
              </Button>
            ))}
            {allowYear && (
              <Button size="sm" variant={v === `y:${year}` ? "default" : "outline"} className="h-7 px-3 text-xs" onClick={() => pick(`y:${year}`)}>
                سنة {year} كاملة
              </Button>
            )}
          </div>
          <div className="grid grid-cols-4 gap-1 sm:grid-cols-6 xl:grid-cols-12">
            {SHORT.map((name, i) => {
              const m = `${year}-${String(i + 1).padStart(2, "0")}`;
              const off = m > cur || m < DATA_START_MONTH;
              const on = ym === m;
              return (
                <Button key={m} size="sm" disabled={off} variant={on ? "default" : "outline"} className="h-7 px-1 text-xs" onClick={() => pick(`m:${m}`)}>
                  {name}
                </Button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

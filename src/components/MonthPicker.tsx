// اختيار الشهر: أزرار السنين (من أول بيانات أمارسوفت 2025 لليوم)، وتحتها شهور السنة المختارة في شبكة —
// كل الشهور باينة مرة وحدة (بلا تمرير). allowYear: زر «سنة كاملة» للصفحات اللي تعرف تحسب سنة.
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { DATA_START_MONTH, isMonthPeriod, isYearPeriod, tripoliToday, type Period } from "@/lib/amarsoft";

const SHORT = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];

export default function MonthPicker({ value, onChange, allowYear = false }: { value: Period | string; onChange: (p: Period) => void; n?: number; allowYear?: boolean }) {
  const cur = tripoliToday().slice(0, 7);
  const v = String(value);
  const selYear = isMonthPeriod(v) ? v.slice(2, 6) : isYearPeriod(v) ? v.slice(2, 6) : null;
  const [year, setYear] = useState(selYear ?? cur.slice(0, 4));
  useEffect(() => { if (selYear) setYear(selYear); }, [selYear]);
  const years: string[] = [];
  for (let y = Number(cur.slice(0, 4)); y >= Number(DATA_START_MONTH.slice(0, 4)); y--) years.push(String(y));

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        {years.map((y) => (
          <Button key={y} size="sm" variant={year === y ? "secondary" : "ghost"} className={`h-7 px-3 text-xs font-bold ${year === y ? "ring-1 ring-primary/50" : ""}`} onClick={() => setYear(y)}>
            {y}
          </Button>
        ))}
        {allowYear && (
          <Button size="sm" variant={v === `y:${year}` ? "default" : "outline"} className="h-7 px-3 text-xs" onClick={() => onChange(`y:${year}`)}>
            سنة {year} كاملة
          </Button>
        )}
      </div>
      <div className="grid grid-cols-4 gap-1 sm:grid-cols-6 xl:grid-cols-12">
        {SHORT.map((name, i) => {
          const ym = `${year}-${String(i + 1).padStart(2, "0")}`;
          const off = ym > cur || ym < DATA_START_MONTH;
          const on = v === `m:${ym}`;
          return (
            <Button key={ym} size="sm" disabled={off} variant={on ? "default" : "outline"} className="h-7 px-1 text-xs" onClick={() => onChange(`m:${ym}`)}>
              {name}
            </Button>
          );
        })}
      </div>
    </div>
  );
}

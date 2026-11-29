// صف أزرار «الشهور»: يختار شهر بعينه (آخر 12 شهر) — تحت أزرار الفترة في كل صفحات المتابعة.
import { Button } from "@/components/ui/button";
import { isMonthPeriod, monthName, recentMonths, type Period } from "@/lib/amarsoft";

export default function MonthPicker({ value, onChange, n = 12 }: { value: Period | string; onChange: (p: Period) => void; n?: number }) {
  const months = recentMonths(n);
  return (
    <div className="flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
      {months.map((m) => {
        const on = isMonthPeriod(String(value)) && String(value).slice(2) === m;
        return (
          <Button key={m} size="sm" variant={on ? "default" : "outline"} className="h-7 shrink-0 px-2.5 text-xs" onClick={() => onChange(`m:${m}`)}>
            {monthName(m)}
          </Button>
        );
      })}
    </div>
  );
}

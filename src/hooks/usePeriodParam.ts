// الشهر في الرابط (?period=m:2026-11): كل أجزاء الصفحة — الخانات و«تفاصيل أكثر» — تمشي على نفس الشهر،
// تختاره مرة وحدة، ويقعد وقت ما تبدّل خانة (PageTabs تخلّيه). بلا period في الرابط: الافتراضي اللي تعطيه
// الصفحة (PeriodDefault — زي «الموظفين»: الشهر اللي يتقيّم)، ولا الافتراضي متاع الجزء نفسه.
import { createContext, useCallback, useContext } from "react";
import { useSearchParams } from "react-router-dom";
import { DATA_START_MONTH, prevMonth, tripoliToday } from "@/lib/amarsoft";

/** الشهر اللي يتقيّم: الشهر اللي فات لين يوم 10، وبعدها الشهر هذا. */
export function reviewMonth(): `m:${string}` {
  const t = tripoliToday();
  return `m:${Number(t.slice(8, 10)) <= 10 ? prevMonth(t.slice(0, 7)) : t.slice(0, 7)}`;
}

const PeriodDefault = createContext<string | null>(null);
/** افتراضي الشهر لصفحة كاملة (كل الأجزاء اللي فيها تبدا عليه). */
export const PeriodDefaultProvider = PeriodDefault.Provider;

type Opts = { allowYear?: boolean; /** مفاتيح ثانية يعرفها الجزء (today، week…). */ keys?: readonly string[] };

function valid(p: string | null, { allowYear, keys }: Opts): boolean {
  if (!p) return false;
  if (/^m:\d{4}-\d{2}$/.test(p)) return p.slice(2) >= DATA_START_MONTH && p.slice(2) <= tripoliToday().slice(0, 7);
  if (/^y:\d{4}$/.test(p)) return !!allowYear;
  return !!keys?.includes(p);
}

/** زي useState للفترة، لكن في الرابط ومشتركة بين أجزاء الصفحة. */
export function usePeriodParam<T extends string>(fallback: T | (() => T), opts: Opts = {}): [T, (p: T) => void] {
  const [params, setParams] = useSearchParams();
  const pageDefault = useContext(PeriodDefault);
  const raw = params.get("period");
  const value = (valid(raw, opts) ? raw
    : valid(pageDefault, opts) ? pageDefault
    : typeof fallback === "function" ? (fallback as () => T)() : fallback) as T;
  const set = useCallback((p: T) => setParams((prev) => {
    const n = new URLSearchParams(prev);
    n.set("period", p);
    return n;
  }, { replace: true }), [setParams]);
  return [value, set];
}

// جدول يترتّب بأي عمود (ضغطة على العنوان، ولا «رتّب حسب»)، ويجي على قد الشاشة في التليفون واللابتوب.
import { useState, type ReactNode } from "react";

export type Col<T> = {
  key: string; label: string;
  /** قيمة الفرز (null دايماً آخر القائمة). */
  sort: (r: T) => number | string | null;
  render: (r: T) => ReactNode;
  /** الأصغر أحسن (الوقت): أول ضغطة ترتّب من الصغير. */
  asc?: boolean;
  /** عمود الاسم: أعرض، ومحاذاة يمين. */
  name?: boolean;
  /** يختفي في التليفون (يبان من الشاشة المتوسطة وفوق) — للأعمدة الإضافية. */
  wide?: boolean;
};
/**
 * جدول يترتّب: اضغط على أي عمود (مرة ثانية يقلب الترتيب)، ولا اختار من «رتّب حسب».
 * يجي على قد الشاشة في التليفون واللابتوب: بلا عرض أدنى ولا تمرير، والعناوين تلتف.
 */
export default function SortTable<T>({ rows, cols, rowKey, initial, numbered, rowCls }: {
  rows: T[]; cols: Col<T>[]; rowKey: (r: T) => string; initial: string; numbered?: boolean; rowCls?: (r: T) => string;
}) {
  const [key, setKey] = useState(initial);
  const [dir, setDir] = useState<1 | -1>(() => (cols.find((c) => c.key === initial)?.asc ? 1 : -1));
  const pick = (k: string) => {
    const c = cols.find((x) => x.key === k)!;
    if (k === key) setDir((d) => (d === 1 ? -1 : 1));
    else { setKey(k); setDir(c.asc || c.name ? 1 : -1); }
  };
  const col = cols.find((c) => c.key === key) ?? cols[0];
  const sorted = [...rows].sort((a, b) => {
    const x = col.sort(a), y = col.sort(b);
    if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1;
    return (typeof x === "string" ? x.localeCompare(String(y), "ar") : x - (y as number)) * dir;
  });
  return (
    <div className="space-y-1.5">
      <label className="flex items-center gap-1.5 text-xs text-muted-foreground print:hidden">
        رتّب حسب
        <select value={key} onChange={(e) => pick(e.target.value)} className="h-8 rounded-md border border-input bg-background px-1 text-xs text-foreground">
          {cols.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
        </select>
        <button type="button" onClick={() => setDir((d) => (d === 1 ? -1 : 1))} className="h-8 rounded-md border px-2 text-xs text-foreground">
          {dir === 1 ? "↑ من الصغير" : "↓ من الكبير"}
        </button>
      </label>
      <table className="w-full table-fixed text-[11px] sm:text-sm">
        <thead>
          <tr className="text-[10px] text-muted-foreground sm:text-xs">
            {cols.map((c) => (
              <th key={c.key} className={`${c.wide ? "hidden md:table-cell " : ""}${c.name ? "w-[28%] text-right sm:w-[30%]" : "text-center"} px-0.5 py-1 align-bottom font-semibold leading-tight`}>
                <button type="button" onClick={() => pick(c.key)} className={`w-full ${c.name ? "text-right" : "text-center"} ${key === c.key ? "text-primary" : ""}`}>
                  {c.label}{key === c.key ? (dir === 1 ? " ↑" : " ↓") : ""}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r, i) => (
            <tr key={rowKey(r)} className={`border-t tabular-nums ${rowCls?.(r) ?? ""}`}>
              {cols.map((c) => (
                <td key={c.key} className={`${c.wide ? "hidden md:table-cell " : ""}${c.name ? "break-words text-right" : "text-center"} px-0.5 py-1.5`}>
                  {c.name && numbered ? <span className="text-[10px] text-muted-foreground">{i + 1}. </span> : null}{c.render(r)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

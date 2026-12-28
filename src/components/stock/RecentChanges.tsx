// «آخر التغييرات»: قبل ما تبحث في «شيّك قطعة» — القطع اللي صارلها حاجة مؤخراً (فاتورة انمسحت — وبالذات المسح بدل
// فاتورة رجوع — مستند إدخال انمسح، سطر فاتورة تبدّل ولا القطعة تشالت منها، رجوع، تبديل في المخزون، بلاغ).
// تضغط على قطعة تتشيّك طول بسجلها الكامل. من سجل مستندات أمارسوفت (من فبراير 2025).
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { sb, branchLabel } from "@/lib/amarsoft";
import { CHANGE_GROUPS, TONE, describeChange, whenTripoli, type ChangeGroup, type ChangeRow } from "@/lib/stockIssues";

const RANGES = [{ days: 7, label: "أسبوع" }, { days: 30, label: "شهر" }, { days: 90, label: "3 شهور" }, { days: 800, label: "من البداية" }] as const;
type Piece = { tag: string; type_name: string | null; karat: string | null; grams_in: number | null; in_stock: boolean; branch_code: string; mv_pcs: number | null };

export default function RecentChanges({ onPick }: { onPick: (tag: string) => void }) {
  const [days, setDays] = useState<number>(30);
  const [group, setGroup] = useState<ChangeGroup | "all">("all");
  const [branch, setBranch] = useState("all");
  const q = useQuery({
    queryKey: ["stock-recent-changes", days],
    queryFn: async () => {
      const { data, error } = await sb.rpc("stock_recent_changes", { p_days: days });
      if (error) throw error;
      const rows = (data ?? []) as ChangeRow[];
      // معلومات القطعة (نوعها ووزنها ووين هي توا) — دفعة وحدة.
      const tags = [...new Set(rows.map((r) => r.tag))].slice(0, 600);
      const pieces = new Map<string, Piece>();
      for (let i = 0; i < tags.length; i += 200) {
        const { data: st } = await sb.from("amarsoft_stock").select("tag, type_name, karat, grams_in, in_stock, branch_code, mv_pcs").in("tag", tags.slice(i, i + 200));
        // موجودة = زي ما شاشة البيع في أمارسوفت تشوفها (حركات القطعة)، مش رصيده المخزّن.
        for (const raw of (st ?? []) as Piece[]) { const p = { ...raw, in_stock: raw.mv_pcs != null ? raw.mv_pcs > 0 : raw.in_stock }; const cur = pieces.get(p.tag); if (!cur || (p.in_stock && !cur.in_stock)) pieces.set(p.tag, p); }
      }
      const machines = Object.fromEntries((((await sb.from("amarsoft_machines").select("machine, person")).data ?? []) as { machine: string; person: string }[]).map((m) => [m.machine, m.person]));
      return { rows, pieces, machines: machines as Record<string, string> };
    },
  });

  // قطعة وحدة بكل أحداثها — الأحدث أول.
  const items = useMemo(() => {
    const m = new Map<string, { tag: string; events: (ChangeRow & ReturnType<typeof describeChange>)[]; last: string }>();
    for (const r of q.data?.rows ?? []) {
      const e = { ...r, ...describeChange(r) };
      const x = m.get(r.tag) ?? { tag: r.tag, events: [], last: r.at };
      x.events.push(e); if (r.at > x.last) x.last = r.at;
      m.set(r.tag, x);
    }
    return [...m.values()].map((x) => ({ ...x, events: x.events.sort((a, b) => b.at.localeCompare(a.at)) })).sort((a, b) => b.last.localeCompare(a.last));
  }, [q.data]);
  const inGroup = (x: (typeof items)[number]) => group === "all" || x.events.some((e) => e.groups.includes(group));
  const inBranch = (x: (typeof items)[number]) => branch === "all" || x.events.some((e) => e.branch_code === branch) || q.data?.pieces.get(x.tag)?.branch_code === branch;
  const list = items.filter((x) => inGroup(x) && inBranch(x));
  const counts = useMemo(() => Object.fromEntries(CHANGE_GROUPS.map((g) => [g.key, items.filter((x) => inBranch(x) && (g.key === "all" || x.events.some((e) => e.groups.includes(g.key as ChangeGroup)))).length])),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items, branch]);
  const branches = useMemo(() => [...new Set((q.data?.rows ?? []).map((r) => r.branch_code).filter(Boolean))].sort() as string[], [q.data]);
  const who = (m: string | null) => { if (!m) return null; const k = m.split("#").pop()!.trim(); return q.data?.machines[k] ? `${k} (${q.data.machines[k]})` : k; };

  return (
    <Card className="p-3 space-y-2">
      <p className="font-bold">آخر التغييرات على القطع</p>
      <p className="text-[11px] text-muted-foreground">
        فواتير انمسحت (وبالذات <b>المسح بدل فاتورة رجوع</b>)، مستندات إدخال انمسحت، فواتير تعدّلت ولا قطعة تشالت منها، رجوع، تبديل في المخزون، وبلاغات.
        من سجل أمارسوفت من فبراير 2025. اضغط على قطعة تشوف سجلها كامل.
      </p>
      <div className="grid grid-cols-4 gap-1">
        {RANGES.map((r) => <Button key={r.days} size="sm" className="h-7 px-1 text-xs" variant={days === r.days ? "default" : "outline"} onClick={() => setDays(r.days)}>{r.label}</Button>)}
      </div>
      <div className="flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
        {CHANGE_GROUPS.map((g) => (
          <Button key={g.key} size="sm" className={`h-7 shrink-0 text-xs ${g.key === "return_by_delete" && group !== g.key ? "border-red-300 text-red-700" : ""}`}
            variant={group === g.key ? "default" : "outline"} onClick={() => setGroup(g.key)}>{g.label} ({counts[g.key] ?? 0})</Button>
        ))}
      </div>
      {branches.length > 1 && (
        <div className="flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
          <Button size="sm" className="h-7 shrink-0 text-xs" variant={branch === "all" ? "default" : "outline"} onClick={() => setBranch("all")}>كل الفروع</Button>
          {branches.map((b) => <Button key={b} size="sm" className="h-7 shrink-0 text-xs" variant={branch === b ? "default" : "outline"} onClick={() => setBranch(b)}>{branchLabel(b)}</Button>)}
        </div>
      )}

      {q.isLoading ? <div className="flex justify-center py-6"><Loader2 className="size-5 animate-spin text-primary" /></div>
        : q.error ? <p className="text-sm text-destructive">ما قدرناش نجيبو التغييرات.</p>
        : !list.length ? <p className="py-4 text-center text-sm text-muted-foreground">ما فيش تغييرات في الفترة هذي.</p> : (
        <div className="max-h-[70vh] divide-y overflow-y-auto rounded-lg border">
          {list.slice(0, 150).map((x) => {
            const p = q.data?.pieces.get(x.tag);
            const shown = group === "all" ? x.events : x.events.filter((e) => e.groups.includes(group));
            const top = shown[0];
            return (
              <button key={x.tag} type="button" onClick={() => onPick(x.tag)} className="block w-full p-2 text-right active:bg-muted">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-black tabular-nums" dir="ltr">{x.tag}</p>
                    <p className="truncate text-[11px] text-muted-foreground">
                      {p ? `${p.type_name ?? "—"} · عيار ${p.karat ?? "—"} · ${p.grams_in ?? "—"} جم · ${p.in_stock ? `موجودة في ${branchLabel(p.branch_code)}` : "مش في المخزون"}` : "—"}
                    </p>
                  </div>
                  <span className="shrink-0 text-[11px] text-muted-foreground">{whenTripoli(top.at)}</span>
                </div>
                <p className={`mt-1 rounded border px-2 py-1 text-xs font-semibold ${TONE[top.tone]}`}>{top.label}</p>
                {top.lines.slice(0, 2).map((l, i) => <p key={i} className="text-[11px] text-muted-foreground">{l}</p>)}
                <p className="text-[11px] text-muted-foreground">
                  {top.branch_code && branchLabel(top.branch_code)}{top.machine && ` · جهاز ${who(top.machine)}`}{shown.length > 1 && ` · +${shown.length - 1} حدث ثاني`}
                </p>
              </button>
            );
          })}
          {list.length > 150 && <p className="p-2 text-center text-xs text-muted-foreground">أول 150 — اختار مجموعة ولا فرع.</p>}
        </div>
      )}
    </Card>
  );
}

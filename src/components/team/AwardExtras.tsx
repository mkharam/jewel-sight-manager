// «برا الجوايز»: المحاسب والعمال — ياخذوا من برا الميزانية، وما يدخلوش في تقسيم جايزة الفرع
// (لو دخلوا ينقّصوا نصيب البياعين). الحسبة في awards.ts (extrasPay)، والقائمة في جدول award_extras.
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { sb } from "@/lib/amarsoft";
import type { AwardExtra } from "@/lib/awards";

const KEY = ["award_extras"];
type DbRow = { id: string; name: string; branch_code: string; mode: AwardExtra["mode"]; amount: number | string | null; sman: string | null; manager: boolean | null; period: string | null; reason: string | null };
const fmt = (v: number) => Math.round(v).toLocaleString("en-US");

export function useAwardExtras() {
  return useQuery({
    queryKey: KEY,
    queryFn: async (): Promise<AwardExtra[]> => {
      const { data, error } = await sb.from("award_extras").select("id, name, branch_code, mode, amount, sman, manager, period, reason")
        .eq("active", true).order("mode").order("name");
      if (error) throw error;
      return ((data ?? []) as DbRow[]).map((r) => ({
        id: r.id, name: r.name, code: r.branch_code, mode: r.mode, amount: r.amount == null ? null : Number(r.amount), sman: r.sman, manager: !!r.manager, period: r.period, reason: r.reason,
      }));
    },
    staleTime: 60_000,
  });
}

/** القائمة تتعدّل من الصفحة: الاسم، الفرع، متى ياخذ، وكم. وجنب كل واحد كم ياخذ الشهر هذا. */
export function AwardExtrasEditor({ extras, branches, totals }: {
  extras: AwardExtra[]; branches: { code: string; name: string }[]; totals: Map<string, number>;
}) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const run = async (p: PromiseLike<{ error: unknown }>) => {
    setBusy(true);
    const { error } = await p;
    setBusy(false);
    if (error) toast.error("ما تسجّلش — جرّب مرة ثانية");
    await qc.invalidateQueries({ queryKey: KEY });
  };
  const upd = (id: string, patch: Record<string, unknown>) => run(sb.from("award_extras").update(patch).eq("id", id));
  const add = () => run(sb.from("award_extras").insert({ name: "اسم جديد", branch_code: branches[0]?.code ?? "01", mode: "fixed", amount: 250 }));
  const del = (x: AwardExtra) => {
    if (window.confirm(`نشيل «${x.name}» من «برا الجوايز»؟`)) void run(sb.from("award_extras").update({ active: false }).eq("id", x.id));
  };

  return (
    <div className="space-y-2 rounded-xl border bg-card p-3">
      <h4 className="font-bold">👷 برا الجوايز — المحاسب والعمال</h4>
      <p className="text-[11px] leading-relaxed text-muted-foreground">
        ما يبيعوش، فما يدخلوش في تقسيم جايزة الفرع (لو دخلوا ينقّصوا نصيب البياعين). ياخذوا من <b>برا الميزانية</b>:
        «لما فرعه يربح» = نصيب بياع من فريق فرعه في كل جايزة فرع يربحها (أحسن فرع، أكثر فرع تطوّر) — ولا المبلغ لو كتبته؛
        «ثابت كل شهر» = نفس المبلغ كل شهر. «الشهر هذا بس» = مكافأة للي ما خذاش جايزة، ما تتعاودش.
      </p>
      {extras.map((x) => {
        const total = totals.get(x.id) ?? 0;
        return (
          <div key={`${x.id}|${x.name}|${x.amount}`} className="flex flex-wrap items-center gap-1.5 border-t pt-2">
            <Input defaultValue={x.name} className="h-8 w-44 min-w-0 flex-1 text-sm" aria-label="الاسم"
              onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== x.name) void upd(x.id, { name: v }); }} />
            <select value={x.code} className="h-8 rounded-md border bg-background px-1.5 text-xs" aria-label="الفرع"
              onChange={(e) => void upd(x.id, { branch_code: e.target.value })}>
              {branches.map((b) => <option key={b.code} value={b.code}>{b.name}</option>)}
            </select>
            {x.period ? <span className="rounded-md bg-muted px-2 py-1 text-xs">الشهر هذا بس</span> : <select value={x.mode} className="h-8 rounded-md border bg-background px-1.5 text-xs" aria-label="متى ياخذ"
              onChange={(e) => void upd(x.id, { mode: e.target.value, amount: e.target.value === "fixed" ? (x.amount ?? 250) : null })}>
              <option value="branch_win">لما فرعه يربح</option>
              <option value="fixed">ثابت كل شهر</option>
            </select>}
            <span className="flex items-center gap-1 text-xs">
              <Input type="number" inputMode="numeric" min={0} defaultValue={x.amount ?? ""} className="h-8 w-24 text-center tabular-nums"
                placeholder={x.mode === "branch_win" ? "نصيب بياع" : "0"} aria-label="المبلغ"
                onBlur={(e) => {
                  const raw = e.target.value.trim();
                  const v = raw === "" ? (x.mode === "fixed" ? 0 : null) : Math.max(0, Number(raw) || 0);
                  if (v !== x.amount) void upd(x.id, { amount: v });
                }} />
              د.ل
            </span>
            <span className={`min-w-16 text-xs font-bold tabular-nums ${total ? "text-emerald-700 dark:text-emerald-400" : "text-muted-foreground"}`}>
              {total ? `الشهر هذا ${fmt(total)}` : x.mode === "branch_win" ? "فرعه ما ربحش" : "—"}
            </span>
            <Button size="icon" variant="ghost" className="size-8 text-muted-foreground" disabled={busy} onClick={() => del(x)} aria-label={`نشيل ${x.name}`}>
              <Trash2 className="size-4" />
            </Button>
            {x.period && (
              <Input defaultValue={x.reason ?? ""} placeholder="السبب" aria-label="السبب" className="h-8 w-full text-xs"
                onBlur={(e) => { const v = e.target.value.trim(); if (v !== (x.reason ?? "")) void upd(x.id, { reason: v || null }); }} />
            )}
          </div>
        );
      })}
      <Button size="sm" variant="outline" disabled={busy} onClick={() => void add()}><Plus className="size-4" /> زيد واحد</Button>
    </div>
  );
}

// «المشاكل المفتوحة»: كل اللي يحتاج تدخّل في مكان واحد — مش فواتير وبضاعة بس: فرع ساكت في أمارسوفت، قطع مختفية،
// مسح فواتير بدل رجوع، تسجيل الزبائن، الديون، التقييم اليومي، إقفال الخزينة والمصروفات، الصيانة المتأخرة، التحويلات،
// مصادر الأسعار والولاء، والحسابات. كل بند يوديك للصفحة اللي تصلّحه منها. (ops_problems في قاعدة البيانات)
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, ChevronLeft, Info, Loader2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { sb } from "@/lib/amarsoft";
import { useAuth } from "@/hooks/useAuth";

/** المشرف ما يفتحش صفحات المدير العام (/team، /shops، /money) — الديون عنده في /debts، والباقي يبان بلا رابط. */
function linkFor(link: string, isAdmin: boolean): string | null {
  if (isAdmin) return link;
  if (link.startsWith("/money?tab=debts")) return "/debts";
  return /^\/(team|shops|money)(\b|\?|\/|$)/.test(link) ? null : link;
}

export type Problem = { key: string; level: "red" | "amber" | "info"; title: string; detail?: string; count?: number; link: string };
const ORDER = { red: 0, amber: 1, info: 2 } as const;
const STYLE = {
  red: { box: "border-red-300 bg-red-50 dark:border-red-900 dark:bg-red-950/40", icon: "text-red-600", label: "عاجل" },
  amber: { box: "border-amber-300 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/40", icon: "text-amber-600", label: "يحتاج متابعة" },
  info: { box: "border-border bg-card", icon: "text-muted-foreground", label: "للتحسين" },
} as const;

export function useProblems() {
  return useQuery({
    queryKey: ["ops-problems"],
    refetchInterval: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await sb.rpc("ops_problems");
      if (error) throw error;
      return ((data ?? []) as Problem[]).sort((a, b) => ORDER[a.level] - ORDER[b.level]);
    },
  });
}

export function ProblemRow({ p }: { p: Problem }) {
  const { roles } = useAuth();
  const s = STYLE[p.level];
  const Icon = p.level === "info" ? Info : AlertTriangle;
  const to = linkFor(p.link, roles.includes("admin"));
  const body = (
    <>
      <Icon className={`mt-0.5 size-4 shrink-0 ${s.icon}`} />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{p.title}</p>
        {p.detail && <p className="text-xs text-muted-foreground">{p.detail}</p>}
      </div>
      {to && <ChevronLeft className="mt-0.5 size-4 shrink-0 text-muted-foreground" />}
    </>
  );
  const cls = `flex items-start gap-2 rounded-xl border p-2.5 ${to ? "active:opacity-80" : ""} ${s.box}`;
  return to ? <Link to={to} className={cls}>{body}</Link> : <div className={cls}>{body}</div>;
}

export default function Problems() {
  const { data, isLoading, error } = useProblems();
  const groups = (["red", "amber", "info"] as const).map((lvl) => ({ lvl, items: (data ?? []).filter((p) => p.level === lvl) })).filter((g) => g.items.length);
  return (
    <div className="mx-auto max-w-2xl space-y-3">
      <div>
        <h1 className="text-xl font-bold">المشاكل المفتوحة</h1>
        <p className="text-xs text-muted-foreground">كل اللي يحتاج تدخّل في المحلات والموظفين والفلوس والبضاعة — يتحدّث كل 5 دقايق. اضغط على أي بند يوديك لمكان تصليحه.</p>
      </div>
      {isLoading ? <div className="flex justify-center py-12"><Loader2 className="size-6 animate-spin text-primary" /></div>
        : error ? <Card className="p-4 text-sm text-destructive">ما قدرناش نجيبو المشاكل.</Card>
        : !groups.length ? (
          <Card className="flex items-center gap-2 p-4 text-sm"><CheckCircle2 className="size-5 text-emerald-600" />ما فيش مشاكل مفتوحة — كل شي ماشي.</Card>
        ) : groups.map((g) => (
          <div key={g.lvl} className="space-y-1.5">
            <p className="text-xs font-bold text-muted-foreground">{STYLE[g.lvl].label} ({g.items.length})</p>
            {g.items.map((p) => <ProblemRow key={p.key} p={p} />)}
          </div>
        ))}
    </div>
  );
}

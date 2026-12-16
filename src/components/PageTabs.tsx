// صفحة تلمّ عدة صفحات لها نفس الغرض في خانات (?tab=…) بدل ما كل وحدة تاخذ زر لروحها في القائمة.
// القاعدة (راجع CLAUDE.md): 5 خانات بالكثير، والخانة = حاجة يدوّر عليها المدير. اللي يعاود نفس الأرقام ولا تفاصيل
// زيادة ما ياخذش خانة: يصير قسم تحت خانته — زر صغير في صف فوق تحت الخانات (سهل من التلفون)، يتحمّل وقت ما تختاره.
// رابط قسم (?tab=<مفتاح القسم>، زي الروابط القديمة والبحث) يفتح خانته والقسم مختار.
// الشهر (?period=) يقعد وقت ما تبدّل خانة — كل أجزاء الصفحة على نفس الشهر (usePeriodParam).
import { Suspense, useEffect, useRef, type ReactNode } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

export type PageSection = {
  /** مفتاح القسم — ينفع في الرابط (?tab=key) باش الروابط القديمة تفتحه. */
  key: string;
  label: string;
  /** سطر يشرح شن فيه — يبان تحت العنوان والقسم مسكّر. */
  hint?: string;
  /** عدد اللي يستنى شغل (يظهر بالأحمر، ويتجمّع على الخانة). */
  count?: number;
  render: () => ReactNode;
};

export type PageTab = {
  key: string;
  label: string;
  /** المحتوى الأساسي. خانة بلا محتوى أساسي = قائمة أقسامها بس (زي «تحتاج شغل» في القطع). */
  render?: () => ReactNode;
  /** سطر يشرح الخانة — يظهر تحت الخانات للخانة المفتوحة. */
  hint?: string;
  /** عدد اللي يستنى شغل في هذه الخانة (يظهر بالأحمر). بلاه = مجموع أعداد أقسامها. */
  count?: number;
  /** الأقسام: أزرار صغيرة في صف تحت الخانات، كل واحد يفتح مكان المحتوى الأساسي. */
  sections?: PageSection[];
};

/** الخانة والقسم من مفتاح الرابط: مفتاح خانة، ولا مفتاح قسم (يفتح خانته). غير هكي = الخانة الأولى. */
function resolveTab(tabs: PageTab[], key: string | null): { tab: PageTab | undefined; section: PageSection | null } {
  const direct = tabs.find((t) => t.key === key);
  if (direct || !key) return { tab: direct ?? tabs[0], section: null };
  for (const t of tabs) {
    const s = t.sections?.find((x) => x.key === key);
    if (s) return { tab: t, section: s };
  }
  return { tab: tabs[0], section: null };
}

const tabCount = (t: PageTab) => t.count ?? t.sections?.reduce((n, s) => n + (s.count ?? 0), 0) ?? 0;

const Spinner = () => <div className="flex justify-center py-16"><Loader2 className="size-6 animate-spin text-primary" /></div>;

function CountBadge({ n, onPrimary = false }: { n?: number; onPrimary?: boolean }) {
  if (!n || n <= 0) return null;
  return (
    <span className={cn("min-w-[20px] shrink-0 rounded-full px-1.5 text-center text-[11px] font-bold tabular-nums",
      onPrimary ? "bg-primary-foreground/20 text-primary-foreground" : "bg-destructive text-destructive-foreground")}>
      {n > 999 ? "999+" : n}
    </span>
  );
}

/** رابط لخانة ولا قسم (to = الصفحة، tab = المفتاح) يخلّي الشهر المختار (?period=) — باش التفاصيل تفتح على نفس الشهر. */
export function TabLink({ to, tab, className, children }: { to: string; tab: string; className?: string; children: ReactNode }) {
  const [params] = useSearchParams();
  const n = new URLSearchParams({ tab });
  const period = params.get("period");
  if (period) n.set("period", period);
  return <Link to={`${to}?${n}`} className={className}>{children}</Link>;
}

/** «moved»: خانات انتقلت لصفحة ثانية — رابطها القديم يحوّل لمكانها الجديد. */
export default function PageTabs({ tabs, moved }: { tabs: PageTab[]; moved?: Record<string, string> }) {
  const [params, setParams] = useSearchParams();
  const asked = params.get("tab");
  const { tab, section: focused } = resolveTab(tabs, asked);
  const activeRef = useRef<HTMLButtonElement>(null);
  // الخانة المفتوحة تكون ظاهرة في الشريط حتى لو الخانات كثيرة على شاشة التلفون.
  useEffect(() => { activeRef.current?.scrollIntoView?.({ block: "nearest", inline: "nearest" }); }, [tab?.key]);

  if (asked && moved?.[asked]) return <Navigate to={moved[asked]} replace />;
  if (!tab) return null;

  // تبديل الخانة يخلّي الشهر بس (كل حاجة ثانية في الرابط تخص الخانة اللي قبلها).
  const go = (key: string) => setParams((p) => {
    const n = new URLSearchParams({ tab: key });
    const period = p.get("period");
    if (period) n.set("period", period);
    return n;
  }, { replace: true });

  // الأقسام: صف أزرار صغيرة فوق تحت الخانات (سهل من التلفون) — زر الخانة نفسها أول، وكل قسم زر بعدده.
  // القسم المختار يتحط في الرابط (?tab=<مفتاح القسم>) ويتحمّل وقتها بس، ومكانه مكان المحتوى الأساسي.
  const sections = tab.sections ?? [];
  const shown: PageSection | null = focused ?? (!tab.render && sections.length ? sections[0] : null);
  const activeSub = shown?.key ?? tab.key;
  const hint = shown?.hint ?? tab.hint;

  return (
    <div className="space-y-3">
      {(tabs.length > 1 || hint || sections.length > 0) && (
        <div className="mx-auto max-w-5xl space-y-1.5 print:hidden">
          {tabs.length > 1 && (
            <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist">
              {tabs.map((t) => {
                const active = tab.key === t.key;
                return (
                  <button
                    key={t.key}
                    ref={active ? activeRef : undefined}
                    role="tab"
                    aria-selected={active}
                    onClick={() => go(t.key)}
                    className={cn(
                      "flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-2 text-sm font-semibold transition-colors",
                      active ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-foreground hover:bg-secondary",
                    )}
                  >
                    {t.label}
                    <CountBadge n={tabCount(t)} onPrimary={active} />
                  </button>
                );
              })}
            </div>
          )}
          {sections.length > 0 && (
            <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="أقسام الخانة">
              {[...(tab.render ? [{ key: tab.key, label: tab.label, count: undefined as number | undefined }] : []), ...sections].map((x) => {
                const active = activeSub === x.key;
                return (
                  <button key={x.key} type="button" aria-pressed={active} onClick={() => go(x.key)}
                    className={cn("flex shrink-0 items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors",
                      active ? "border-primary bg-primary/10 text-primary" : "border-border bg-card text-muted-foreground hover:bg-secondary")}>
                    {x.label}
                    <CountBadge n={x.count} />
                  </button>
                );
              })}
            </div>
          )}
          {hint && <p className="px-1 text-xs text-muted-foreground">{hint}</p>}
        </div>
      )}
      {/* hub-content: عنوان الصفحة الداخلي (hub-title) يتخبّى على الهاتف — اسم الخانة فوقه واسم الصفحة في الرأس. */}
      <div className="hub-content space-y-3">
        {shown ? <Suspense fallback={<Spinner />}>{shown.render()}</Suspense>
          : tab.render ? <Suspense fallback={<Spinner />}>{tab.render()}</Suspense> : null}
      </div>
    </div>
  );
}

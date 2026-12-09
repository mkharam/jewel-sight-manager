// صفحة تلمّ عدة صفحات لها نفس الغرض في خانات (?tab=…) بدل ما كل وحدة تاخذ زر لروحها في القائمة.
// القاعدة (راجع CLAUDE.md): 5 خانات بالكثير، والخانة = حاجة يدوّر عليها المدير. اللي يعاود نفس الأرقام ولا تفاصيل
// زيادة ما ياخذش خانة: يصير «تفاصيل أكثر» تحت خانته — سطر بعنوان وشرح، يتفتح بالضغط ويتحمّل وقتها بس.
// رابط قسم (?tab=<مفتاح القسم>، زي الروابط القديمة والبحث) يفتح خانته والقسم مفتوح فوق.
// الشهر (?period=) يقعد وقت ما تبدّل خانة — كل أجزاء الصفحة على نفس الشهر (usePeriodParam).
import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { ChevronDown, Loader2, X } from "lucide-react";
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
  /** «تفاصيل أكثر» تحت المحتوى الأساسي. */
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
  const [open, setOpen] = useState<Record<string, boolean>>({});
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

  const sections = tab.sections ?? [];
  const rest = sections.filter((s) => s.key !== focused?.key);
  const toDetails = () => document.getElementById("page-details")?.scrollIntoView?.({ behavior: "smooth", block: "start" });

  return (
    <div className="space-y-3">
      {(tabs.length > 1 || tab.hint) && (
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
          {(tab.hint || (tab.render && rest.length > 0)) && (
            <p className="px-1 text-xs text-muted-foreground">
              {tab.hint}
              {tab.render && rest.length > 0 && (
                <button type="button" onClick={toDetails} className="ms-1.5 font-semibold text-primary underline-offset-2 hover:underline">
                  تفاصيل أكثر ({rest.length}) ↓
                </button>
              )}
            </p>
          )}
        </div>
      )}
      {/* hub-content: عنوان الصفحة الداخلي (hub-title) يتخبّى على الهاتف — اسم الخانة فوقه واسم الصفحة في الرأس. */}
      <div className="hub-content space-y-3">
        {focused && (
          // القسم اللي جا من الرابط: فوق، مفتوح، وبزر يسكّره (يرجع لسطره تحت).
          <section className="space-y-2">
            <div className="mx-auto flex max-w-5xl items-start gap-2 rounded-xl border border-primary/40 bg-primary/5 px-3 py-2">
              <div className="min-w-0 flex-1">
                <h2 className="text-sm font-bold">{focused.label}</h2>
                {focused.hint && <p className="text-xs text-muted-foreground">{focused.hint}</p>}
              </div>
              <button type="button" onClick={() => go(tab.key)} aria-label="سكّر" className="rounded-full p-1 text-muted-foreground hover:bg-secondary">
                <X className="size-4" />
              </button>
            </div>
            <Suspense fallback={<Spinner />}>{focused.render()}</Suspense>
          </section>
        )}
        {tab.render && <Suspense fallback={<Spinner />}>{tab.render()}</Suspense>}
        {rest.length > 0 && (
          <section id="page-details" className="scroll-mt-20 space-y-1.5">
            {tab.render && <h2 className="mx-auto max-w-5xl px-1 pt-2 text-sm font-bold text-muted-foreground">تفاصيل أكثر</h2>}
            {rest.map((s) => {
              const isOpen = !!open[s.key];
              return (
                <div key={s.key} className="space-y-2">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpen((o) => ({ ...o, [s.key]: !o[s.key] }))}
                    className={cn("mx-auto flex w-full max-w-5xl items-center gap-2 rounded-xl border bg-card px-3 py-2.5 text-start transition-colors hover:bg-secondary",
                      isOpen && "border-primary/40")}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-bold">{s.label}</span>
                      {s.hint && <span className="block text-xs text-muted-foreground">{s.hint}</span>}
                    </span>
                    <CountBadge n={s.count} />
                    <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", isOpen && "rotate-180")} />
                  </button>
                  {isOpen && <Suspense fallback={<Spinner />}>{s.render()}</Suspense>}
                </div>
              );
            })}
          </section>
        )}
      </div>
    </div>
  );
}

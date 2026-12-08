// بحث الصفحات فوق في الرأس (كل الصفحات): تضغط 🔍 (ولا «/» ولا Ctrl+K في الكمبيوتر)، تكتب كلمة، وتنقل للصفحة ولا الخانة
// اللي داخلها طول — بلا ما تفتح القائمة. نفس بحث القائمة (searchNav): الاسم، الوصف، والكلمات الإضافية.
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { Search, X } from "lucide-react";
import { searchNav, type NavSection } from "@/lib/nav";

const typingIn = (e: KeyboardEvent) => {
  const t = e.target as HTMLElement | null;
  return !!t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));
};

export default function HeaderSearch({ sections }: { sections: NavSection[] }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const navigate = useNavigate();
  const hits = useMemo(() => searchNav(sections, q).slice(0, 8), [sections, q]);
  const close = () => { setOpen(false); setQ(""); };
  const go = (to: string) => { close(); navigate(to); };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === "/" && !typingIn(e)) || (e.key.toLowerCase() === "k" && (e.ctrlKey || e.metaKey))) { e.preventDefault(); setOpen(true); }
      else if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label="دوّر على صفحة" title="دوّر على صفحة ( / )"
        className="flex h-10 items-center gap-2 rounded-xl border border-input bg-background px-2.5 text-sm text-muted-foreground hover:bg-secondary sm:w-56">
        <Search className="size-5 sm:size-4" />
        <span className="hidden sm:inline">دوّر على صفحة…</span>
      </button>
      {open && createPortal(
        <div className="fixed inset-0 z-50 bg-black/40" onClick={close} dir="rtl">
          <div className="mx-auto mt-[max(0.5rem,env(safe-area-inset-top))] w-[min(34rem,calc(100%-1rem))] space-y-1 rounded-2xl bg-card p-2 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="relative">
              <Search className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <input autoFocus type="search" value={q} onChange={(e) => setQ(e.target.value)} enterKeyHint="go"
                onKeyDown={(e) => { if (e.key === "Enter" && hits[0]) go(hits[0].item.to); }}
                placeholder="الصفحة… (فواتير، جرد، تقييم، ولاء)" aria-label="بحث الصفحات"
                className="h-11 w-full rounded-xl border border-input bg-background pr-9 pl-10 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-search-cancel-button]:hidden" />
              <button type="button" onClick={close} aria-label="سكّر" className="absolute left-2 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <X className="size-4" />
              </button>
            </div>
            {q.trim() && (hits.length ? (
              <div className="max-h-[60vh] divide-y overflow-y-auto">
                {hits.map(({ item, section, parent }) => (
                  <button key={item.to} type="button" onClick={() => go(item.to)} className="flex w-full items-center gap-3 px-2 py-2.5 text-right hover:bg-muted/60 active:bg-muted">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-gold-soft"><item.icon className="size-4 text-primary" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold leading-tight">{item.label}</span>
                      <span className="block truncate text-[11px] text-muted-foreground">{parent ? `داخل «${parent.label}»` : section.title} · {item.hint}</span>
                    </span>
                  </button>
                ))}
              </div>
            ) : <p className="py-4 text-center text-sm text-muted-foreground">ما لقيتش صفحة بالكلمة هذي.</p>)}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}

// صفحة إشعارات كاملة — نفس تغذية جرس الإشعارات (useActivityFeed) لكن بعدد أكبر وعرض
// أوسع. التصفية واحدة في المكانين: الموظف يرى ما يخصّ فرعه وما يهمّ المحلات كلها،
// والمدير العام يرى كل شيء.
import { useEffect } from "react";
import { Loader2, Bell, Mail, Send } from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { formatDate, getImageUrl } from "@/lib/constants";
import { isLead, useAuth } from "@/hooks/useAuth";
import { useActivityFeed } from "@/hooks/useActivityFeed";

const PAGE_SIZE = 100;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;
type Notice = { id: string; created_at: string; title: string; body: string | null; url: string | null; sender_name: string | null; read_at: string | null };

/** الرسايل اللي بعتتهالك الإدارة («إرسال إشعار»). الإشعار يفتح هنا بـ ?notice=… : تتعلّم مقروءة وتفتح صفحتها. */
function MyNotices({ canSend }: { canSend: boolean }) {
  const qc = useQueryClient();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const { data: notices = [] } = useQuery({
    queryKey: ["my-notices"],
    queryFn: async () => ((await db.rpc("my_notices")).data ?? []) as Notice[],
  });
  const read = useMutation({
    mutationFn: async (id: string) => { await db.rpc("notice_read", { p_id: id }); },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["my-notices"] }),
  });
  const open = (n: Notice) => { if (!n.read_at) read.mutate(n.id); if (n.url) nav(n.url); };
  // جاي من الإشعار: علّمها مقروءة، وافتح صفحتها لو فيها.
  const fromPush = params.get("notice");
  useEffect(() => {
    if (!fromPush || !notices.length) return;
    const n = notices.find((x) => x.id === fromPush);
    setParams({}, { replace: true });
    if (n) open(n);
  }, [fromPush, notices]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!notices.length && !canSend) return null;
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 font-bold"><Mail className="size-4 text-primary" />رسايل لك</h2>
        {canSend && <Button asChild size="sm" variant="outline"><Link to="/send"><Send className="size-4" />إرسال إشعار</Link></Button>}
      </div>
      {!notices.length ? <p className="text-sm text-muted-foreground">ما وصلتكش رسايل.</p> : (
        <ul className="divide-y divide-border overflow-hidden rounded-lg border bg-card">
          {notices.slice(0, 10).map((n) => (
            <li key={n.id}>
              <button type="button" onClick={() => open(n)} className={`flex w-full gap-3 p-3 text-right transition-colors hover:bg-muted/40 ${n.read_at ? "" : "bg-primary/5"}`}>
                <span className={`mt-1.5 size-2 shrink-0 rounded-full ${n.read_at ? "bg-transparent" : "bg-primary"}`} />
                <span className="min-w-0 flex-1">
                  <span className={`block text-sm ${n.read_at ? "" : "font-bold"}`}>{n.title}</span>
                  {n.body && <span className="block whitespace-pre-wrap text-xs text-muted-foreground">{n.body}</span>}
                  <span className="mt-0.5 block text-[11px] text-muted-foreground">{n.sender_name ? `من ${n.sender_name} · ` : ""}{formatDate(n.created_at)}{n.url ? " · اضغط تفتح الصفحة" : ""}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function Notifications() {
  const { roles } = useAuth();
  const isAdmin = isLead(roles);
  const { data: entries = [], isLoading } = useActivityFeed(PAGE_SIZE);

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      <div className="flex items-center gap-2 max-lg:hidden">
        <Bell className="size-6 text-primary" />
        <h1 className="text-2xl font-bold">{isAdmin ? "الإشعارات" : "ما يخصّك"}</h1>
      </div>
      <p className="text-sm text-muted-foreground -mt-2">
        {isAdmin
          ? "كل ما يجري في المحلات: بيع، أسعار مُقدَّمة، استفسارات، تحويلات، وطلبات إعادة الطلب."
          : "ما يجري في فرعك، إضافةً إلى استفسارات الزبائن ووصول البضاعة المطلوبة."}
      </p>

      <MyNotices canSend={isAdmin} />

      {isLoading ? (
        <div className="flex justify-center py-12"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>
      ) : entries.length === 0 ? (
        <p className="text-center text-sm text-muted-foreground py-12">لا توجد إشعارات بعد</p>
      ) : (
        <ul className="divide-y divide-border border rounded-lg overflow-hidden bg-card">
          {entries.map(({ item, text, icon: Icon, href, image }) => (
            <li key={item.id}>
              <Link to={href} className="flex gap-3 p-3 hover:bg-muted/40 transition-colors">
                <div className="size-9 rounded-full bg-gold-gradient/20 flex items-center justify-center shrink-0 overflow-hidden">
                  {image ? (
                    <img src={getImageUrl(image) ?? ""} alt="" className="size-full object-cover" loading="lazy" />
                  ) : (
                    <Icon className="size-4 text-primary" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm leading-snug">{text}</p>
                  <p className="text-[11px] text-muted-foreground mt-0.5">{formatDate(item.created_at)}</p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

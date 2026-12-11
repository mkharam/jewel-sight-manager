import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Send, SmilePlus, Users, X } from "lucide-react";
import { formatDate } from "@/lib/constants";
import { useFillHeight } from "@/hooks/useFillHeight";
import { toast } from "sonner";
import { CHAT_SEEN_KEY, markSeen } from "@/lib/appBadge";
import { firstEmoji } from "@/lib/emoji";

// محادثة داخلية حيّة بين كل موظفي المحل — قناة واحدة مشتركة، بث فوري عبر Realtime.
// المساعد الذكي انتقل إلى صفحة البحث (زر "اسأل المساعد") لأنه أداة بحث بالدرجة الأولى.

interface StaffMessage {
  id: string;
  sender_id: string;
  content: string;
  created_at: string;
  sender?: { full_name: string } | null;
  reactions?: { emoji: string; users: { id: string; name: string }[] }[];
}

// الإيموجيات اللي تطلع في اختيار التفاعل.
const REACTIONS = ["👍", "❤️", "😂", "😮", "🙏", "✅"];


export default function StaffChat() {
  const { user, profile } = useAuth();
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const { ref: fillRef, height: fillHeight } = useFillHeight();

  const { data: messages = [], isLoading } = useQuery({
    queryKey: ["staff-chat"],
    queryFn: async () => {
      // الأسماء تُجلب على حدة من staff_directory لا بضمّ profiles: سياسة profiles تمنع
      // الموظف من قراءة سطر زميله، فكان كل مرسل يظهر باسم «موظف» في محادثة الفريق.
      const { data } = await supabase
        .from("staff_messages")
        .select("id, sender_id, content, created_at")
        .order("created_at", { ascending: true })
        .limit(200);
      const rows = (data ?? []) as unknown as StaffMessage[];
      const { data: reacts } = rows.length
        ? await supabase
            .from("staff_message_reactions")
            .select("message_id, user_id, emoji, created_at")
            .in("message_id", rows.map((m) => m.id))
            .order("created_at", { ascending: true })
        : { data: [] };
      const ids = Array.from(new Set([...rows.map((m) => m.sender_id), ...(reacts ?? []).map((r) => r.user_id)].filter(Boolean)));
      let names = new Map<string, string>();
      if (ids.length) {
        const { data: profs } = await supabase.from("staff_directory").select("id, full_name").in("id", ids);
        names = new Map((profs ?? []).map((p) => [p.id as string, p.full_name as string]));
      }
      rows.forEach((m) => { m.sender = { full_name: names.get(m.sender_id) ?? "موظف" }; });
      // التفاعلات مجمّعة لكل رسالة بترتيب أول مرة انحط فيها الإيموجي.
      const byMsg = new Map<string, Map<string, { id: string; name: string }[]>>();
      for (const r of reacts ?? []) {
        const m = byMsg.get(r.message_id) ?? new Map();
        const list = m.get(r.emoji) ?? [];
        list.push({ id: r.user_id, name: names.get(r.user_id) ?? "موظف" });
        m.set(r.emoji, list);
        byMsg.set(r.message_id, m);
      }
      rows.forEach((m) => {
        const g = byMsg.get(m.id);
        m.reactions = g ? Array.from(g, ([emoji, users]) => ({ emoji, users })) : [];
      });
      return rows;
    },
  });

  useEffect(() => {
    const ch = supabase
      .channel("staff-chat-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "staff_messages" }, () => {
        qc.invalidateQueries({ queryKey: ["staff-chat"] });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "staff_message_reactions" }, () => {
        qc.invalidateQueries({ queryKey: ["staff-chat"] });
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [qc]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length]);

  // فتح المحادثة = قراءة ما فيها؛ يختفي الرقم عن الأيقونة وعن زر المحادثة.
  useEffect(() => {
    const last = messages[messages.length - 1];
    if (last) markSeen(CHAT_SEEN_KEY, last.created_at);
  }, [messages]);

  const send = async () => {
    const msg = text.trim();
    if (!msg || !user || sending) return;
    setText("");
    setSending(true);
    try {
      const { error } = await supabase.from("staff_messages").insert({ sender_id: user.id, content: msg });
      if (error) throw error;
    } catch (e) {
      setText(msg);
      toast.error((e as Error).message ?? "تعذّر إرسال الرسالة");
    } finally {
      setSending(false);
    }
  };

  const [pickerFor, setPickerFor] = useState<string | null>(null);
  const [custom, setCustom] = useState("");

  // نفس الإيموجي مرة ثانية يشيله.
  const toggleReaction = async (m: StaffMessage, emoji: string) => {
    if (!user) return;
    setPickerFor(null);
    setCustom("");
    const mine = m.reactions?.find((r) => r.emoji === emoji)?.users.some((u) => u.id === user.id);
    const { error } = mine
      ? await supabase.from("staff_message_reactions").delete().match({ message_id: m.id, user_id: user.id, emoji })
      : await supabase.from("staff_message_reactions").insert({ message_id: m.id, user_id: user.id, emoji });
    if (error) toast.error("تعذّر حفظ التفاعل");
    qc.invalidateQueries({ queryKey: ["staff-chat"] });
  };

  const remove = async (id: string) => {
    await supabase.from("staff_messages").delete().eq("id", id);
    qc.invalidateQueries({ queryKey: ["staff-chat"] });
  };

  return (
    <div className="max-w-2xl mx-auto animate-in fade-in duration-300">
      {/* على الهاتف الرأس فوق يقول «المحادثة» — المساحة للرسائل. */}
      <div className="mb-3 max-lg:hidden">
        <h1 className="text-xl font-bold">محادثة الموظفين</h1>
        <p className="text-sm text-muted-foreground">قناة فريق واحدة، تصل فوراً لكل من يفتح هذه الصفحة.</p>
      </div>

      <div
        ref={fillRef}
        className="flex flex-col h-[calc(100dvh-13.5rem)] sm:h-[calc(100dvh-11.5rem)]"
        style={fillHeight != null ? { height: fillHeight } : undefined}
      >
        <div className="flex-1 overflow-y-auto -mx-1 px-1 space-y-2.5 py-2">
          {isLoading ? (
            <div className="space-y-3">
              <div className="h-12 w-2/3 rounded-2xl skeleton" />
              <div className="h-12 w-1/2 rounded-2xl skeleton mr-auto" style={{ animationDelay: "150ms" }} />
            </div>
          ) : messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center gap-3 py-10 animate-in fade-in duration-500">
              <div className="size-16 rounded-2xl bg-secondary flex items-center justify-center">
                <Users className="size-8 text-muted-foreground" />
              </div>
              <div>
                <p className="font-bold text-lg">محادثة الفريق</p>
                <p className="text-sm text-muted-foreground mt-1 max-w-xs">أول رسالة تبدأ محادثة الموظفين — تصل فوراً لكل من يفتح هذه الصفحة.</p>
              </div>
            </div>
          ) : (
            messages.map((m, i) => {
              const mine = m.sender_id === user?.id;
              return (
                <div
                  key={m.id}
                  style={{ animationDelay: `${Math.min(i, 4) * 30}ms` }}
                  className={`group flex animate-in fade-in slide-in-from-bottom-1 duration-300 ${mine ? "justify-end" : "justify-start"}`}
                >
                  <div className={`flex items-end gap-1.5 max-w-[85%] sm:max-w-[65%] ${mine ? "flex-row-reverse" : ""}`}>
                    <div className={`flex flex-col min-w-0 ${mine ? "items-end" : "items-start"}`}>
                    <div
                      className={`rounded-2xl px-3.5 py-2 text-sm whitespace-pre-wrap leading-relaxed shadow-sm ${
                        mine ? "bg-primary text-primary-foreground rounded-bl-sm" : "bg-secondary text-foreground rounded-br-sm"
                      }`}
                    >
                      {!mine && <p className="text-[11px] font-bold text-primary mb-0.5">{m.sender?.full_name ?? "موظف"}</p>}
                      {m.content}
                      <p className={`text-[10px] mt-1 ${mine ? "text-primary-foreground/70" : "text-muted-foreground"}`}>{formatDate(m.created_at)}</p>
                    </div>
                    {!!m.reactions?.length && (
                      <div className="flex flex-wrap gap-1 -mt-1.5 px-1.5 relative">
                        {m.reactions.map((r) => {
                          const reacted = r.users.some((u) => u.id === user?.id);
                          return (
                            <button
                              key={r.emoji}
                              type="button"
                              onClick={() => toggleReaction(m, r.emoji)}
                              title={r.users.map((u) => u.name).join("، ")}
                              className={`h-6 rounded-full border px-1.5 text-xs flex items-center gap-1 shadow-sm ${
                                reacted ? "bg-primary/15 border-primary/50" : "bg-background border-border"
                              }`}
                            >
                              <span>{r.emoji}</span>
                              {r.users.length > 1 && <span className="tabular-nums">{r.users.length}</span>}
                            </button>
                          );
                        })}
                      </div>
                    )}
                    {pickerFor === m.id && (
                      <div className="mt-1 flex gap-0.5 rounded-full border bg-background px-1.5 py-1 shadow-md animate-in fade-in zoom-in-95 duration-150">
                        {REACTIONS.map((e) => (
                          <button
                            key={e}
                            type="button"
                            onClick={() => toggleReaction(m, e)}
                            className="size-8 rounded-full text-lg hover:bg-secondary active:scale-90 transition"
                          >
                            {e}
                          </button>
                        ))}
                        <input
                          value={custom}
                          onChange={(e) => {
                            const em = firstEmoji(e.target.value);
                            if (em) toggleReaction(m, em);
                            else setCustom(e.target.value);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              const em = firstEmoji(custom);
                              if (em) toggleReaction(m, em);
                              else toast.error("اختار إيموجي من الكيبورد");
                            }
                          }}
                          placeholder="+"
                          aria-label="أي إيموجي"
                          title="أي إيموجي من الكيبورد"
                          className="w-9 h-8 rounded-full bg-secondary text-center text-lg outline-none focus:ring-1 focus:ring-primary placeholder:text-muted-foreground"
                        />
                      </div>
                    )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setPickerFor(pickerFor === m.id ? null : m.id)}
                      className="opacity-60 lg:opacity-0 lg:group-hover:opacity-100 transition-opacity text-muted-foreground hover:text-foreground shrink-0 self-center"
                      title="تفاعل"
                      aria-label="تفاعل"
                    >
                      <SmilePlus className="size-4" />
                    </button>
                    {mine && (
                      <button
                        onClick={() => remove(m.id)}
                        className="opacity-0 group-hover:opacity-100 transition-opacity text-muted-foreground hover:text-destructive shrink-0"
                        title="حذف"
                      >
                        <X className="size-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
          <div ref={bottomRef} />
        </div>

        <div className="flex items-end gap-2 pt-2 border-t border-border/60">
          <Textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
            placeholder={`اكتب رسالة للفريق باسم ${profile?.full_name ?? "..."}`}
            rows={1}
            className="min-h-11 max-h-32 resize-none"
          />
          <Button type="button" onClick={send} disabled={!text.trim() || sending} size="icon" className="shrink-0">
            <Send className="size-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}

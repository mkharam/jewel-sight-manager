// «إشعار للبطاقات» (للإدارة): رسالة توصل لتليفون كل زبون ركّب بطاقة الولاء في المحفظة (MSTRMND POST /pushes عن
// طريق الدالة mstrmnd-push). ما تبدّلش تصميم البطاقة. جرّب الأول على رقمك، وبعدين ابعت للكل.
// تحت: آخر الإشعارات اللي انبعتت — كم بطاقة اتبعتلها وكم وصلت.
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BellRing, Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { sb } from "@/lib/amarsoft";

type Tpl = { id: number; name: string | null; installed: number; all: number };
type Push = { id: string; templateId: number; cardId: string | null; message: string; status: string; sentAmount: number; deliveredAmount: number; createdAt: string };

const DRAFT = "وصلت بضاعة جديدة لمحلات مخرم ✨ ولأنك من أصحاب بطاقة الولاء، عندك خصم 2% زيادة على خصم بطاقتك على البضاعة الجديدة — لمدة 3 أيام بس. نستنوك في أقرب فرع.";

async function call(body: Record<string, unknown>) {
  const { data, error } = await sb.functions.invoke("mstrmnd-push", { body });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    const j = ctx ? await ctx.json().catch(() => null) : null;
    throw new Error(j?.error ?? error.message);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

const digits = (v: string) => v.replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) & 0xf)).replace(/\D/g, "");
const when = (s: string) => new Date(s).toLocaleString("en-GB", { timeZone: "Africa/Tripoli", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

export default function CardPush() {
  const qc = useQueryClient();
  const [msg, setMsg] = useState(DRAFT);
  const [phone, setPhone] = useState("");
  const [picked, setPicked] = useState<number[] | null>(null);
  const [busy, setBusy] = useState<"test" | "all" | null>(null);
  const q = useQuery({ queryKey: ["card-pushes"], queryFn: () => call({ op: "list" }) as Promise<{ templates: Tpl[]; pushes: Push[]; pushes_error: string | null }> });
  const tpls = q.data?.templates ?? [];
  const sel = picked ?? tpls.map((t) => t.id);
  const reach = tpls.filter((t) => sel.includes(t.id)).reduce((a, t) => a + t.installed, 0);
  const name = (id: number) => tpls.find((t) => t.id === id)?.name ?? `قالب ${id}`;

  const send = async (test: boolean) => {
    if (!test && !window.confirm(`تبعت الرسالة هذي لـ ${reach} بطاقة مركبة في تليفونات الزباين؟ ما تنرجعش.\n\n${msg}`)) return;
    setBusy(test ? "test" : "all");
    try {
      const r = await call({ op: "send", message: msg, templates: sel, ...(test ? { phone: digits(phone) } : {}) });
      const bad = (r.results as { ok: boolean; err: string | null; templateId: number }[]).filter((x) => !x.ok);
      if (bad.length) toast.error(bad.map((x) => `${name(x.templateId)}: ${x.err}`).join(" · "));
      else toast.success(test ? "انبعت لبطاقتك — شوف تليفونك" : "انبعت للبطاقات كلها");
      qc.invalidateQueries({ queryKey: ["card-pushes"] });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-3">
      <Card className="space-y-3 p-3">
        <h2 className="flex items-center gap-1.5 font-bold"><BellRing className="size-5 text-primary" />إشعار لأصحاب البطاقات</h2>
        <p className="text-xs text-muted-foreground">يوصل لكل زبون ركّب البطاقة في المحفظة (آيفون ولا أندرويد) كإشعار على التليفون. ما يبدّلش شكل البطاقة. جرّب على رقمك الأول.</p>
        {q.isLoading && <Loader2 className="mx-auto size-5 animate-spin text-muted-foreground" />}
        {q.error && <p className="text-sm text-destructive">{(q.error as Error).message}</p>}
        {tpls.length > 0 && (
          <div className="space-y-1">
            <p className="text-xs font-semibold">لمين:</p>
            {tpls.map((t) => (
              <label key={t.id} className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={sel.includes(t.id)} onChange={(e) => setPicked(e.target.checked ? [...sel, t.id] : sel.filter((x) => x !== t.id))} />
                {t.name ?? `قالب ${t.id}`} — <b>{t.installed}</b> مركبة <span className="text-xs text-muted-foreground">(من {t.all})</span>
              </label>
            ))}
            <p className="text-xs text-muted-foreground">اللي ما ركّبش البطاقة في تليفونه ما يوصلهش الإشعار.</p>
          </div>
        )}
        <textarea value={msg} onChange={(e) => setMsg(e.target.value)} rows={5} maxLength={500}
          className="w-full rounded-md border border-input bg-background p-2 text-sm leading-relaxed" />
        <p className="text-left text-[11px] text-muted-foreground">{msg.length}/500</p>
        <div className="flex flex-wrap items-center gap-2">
          <Input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="رقمك (عندك بطاقة مركبة)" className="h-9 w-44" />
          <Button variant="outline" size="sm" disabled={!!busy || digits(phone).length < 9 || msg.trim().length < 5 || !sel.length} onClick={() => send(true)}>
            {busy === "test" ? <Loader2 className="size-4 animate-spin" /> : "جرّب على بطاقتي"}
          </Button>
          <Button size="sm" className="gap-1" disabled={!!busy || msg.trim().length < 5 || !reach} onClick={() => send(false)}>
            {busy === "all" ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}ابعت لـ {reach} بطاقة
          </Button>
        </div>
      </Card>
      <Card className="space-y-2 p-3">
        <h3 className="font-bold">آخر الإشعارات</h3>
        {q.data?.pushes_error && <p className="text-xs text-destructive">{q.data.pushes_error}</p>}
        {q.data && !q.data.pushes.length && <p className="text-sm text-muted-foreground">ما انبعتش ولا إشعار لين توا.</p>}
        {q.data?.pushes.map((p) => (
          <div key={p.id} className="rounded-md border p-2 text-sm">
            <p className="whitespace-pre-wrap">{p.message}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {when(p.createdAt)} · {name(p.templateId)}{p.cardId ? " · تجربة لبطاقة وحدة" : ""} · انبعت لـ <b>{p.sentAmount}</b> · وصل <b>{p.deliveredAmount}</b> · {p.status}
            </p>
          </div>
        ))}
      </Card>
    </div>
  );
}

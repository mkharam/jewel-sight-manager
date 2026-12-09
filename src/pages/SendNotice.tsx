// «إرسال إشعار»: الإدارة والمشرفين يبعتوا رسالة لموظف ولا فرع ولا الكل، ومعاها صفحة من البرنامج (اختياري).
// توصل إشعار على التليفون، والضغط عليه يفتح البرنامج نفسه على الصفحة — حتى في الآيفون (روابط الواتساب
// تفتح في سفاري ويطلب تسجيل دخول). تحت: اللي اتبعت، كم واحد شافه، ومين لسه.
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { formatDate } from "@/lib/constants";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

type Person = { id: string; full_name: string | null; branch_id: string | null };
type Branch = { id: string; name: string };
type Sent = { id: string; created_at: string; title: string; body: string | null; url: string | null; target: string; sender_name: string | null; total: number; seen: number; unseen_names: string[] };

/** رابط منسوخ من البرنامج (كامل ولا مسار) ← مسار داخل البرنامج «/products/…». */
export function toAppPath(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  const base = import.meta.env.BASE_URL.replace(/\/$/, "");
  try {
    const u = new URL(s, window.location.origin);
    if (/^https?:/i.test(s) && u.origin !== window.location.origin) return null;
    let p = `${u.pathname}${u.search}${u.hash}`;
    if (base && p.startsWith(base)) p = p.slice(base.length) || "/";
    return p.startsWith("/") ? p : `/${p}`;
  } catch {
    return null;
  }
}

/** صفحات جاهزة للاختيار السريع. */
const QUICK: [string, string][] = [
  ["", "بلا صفحة — رسالة بس"],
  ["/problems", "المشاكل المفتوحة"],
  ["/evaluations", "التقييم"],
  ["/notebook", "الكراسة"],
  ["/check", "شيّك قطعة"],
  ["/transfers", "التحويلات والطلبات"],
  ["/stock?tab=scan", "الجرد بالباركود"],
  ["/team?tab=replies", "سرعة الرد في الواتساب"],
  ["/team?tab=ranking", "ترتيب الفروع والموظفين"],
];

export default function SendNotice() {
  const qc = useQueryClient();
  const { data: people = [] } = useQuery({
    queryKey: ["notice-people"],
    queryFn: async () => ((await supabase.from("profiles").select("id, full_name, branch_id").eq("is_active", true).order("full_name")).data ?? []) as Person[],
  });
  const { data: branches = [] } = useQuery({
    queryKey: ["branches"],
    queryFn: async () => ((await supabase.from("branches").select("id,name").order("name")).data ?? []) as Branch[],
  });
  const [all, setAll] = useState(false);
  const [brs, setBrs] = useState<Set<string>>(new Set());
  const [ids, setIds] = useState<Set<string>>(new Set());
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [link, setLink] = useState("");
  const path = toAppPath(link);
  const toggle = (set: Set<string>, v: string, fn: (s: Set<string>) => void) => { const n = new Set(set); if (n.has(v)) n.delete(v); else n.add(v); fn(n); };
  const branchName = (id: string | null) => branches.find((b) => b.id === id)?.name ?? "بدون فرع";
  const count = useMemo(() => (all ? people.length : people.filter((p) => ids.has(p.id) || (p.branch_id && brs.has(p.branch_id))).length), [all, people, ids, brs]);

  const send = useMutation({
    mutationFn: async () => {
      if (link.trim() && !path) throw new Error("الرابط لازم يكون صفحة من البرنامج — انسخه من البرنامج نفسه");
      const { data, error } = await db.rpc("send_notice", {
        p_title: title, p_body: body, p_url: path, p_all: all, p_branch_ids: [...brs], p_user_ids: [...ids],
      });
      if (error) throw error;
      return data as { recipients: number; with_push: number };
    },
    onSuccess: (r) => {
      toast.success(`اتبعتت لـ ${r.recipients}${r.with_push < r.recipients ? ` — ${r.recipients - r.with_push} ما عندهمش الإشعارات مفعّلة (يشوفوها في «الإشعارات» لما يفتحوا البرنامج)` : ""}`);
      setTitle(""); setBody(""); setLink(""); setAll(false); setBrs(new Set()); setIds(new Set());
      qc.invalidateQueries({ queryKey: ["sent-notices"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const { data: sent = [], isLoading } = useQuery({
    queryKey: ["sent-notices"],
    refetchInterval: 30_000,
    queryFn: async () => ((await db.rpc("sent_notices", { p_limit: 50 })).data ?? []) as Sent[],
  });

  const chip = (on: boolean) => `rounded-full border px-3 py-1.5 text-sm font-semibold ${on ? "border-primary bg-primary text-primary-foreground" : "bg-card"}`;
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Card className="space-y-3 p-3">
        <h1 className="flex items-center gap-2 text-lg font-bold"><Send className="size-5 text-primary" />إرسال إشعار</h1>
        <p className="text-xs leading-relaxed text-muted-foreground">
          توصلهم إشعار على التليفون، ولما يضغطوا عليه <b>يفتح البرنامج نفسه</b> على الصفحة اللي تختارها — بدل روابط الواتساب اللي تفتح في سفاري.
          وتشوف تحت مين شافها ومين لا.
        </p>

        <div className="space-y-1.5">
          <p className="text-sm font-semibold">لمين؟</p>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" className={chip(all)} onClick={() => setAll(!all)}>الكل</button>
            {branches.map((b) => <button key={b.id} type="button" disabled={all} className={`${chip(!all && brs.has(b.id))} disabled:opacity-40`} onClick={() => toggle(brs, b.id, setBrs)}>{b.name}</button>)}
          </div>
          {!all && (
            <details className="rounded-lg border p-2">
              <summary className="cursor-pointer text-sm font-semibold">أشخاص بعينهم {ids.size ? `(${ids.size})` : ""}</summary>
              <div className="mt-2 grid grid-cols-1 gap-1 sm:grid-cols-2">
                {people.map((p) => (
                  <label key={p.id} className="flex items-center gap-2 rounded-md px-1 py-1 text-sm active:bg-muted/40">
                    <input type="checkbox" className="size-5" checked={ids.has(p.id)} onChange={() => toggle(ids, p.id, setIds)} />
                    <span className="min-w-0 truncate">{p.full_name ?? "—"} <span className="text-xs text-muted-foreground">· {branchName(p.branch_id)}</span></span>
                  </label>
                ))}
              </div>
            </details>
          )}
          <p className="text-xs text-muted-foreground">{count ? `توصل لـ ${count} شخص (غيرك)` : "ما اخترتش حد"}</p>
        </div>

        <Input placeholder="العنوان (مثلاً: شوفوا القطعة هذي)" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} className="h-11" />
        <Textarea placeholder="الرسالة (اختياري)" value={body} maxLength={1000} onChange={(e) => setBody(e.target.value)} rows={3} />

        <div className="space-y-1.5">
          <p className="text-sm font-semibold">تفتح على صفحة؟ <span className="text-xs font-normal text-muted-foreground">(اختياري)</span></p>
          <select value={QUICK.some(([v]) => v === link) ? link : "__custom"} onChange={(e) => e.target.value !== "__custom" && setLink(e.target.value)} className="h-11 w-full rounded-md border border-input bg-background px-2 text-sm">
            {QUICK.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            <option value="__custom" disabled>رابط منسوخ…</option>
          </select>
          <Input dir="ltr" placeholder="ولا الصق رابط أي صفحة من البرنامج (قطعة، طلب، فرع…)" value={link} onChange={(e) => setLink(e.target.value)} className="h-10 text-xs" />
          {link.trim() && <p className={`text-xs ${path ? "text-emerald-600" : "text-destructive"}`}>{path ? `تفتح على: ${path}` : "الرابط هذا مش من البرنامج"}</p>}
        </div>

        <Button size="lg" className="h-12 w-full" disabled={send.isPending || !title.trim() || !count} onClick={() => send.mutate()}>
          {send.isPending ? <Loader2 className="size-5 animate-spin" /> : <><Send className="size-4" />ابعت</>}
        </Button>
      </Card>

      <Card className="space-y-2 p-3">
        <h2 className="font-bold">اللي اتبعت</h2>
        {isLoading ? <Loader2 className="mx-auto size-5 animate-spin text-muted-foreground" />
          : !sent.length ? <p className="text-sm text-muted-foreground">ما اتبعت شي لين توا.</p>
          : sent.map((n) => (
            <div key={n.id} className="space-y-0.5 border-t pt-2 text-sm">
              <div className="flex items-start justify-between gap-2">
                <p className="min-w-0 font-semibold">{n.title}</p>
                <span className={`shrink-0 text-xs font-bold ${n.seen >= n.total ? "text-emerald-600" : "text-amber-600"}`}>
                  {n.seen >= n.total ? <><CheckCircle2 className="ml-0.5 inline size-3.5" />الكل شافها</> : `شافها ${n.seen} من ${n.total}`}
                </span>
              </div>
              {n.body && <p className="whitespace-pre-wrap text-xs text-muted-foreground">{n.body}</p>}
              <p className="text-[11px] text-muted-foreground">لـ {n.target} · {formatDate(n.created_at)}{n.sender_name ? ` · من ${n.sender_name}` : ""}{n.url ? ` · ${n.url}` : ""}</p>
              {n.unseen_names.length > 0 && n.seen < n.total && <p className="text-[11px] text-amber-700 dark:text-amber-400">لسه ما شافوهاش: {n.unseen_names.join("، ")}</p>}
            </div>
          ))}
      </Card>
    </div>
  );
}

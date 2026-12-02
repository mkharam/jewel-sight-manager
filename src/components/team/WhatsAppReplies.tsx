// «سرعة الرد» — قروب الواتساب: الإدارة ترفع ملف «تصدير الدردشة» (بدون وسائط)، والصفحة تحسب لكل فرع وكل موظف
// كم طلب رد عليه وفي كم دقيقة. طلبات الإدارة (عمي محمد، بوي، عمي احمد — اللي يوصلوهم طلبات الزباين) لوحدها.
// الحسبة في lib/waReplies.ts. الأسماء (مين في أي فرع) تتحدد مرة وحدة تحت.
import { useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Copy, Loader2, MessageCircle, Upload } from "lucide-react";
import { toast } from "sonner";
import { unzipSync } from "fflate";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import MonthPicker from "@/components/MonthPicker";
import { addDays, periodDays, periodLabel, prevMonth, sb, tripoliToday, type Period } from "@/lib/amarsoft";
import {
  WA_BRANCHES, WA_DEFAULTS, computeReplies, fmtMin, guessPeople, parseChat, waBranchName, waKey, waLevel,
  VERDICT_LABEL, type WaKind, type WaMsg, type WaPerson, type WaRequest, type WaResult, type WaRole, type WaSettings, type WaStat, type WaVerdict,
} from "@/lib/waReplies";

/** «2026-11-03T14:05:00» بتوقيت طرابلس من timestamptz. */
const local = (iso: string) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Tripoli", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}`;
};

/** الأسماء والإعدادات. */
export function useWaSetup() {
  return useQuery({
    queryKey: ["wa-setup"],
    queryFn: async () => {
      const [p, s, last] = await Promise.all([
        sb.from("wa_people").select("wa_name, branch_code, role, mgmt, eval_staff_id").order("wa_name"),
        sb.from("wa_settings").select("day_start, day_end, window_min").maybeSingle(),
        sb.from("wa_messages").select("at").order("at", { ascending: false }).limit(1).maybeSingle(),
      ]);
      return { people: (p.data ?? []) as WaPerson[], settings: (s.data ?? WA_DEFAULTS) as WaSettings, last: (last.data?.at as string | undefined) ?? null };
    },
  });
}

/** الحسبة لفترة [from, to] — null لو ما فيش رسايل محمّلة. */
export function useWaReplies(from: string, to: string) {
  const setup = useWaSetup();
  const msgs = useQuery({
    queryKey: ["wa-messages", from, to],
    queryFn: async () => {
      const out: WaMsg[] = [];
      // يوم زيادة بعد الفترة: ردود على طلبات آخر يوم.
      for (let i = 0; ; i += 1000) {
        const { data, error } = await sb.from("wa_messages").select("at, sender, kind, body")
          .gte("at", `${from}T00:00:00+02:00`).lt("at", `${addDays(to, 2)}T00:00:00+02:00`).order("at").range(i, i + 999);
        if (error) throw error;
        out.push(...((data ?? []) as { at: string; sender: string; kind: WaKind; body: string | null }[]).map((m) => ({ ...m, at: local(m.at), body: m.body ?? "" })));
        if (!data || data.length < 1000) break;
      }
      return out;
    },
  });
  const result = useMemo<WaResult | null>(() => {
    if (!setup.data || !msgs.data?.length) return null;
    return computeReplies(msgs.data, setup.data.people, setup.data.settings, from, to);
  }, [setup.data, msgs.data, from, to]);
  return { result, loading: setup.isLoading || msgs.isLoading, setup: setup.data };
}

const LEVEL_CLS = { ok: "text-emerald-600", amber: "text-amber-600", red: "text-red-600", none: "text-muted-foreground" } as const;
const pctCls = (s: WaStat) => LEVEL_CLS[waLevel(s)];

export default function WhatsAppReplies() {
  const [period, setPeriod] = useState<Period>(() => { const t = tripoliToday(); return Number(t.slice(8, 10)) <= 10 ? `m:${prevMonth(t.slice(0, 7))}` : "month"; });
  const { from, to } = periodDays(period);
  const { result, loading, setup } = useWaReplies(from, to);

  const summary = useMemo(() => (result ? waSummary(result, periodLabel(period)) : null), [result, period]);
  return (
    <div className="mx-auto max-w-5xl space-y-3">
      {summary && (
        <Card className="space-y-2 border-primary/40 bg-gold-soft p-3">
          <h2 className="font-bold">الخلاصة — {periodLabel(period)}</h2>
          <ul className="list-disc space-y-1 pr-4 text-sm leading-relaxed">
            {summary.lines.map((l) => <li key={l}>{l}</li>)}
          </ul>
          <div className="grid grid-cols-2 gap-2">
            <Button size="sm" variant="outline" onClick={() => { void navigator.clipboard.writeText(summary.text); toast.success("انسخت"); }}><Copy className="size-4" />نسخ</Button>
            <Button size="sm" variant="outline" asChild>
              <a href={`https://wa.me/?text=${encodeURIComponent(summary.text)}`} target="_blank" rel="noreferrer"><MessageCircle className="size-4" />واتساب</a>
            </Button>
          </div>
        </Card>
      )}

      <UploadCard last={setup?.last ?? null} />

      <Card className="min-w-0 space-y-2 p-3">
        <p className="text-sm font-semibold">{periodLabel(period)} <span className="text-xs font-normal text-muted-foreground">({from} → {to})</span></p>
        <MonthPicker value={period} onChange={setPeriod} />
      </Card>

      {loading ? <div className="flex justify-center py-10"><Loader2 className="size-6 animate-spin text-primary" /></div>
        : !result ? <Card className="p-4 text-center text-sm text-muted-foreground">ما فيش رسايل محمّلة في الفترة هذي — ارفع ملف الواتساب فوق.</Card>
        : (<>
          <Card className="min-w-0 space-y-2 p-3">
            <h2 className="font-bold">الفروع</h2>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {result.requests.length} طلب في وقت الدوام ({setup?.settings.day_start}:00–{setup?.settings.day_end}:00)، منهم <b>{result.requests.filter((r) => r.mgmt).length} من الإدارة</b>.
              {result.outside ? ` ${result.outside} طلب برّا الدوام ما انحسبش.` : ""} لو الموضوع تم (فرع لقى القطعة، ولا اللي سأل كتب «تم»/«خلاص»/«شكراً») الفروع اللي ما ردتش تمام — ما ينحسبش عليها.
            </p>
            <SortTable rows={result.branches} rowKey={(b) => b.code} initial="pct" cols={[
              { key: "name", label: "الفرع", name: true, sort: (b) => b.code, render: (b) => <span className="font-semibold">{b.code} {waBranchName(b.code)}</span> },
              { key: "mpct", label: "رد الإدارة", sort: (b) => (b.mgmt.asked ? b.mgmt.pct : null),
                render: (b) => <span className={`font-bold ${pctCls(b.mgmt)}`}>{b.mgmt.asked ? `${b.mgmt.pct}%` : "—"}<span className="block text-[10px] font-normal text-muted-foreground">{b.mgmt.replied}/{b.mgmt.asked}</span></span> },
              { key: "mmed", label: "وقت الإدارة", asc: true, sort: (b) => b.mgmt.median, render: (b) => fmtMin(b.mgmt.median) },
              { key: "pct", label: "رد الكل", sort: (b) => b.pct,
                render: (b) => <span className={`font-bold ${pctCls(b)}`}>{b.pct}%<span className="block text-[10px] font-normal text-muted-foreground">{b.replied}/{b.asked}</span></span> },
              { key: "med", label: "الوقت", asc: true, sort: (b) => b.median, render: (b) => fmtMin(b.median) },
              { key: "u10", label: "في 10 د", sort: (b) => b.under10, render: (b) => `${b.under10}%` },
              { key: "missed", label: "فوّت", sort: (b) => b.missed, render: (b) => <span className="text-red-600">{b.missed}</span> },
            ]} />
          </Card>

          <Card className="min-w-0 space-y-2 p-3">
            <h2 className="font-bold">الموظفين</h2>
            <p className="text-xs text-muted-foreground">كم مرة كان هو أول واحد رد من فرعه على طلب، ومتوسط وقته.</p>
            <SortTable rows={result.people} rowKey={(p) => p.name} initial="replies" numbered cols={[
              { key: "name", label: "الموظف", name: true, sort: (p) => p.name,
                render: (p) => <><span className="font-semibold">{p.name}</span><span className="block text-[10px] text-muted-foreground">{waBranchName(p.code)}</span></> },
              { key: "replies", label: "ردود", sort: (p) => p.replies, render: (p) => <span className={`font-bold ${p.replies === 0 ? "text-red-600" : ""}`}>{p.replies}</span> },
              { key: "med", label: "الوقت", asc: true, sort: (p) => p.median, render: (p) => <span className={(p.median ?? 0) > 30 ? "text-red-600" : ""}>{fmtMin(p.median)}</span> },
              { key: "u10", label: "في 10 د", sort: (p) => (p.replies ? p.under10 : null), render: (p) => (p.replies ? `${p.under10}%` : "—") },
              { key: "found", label: "موجود", sort: (p) => p.found, render: (p) => <span className="text-emerald-600">{p.found || "—"}</span> },
              { key: "no", label: "مش موجود", sort: (p) => p.no, render: (p) => p.no || "—" },
              { key: "sold", label: "انباع", sort: (p) => p.sold, render: (p) => <span className="text-amber-600">{p.sold || "—"}</span> },
            ]} />
          </Card>

          <AskersCard result={result} />
          <RequestsCard result={result} />
        </>)}

      {setup && <PeopleCard people={setup.people} settings={setup.settings} />}
    </div>
  );
}

/** رفع ملف التصدير (zip ولا txt): يتقرا في المتصفح ويتخزّن بالدفعات — الرسايل المكررة ما تتكررش. */
function UploadCard({ last }: { last: string | null }) {
  const qc = useQueryClient();
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const onFile = async (file: File) => {
    try {
      setBusy("نقرا في الملف…");
      const buf = new Uint8Array(await file.arrayBuffer());
      let text: string;
      if (file.name.toLowerCase().endsWith(".zip") || (buf[0] === 0x50 && buf[1] === 0x4b)) {
        const files = unzipSync(buf, { filter: (f) => f.name.toLowerCase().endsWith(".txt") });
        const name = Object.keys(files).find((n) => /_chat\.txt$/i.test(n)) ?? Object.keys(files)[0];
        if (!name) throw new Error("ما لقيتش ملف الدردشة (_chat.txt) جوّا الملف — صدّرها «بدون وسائط»");
        text = new TextDecoder().decode(files[name]);
      } else text = new TextDecoder().decode(buf);
      const msgs = parseChat(text);
      if (!msgs.length) throw new Error("الملف ما فيهش رسايل واتساب — تأكد إنه «تصدير الدردشة»");
      const people = guessPeople(msgs);
      let inserted = 0;
      for (let i = 0; i < msgs.length; i += 1500) {
        setBusy(`نحمّل… ${Math.min(i + 1500, msgs.length)} من ${msgs.length}`);
        const rows = msgs.slice(i, i + 1500).map((m) => ({ at: m.at, sender: m.sender, kind: m.kind, body: m.body.slice(0, 300), key: waKey(m) }));
        const { data, error } = await sb.rpc("wa_ingest", { p_rows: rows, p_people: i === 0 ? people : [] });
        if (error) throw error;
        inserted += (data as { inserted: number }).inserted;
      }
      toast.success(`تحمّل: ${inserted} رسالة جديدة (من ${msgs[0].at.slice(0, 10)} لـ ${msgs[msgs.length - 1].at.slice(0, 10)})`);
      qc.invalidateQueries({ queryKey: ["wa-setup"] }); qc.invalidateQueries({ queryKey: ["wa-messages"] });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
      if (ref.current) ref.current.value = "";
    }
  };
  return (
    <Card className="space-y-2 p-3">
      <h2 className="font-bold">سرعة الرد في قروب الواتساب</h2>
      <p className="text-xs leading-relaxed text-muted-foreground">
        من الواتساب: القروب ← اسم القروب ← «تصدير الدردشة» ← <b>«بدون وسائط»</b>، وارفع الملف هنا (كل أسبوع ولا آخر الشهر). الرسايل اللي تحمّلت قبل ما تتكررش.
        الطلب: صورة قطعة ولا سؤال («وين موجود؟»). الرد: رسالة من موظف فيها اسم فرعه ولا رد قصير («لا»، الوزن، «انباع»).
      </p>
      <input ref={ref} type="file" accept=".zip,.txt,text/plain,application/zip" className="hidden" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
      <div className="flex flex-wrap items-center gap-2">
        <Button disabled={!!busy} onClick={() => ref.current?.click()}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />}{busy ?? "ارفع ملف الواتساب"}</Button>
        <span className="text-xs text-muted-foreground">{last ? `آخر رسالة محمّلة: ${local(last).replace("T", " ").slice(0, 16)}` : "ما تحمّل حتى ملف لين توا"}</span>
      </div>
    </Card>
  );
}

const ROLE_LABEL: Record<WaRole, string> = { staff: "موظف فرع", asker: "يسأل (مش فرع)", ignore: "تجاهل" };

/** الأسماء: كل اسم في الواتساب ← فرعه ودوره، ولو طلباته طلبات إدارة. وساعات الدوام. */
function PeopleCard({ people, settings }: { people: WaPerson[]; settings: WaSettings }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const save = useMutation({
    mutationFn: async (p: WaPerson) => {
      const { error } = await sb.from("wa_people").update({ branch_code: p.branch_code, role: p.role, mgmt: !!p.mgmt, updated_at: new Date().toISOString() }).eq("wa_name", p.wa_name);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["wa-setup"] }),
    onError: (e: Error) => toast.error(e.message),
  });
  const [hours, setHours] = useState(settings);
  const saveHours = useMutation({
    mutationFn: async () => {
      const { error } = await sb.from("wa_settings").update(hours).eq("id", true);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("اتحفظ"); qc.invalidateQueries({ queryKey: ["wa-setup"] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  const order = (p: WaPerson) => (p.role === "staff" ? 0 : p.mgmt ? 1 : p.role === "asker" ? 2 : 3);
  return (
    <Card className="min-w-0 p-3">
      <button type="button" className="flex w-full items-center justify-between text-right" onClick={() => setOpen(!open)}>
        <span className="font-bold">الأسماء وساعات الدوام <span className="text-xs font-normal text-muted-foreground">({people.length} اسم)</span></span>
        <ChevronDown className={`size-4 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="mt-2 space-y-3">
          <p className="text-xs text-muted-foreground">
            <b>موظف فرع</b>: ردوده تنحسب لفرعه. <b>يسأل</b>: يبعت طلبات بس. علّم <b>طلبات إدارة</b> على اللي يوصلوه طلبات الزباين (عمي محمد، بوي، عمي احمد) — تنحسب لوحدها.
          </p>
          <div className="divide-y">
            {[...people].sort((a, b) => order(a) - order(b) || (a.branch_code ?? "").localeCompare(b.branch_code ?? "")).map((p) => (
              <div key={p.wa_name} className="flex flex-wrap items-center gap-2 py-1.5 text-sm">
                <span className="min-w-[8rem] flex-1 truncate font-semibold">{p.wa_name}</span>
                <select value={p.role} onChange={(e) => save.mutate({ ...p, role: e.target.value as WaRole })} className="h-8 rounded-md border border-input bg-background px-1 text-xs">
                  {(Object.keys(ROLE_LABEL) as WaRole[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                </select>
                <select value={p.branch_code ?? ""} disabled={p.role !== "staff"} onChange={(e) => save.mutate({ ...p, branch_code: e.target.value || null })} className="h-8 rounded-md border border-input bg-background px-1 text-xs disabled:opacity-40">
                  <option value="">—</option>
                  {WA_BRANCHES.map((b) => <option key={b.code} value={b.code}>{b.code} {b.name}</option>)}
                </select>
                <label className="flex items-center gap-1 text-xs"><input type="checkbox" className="size-4" checked={!!p.mgmt} onChange={(e) => save.mutate({ ...p, mgmt: e.target.checked })} />طلبات إدارة</label>
              </div>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-2 border-t pt-2 text-xs">
            <label>الدوام من (ساعة)<Input type="number" min={0} max={23} value={hours.day_start} onChange={(e) => setHours({ ...hours, day_start: Number(e.target.value) })} className="h-9" /></label>
            <label>لين (ساعة)<Input type="number" min={1} max={24} value={hours.day_end} onChange={(e) => setHours({ ...hours, day_end: Number(e.target.value) })} className="h-9" /></label>
            <label>مهلة الرد (دقيقة)<Input type="number" min={10} max={1440} value={hours.window_min} onChange={(e) => setHours({ ...hours, window_min: Number(e.target.value) })} className="h-9" /></label>
            <Button size="sm" className="col-span-3" disabled={saveHours.isPending} onClick={() => saveHours.mutate()}>حفظ ساعات الدوام</Button>
          </div>
        </div>
      )}
    </Card>
  );
}

/** الخلاصة بالكلام: أحسن وأضعف فرع، طلبات الإدارة، أحسن موظف واللي ما يردوش، والطلبات اللي فاتت. */
export function waSummary(r: WaResult, label: string) {
  const lines: string[] = [];
  const brs = r.branches.filter((b) => b.asked >= 5);
  const mgmtN = r.requests.filter((x) => x.mgmt).length;
  const done = r.requests.filter((x) => x.foundMin != null || x.closedMin != null).length;
  lines.push(`${r.requests.length} طلب في القروب في وقت الدوام، منهم ${mgmtN} من الإدارة. ${done} طلب تم (فرع لقى القطعة ولا اللي سأل قفّله).`);
  if (brs.length) {
    const byPct = [...brs].sort((a, b) => b.pct - a.pct);
    const best = byPct[0], worst = byPct[byPct.length - 1];
    lines.push(`أحسن فرع في الرد: ${waBranchName(best.code)} — رد على ${best.pct}% من الطلبات في ${fmtMin(best.median)} متوسط.`);
    if (worst !== best) lines.push(`أضعف فرع: ${waBranchName(worst.code)} — رد على ${worst.pct}% بس، وفوّت ${worst.missed} طلب.`);
    const m = [...brs].filter((b) => b.mgmt.asked >= 5).sort((a, b) => a.mgmt.pct - b.mgmt.pct);
    if (m.length) lines.push(`طلبات الإدارة: ${m.map((b) => `${waBranchName(b.code)} ${b.mgmt.pct}%`).join("، ")} — الأقل ${waBranchName(m[0].code)}.`);
    const slow = brs.filter((b) => (b.median ?? 0) > 15);
    lines.push(slow.length ? `فروع بطيئة في الرد (أكثر من ربع ساعة): ${slow.map((b) => `${waBranchName(b.code)} ${fmtMin(b.median)}`).join("، ")}.`
      : "لما الفروع ترد، ترد بسرعة (أقل من ربع ساعة) — المشكلة في الطلبات اللي ما يردوش عليها أصلاً.");
  }
  const foundN = r.requests.filter((x) => Object.values(x.answers).some((a) => a.verdict === "found")).length;
  const noneN = r.requests.filter((x) => !Object.keys(x.answers).length).length;
  if (r.requests.length) lines.push(`القطعة لقوها في فرع في ${foundN} طلب (${Math.round((foundN / r.requests.length) * 100)}%)، و${noneN} طلب ما رد عليه حتى فرع.`);
  const mg = r.askers.filter((a) => a.mgmt);
  if (mg.length) lines.push(`الإدارة: ${mg.map((a) => `${a.name} ${a.requests} طلب (تقضى ${a.fullPct}%${a.none ? `، ${a.none} بلا رد` : ""})`).join("، ")}.`);
  const active = r.people.filter((p) => p.replies > 0);
  if (active.length) {
    const top = active[0];
    lines.push(`أكثر موظف يرد: ${top.name} (${waBranchName(top.code)}) — ${top.replies} رد في ${fmtMin(top.median)}.`);
    const slowP = active.filter((p) => (p.median ?? 0) > 30).map((p) => `${p.name} ${fmtMin(p.median)}`);
    if (slowP.length) lines.push(`يتأخروا في الرد (أكثر من نص ساعة): ${slowP.join("، ")}.`);
  }
  const silent = r.people.filter((p) => p.replies <= 2).map((p) => p.name);
  if (silent.length) lines.push(`ما يردوش تقريباً (ردّين ولا أقل): ${silent.join("، ")}.`);
  return { lines, text: [`سرعة الرد في قروب الواتساب — ${label}`, ...lines.map((l) => `• ${l}`)].join("\n") };
}

/** اللي يطلبوا: الإدارة (⭐) وغيرهم — كم طلب، كم لقوه، كم انباع، كم ما حد رد، وأول رد بعد كم. */
function AskersCard({ result }: { result: WaResult }) {
  return (
    <Card className="min-w-0 space-y-2 p-3">
      <h2 className="font-bold">اللي يطلبوا</h2>
      <p className="text-xs text-muted-foreground">⭐ = الإدارة (يوصلوهم طلبات الزباين). «تقضى»: لقوها، ولا الكل ردوا، ولا اللي طلب قفّله.</p>
      <SortTable rows={result.askers} rowKey={(a) => a.name} initial="requests" rowCls={(a) => (a.mgmt ? "bg-primary/5" : "")} cols={[
        { key: "name", label: "اللي طلب", name: true, sort: (a) => `${a.mgmt ? 0 : 1}${a.name}`,
          render: (a) => <><span className="font-semibold">{a.mgmt ? "⭐ " : ""}{a.name}</span>{a.code && <span className="block text-[10px] text-muted-foreground">{waBranchName(a.code)}</span>}</> },
        { key: "requests", label: "طلبات", sort: (a) => a.requests, render: (a) => <span className="font-bold">{a.requests}</span> },
        { key: "found", label: "لقوها", sort: (a) => a.found, render: (a) => <span className="text-emerald-600">{a.found}</span> },
        { key: "sold", label: "انباعت", sort: (a) => a.sold, render: (a) => <span className="text-amber-600">{a.sold || "—"}</span> },
        { key: "none", label: "بلا رد", sort: (a) => a.none, render: (a) => <span className={a.none ? "font-bold text-red-600" : ""}>{a.none || "—"}</span> },
        { key: "first", label: "أول رد", asc: true, sort: (a) => a.firstMedian, render: (a) => fmtMin(a.firstMedian) },
        { key: "full", label: "تقضى", sort: (a) => a.fullPct, render: (a) => <span className={a.fullPct >= 70 ? "text-emerald-600" : a.fullPct < 50 ? "text-red-600" : "text-amber-600"}>{a.fullPct}%</span> },
      ]} />
    </Card>
  );
}

const VERDICT_CLS: Record<WaVerdict, string> = {
  found: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300",
  sold: "bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300",
  no: "bg-muted text-foreground",
  other: "bg-sky-100 text-sky-800 dark:bg-sky-950/50 dark:text-sky-300",
};
/** أول رد على الطلب (بالدقايق) — null لو ما حد رد. */
const firstMin = (r: WaRequest) => { const xs = Object.values(r.answers).map((x) => x.min); return xs.length ? Math.min(...xs) : null; };
const unanswered = (r: WaRequest) => r.expected.filter((c) => !r.answers[c]).length;
const nullsLast = (x: number | null, y: number | null, dir: 1 | -1) => (x == null ? (y == null ? 0 : 1) : y == null ? -1 : (x - y) * dir);
type ReqSort = "new" | "old" | "fast" | "slow" | "missing" | "answers";
const REQ_SORTS: [ReqSort, string, (a: WaRequest, b: WaRequest) => number][] = [
  ["new", "الأحدث", (a, b) => b.at.localeCompare(a.at)],
  ["old", "الأقدم", (a, b) => a.at.localeCompare(b.at)],
  ["fast", "أسرع رد", (a, b) => nullsLast(firstMin(a), firstMin(b), 1)],
  ["slow", "أبطأ رد", (a, b) => nullsLast(firstMin(a), firstMin(b), -1)],
  ["missing", "أكثر فروع ما ردتش", (a, b) => unanswered(b) - unanswered(a) || b.at.localeCompare(a.at)],
  ["answers", "أكثر ردود", (a, b) => Object.keys(b.answers).length - Object.keys(a.answers).length || b.at.localeCompare(a.at)],
];

type ReqFilter = "all" | "mgmt" | "open" | "found" | "none";
const FILTERS: [ReqFilter, string][] = [["all", "الكل"], ["mgmt", "⭐ الإدارة"], ["open", "ما تقضاش"], ["found", "لقوها"], ["none", "ما حد رد"]];

/** كل طلب: مين طلب وإمتى، وكل فرع شن رد (موجود / مش موجود / انباع) ومين وبعد كم — ولا ما ردش. */
function RequestsCard({ result }: { result: WaResult }) {
  const [filter, setFilter] = useState<ReqFilter>("all");
  const [asker, setAsker] = useState("");
  const [limit, setLimit] = useState(30);
  const [order, setOrder] = useState<ReqSort>("new");
  const [open, setOpen] = useState<string | null>(null);
  const done = (r: WaRequest) => r.foundMin != null || r.closedMin != null || r.expected.every((c) => r.answers[c]);
  const list = useMemo(() => result.requests.filter((r) => (!asker || r.asker === asker) && (
    filter === "all" || (filter === "mgmt" && r.mgmt) || (filter === "open" && !done(r))
    || (filter === "found" && Object.values(r.answers).some((a) => a.verdict === "found")) || (filter === "none" && !Object.keys(r.answers).length)
  )).sort(REQ_SORTS.find(([k]) => k === order)![2]), [result, filter, asker, order]);
  const chip = (on: boolean) => `rounded-full border px-2.5 py-1 text-xs font-semibold ${on ? "border-primary bg-primary text-primary-foreground" : "bg-card"}`;
  return (
    <Card className="min-w-0 space-y-2 p-3">
      <h2 className="font-bold">كل الطلبات ({list.length})</h2>
      <div className="flex flex-wrap items-center gap-1.5">
        {FILTERS.map(([k, l]) => <button key={k} type="button" className={chip(filter === k)} onClick={() => { setFilter(k); setLimit(30); }}>{l}</button>)}
        <select value={order} onChange={(e) => setOrder(e.target.value as ReqSort)} className="h-8 rounded-md border border-input bg-background px-1 text-xs">
          {REQ_SORTS.map(([k, l]) => <option key={k} value={k}>رتّب: {l}</option>)}
        </select>
        <select value={asker} onChange={(e) => { setAsker(e.target.value); setLimit(30); }} className="h-8 rounded-md border border-input bg-background px-1 text-xs">
          <option value="">كل اللي طلبوا</option>
          {result.askers.map((a) => <option key={a.name} value={a.name}>{a.mgmt ? "⭐ " : ""}{a.name} ({a.requests})</option>)}
        </select>
      </div>
      <p className="text-xs text-muted-foreground">اضغط على أي طلب تشوف كل فرع شن رد.</p>
      {list.slice(0, limit).map((r) => {
        const key = `${r.at}|${r.asker}`;
        const isOpen = open === key;
        const found = Object.values(r.answers).find((a) => a.verdict === "found");
        const status = found ? `✅ موجود في ${waBranchName(Object.entries(r.answers).find(([, a]) => a === found)![0])}`
          : r.closedMin != null ? "✔️ قفّله" : done(r) ? "☑️ الكل ردوا" : !Object.keys(r.answers).length ? "❌ ما حد رد" : "⏳ ما تقضاش";
        return (
          <div key={key} className="border-t">
            <button type="button" onClick={() => setOpen(isOpen ? null : key)} className="flex w-full flex-wrap items-center gap-x-2 gap-y-0.5 py-1.5 text-right text-sm active:bg-muted/40">
              <span className="text-xs tabular-nums text-muted-foreground" dir="ltr">{r.at.slice(5, 10).replace("-", "/")} {r.at.slice(11, 16)}</span>
              <span className="font-semibold">{r.mgmt ? "⭐ " : ""}{r.asker}</span>
              <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{r.kind === "img" ? "📷 صورة" : r.kind === "vid" ? "🎥 فيديو" : r.body}</span>
              <span className="text-xs font-semibold">{status}</span>
            </button>
            {isOpen && (
              <div className="mb-2 space-y-1 rounded-lg bg-muted/30 p-2">
                {r.kind === "txt" && <p className="whitespace-pre-wrap text-xs">«{r.body}»</p>}
                {r.expected.map((c) => {
                  const a = r.answers[c];
                  return (
                    <div key={c} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
                      <span className="w-24 shrink-0 font-semibold">{waBranchName(c)}</span>
                      {a ? (<>
                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${VERDICT_CLS[a.verdict]}`}>{VERDICT_LABEL[a.verdict]}</span>
                        <span className="text-xs">{a.by} · بعد {fmtMin(a.min)}</span>
                        <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">«{a.text}»</span>
                      </>) : (
                        <span className={`text-xs font-semibold ${found || r.closedMin != null ? "text-muted-foreground" : "text-red-600"}`}>
                          {found || r.closedMin != null ? "ما ردش — تمام، الموضوع تقضى" : "❌ ما ردش"}
                        </span>
                      )}
                    </div>
                  );
                })}
                {r.closedMin != null && <p className="text-xs text-muted-foreground">{r.asker} قفّله بعد {fmtMin(r.closedMin)}{r.closedBy ? `: «${r.closedBy}»` : ""}</p>}
              </div>
            )}
          </div>
        );
      })}
      {list.length > limit && <Button size="sm" variant="ghost" onClick={() => setLimit(limit + 50)}>اعرض أكثر ({list.length - limit} باقي)</Button>}
    </Card>
  );
}

type Col<T> = {
  key: string; label: string;
  /** قيمة الفرز (null دايماً آخر القائمة). */
  sort: (r: T) => number | string | null;
  render: (r: T) => React.ReactNode;
  /** الأصغر أحسن (الوقت): أول ضغطة ترتّب من الصغير. */
  asc?: boolean;
  /** عمود الاسم: أعرض، ومحاذاة يمين. */
  name?: boolean;
};
/**
 * جدول يترتّب: اضغط على أي عمود (مرة ثانية يقلب الترتيب)، ولا اختار من «رتّب حسب».
 * يجي على قد الشاشة في التليفون واللابتوب: بلا عرض أدنى ولا تمرير، والعناوين تلتف.
 */
function SortTable<T>({ rows, cols, rowKey, initial, numbered, rowCls }: {
  rows: T[]; cols: Col<T>[]; rowKey: (r: T) => string; initial: string; numbered?: boolean; rowCls?: (r: T) => string;
}) {
  const [key, setKey] = useState(initial);
  const [dir, setDir] = useState<1 | -1>(() => (cols.find((c) => c.key === initial)?.asc ? 1 : -1));
  const pick = (k: string) => {
    const c = cols.find((x) => x.key === k)!;
    if (k === key) setDir((d) => (d === 1 ? -1 : 1));
    else { setKey(k); setDir(c.asc || c.name ? 1 : -1); }
  };
  const col = cols.find((c) => c.key === key) ?? cols[0];
  const sorted = [...rows].sort((a, b) => {
    const x = col.sort(a), y = col.sort(b);
    if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1;
    return (typeof x === "string" ? x.localeCompare(String(y), "ar") : x - (y as number)) * dir;
  });
  return (
    <div className="space-y-1.5">
      <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
        رتّب حسب
        <select value={key} onChange={(e) => pick(e.target.value)} className="h-8 rounded-md border border-input bg-background px-1 text-xs text-foreground">
          {cols.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
        </select>
        <button type="button" onClick={() => setDir((d) => (d === 1 ? -1 : 1))} className="h-8 rounded-md border px-2 text-xs text-foreground">
          {dir === 1 ? "↑ من الصغير" : "↓ من الكبير"}
        </button>
      </label>
      <table className="w-full table-fixed text-[11px] sm:text-sm">
        <thead>
          <tr className="text-[10px] text-muted-foreground sm:text-xs">
            {cols.map((c) => (
              <th key={c.key} className={`${c.name ? "w-[28%] text-right sm:w-[30%]" : "text-center"} px-0.5 py-1 align-bottom font-semibold leading-tight`}>
                <button type="button" onClick={() => pick(c.key)} className={`w-full ${c.name ? "text-right" : "text-center"} ${key === c.key ? "text-primary" : ""}`}>
                  {c.label}{key === c.key ? (dir === 1 ? " ↑" : " ↓") : ""}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r, i) => (
            <tr key={rowKey(r)} className={`border-t tabular-nums ${rowCls?.(r) ?? ""}`}>
              {cols.map((c) => (
                <td key={c.key} className={`${c.name ? "break-words text-right" : "text-center"} px-0.5 py-1.5`}>
                  {c.name && numbered ? <span className="text-[10px] text-muted-foreground">{i + 1}. </span> : null}{c.render(r)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

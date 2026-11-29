// «سجل القطعة»: كل شي صار لقطعة من يوم دخلت — مستند إدخالها (تسجّل/تعدّل/انمسح ومن أنهي جهاز)، تحويلاتها،
// فواتير بيعها ورجوعها (وتعديلها ومسحها وطباعتها)، نسخ الفاتورة قبل التعديل، تبديلات المخزون، والتطبيق.
// للإدارة: لما حد يقول «رجعت» ولا «تحوّلت»، نشوفو المكتوب فعلاً في أمارسوفت.
import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, PencilLine } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { sb, branchLabel, formatLD } from "@/lib/amarsoft";
import { useAuth } from "@/hooks/useAuth";

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type H = {
  tag: string; branch_names: Record<string, string>; machines: Record<string, string>;
  stock: Json[]; entry: Json[]; invoices: Json[]; versions: Json[]; changes: Json[]; app: Json[]; scans: Json[]; reports: Json[]; note: Json | null;
};
type Tone = "in" | "out" | "edit" | "bad" | "info" | "good";
type Ev = { at: string; dateOnly?: boolean; tone: Tone; title: string; lines?: string[]; who?: string | null; machine?: string | null };

const DOT: Record<Tone, string> = { in: "bg-emerald-500", out: "bg-sky-500", edit: "bg-amber-500", bad: "bg-red-600", info: "bg-slate-400", good: "bg-emerald-700" };
const machineKey = (m: string | null | undefined) => (m ? m.split("#").pop()!.trim() : "");
const ld = (dirhams: number | string | null | undefined) => formatLD(Number(dirhams ?? 0));
const fmt = (iso: string, dateOnly?: boolean) => new Intl.DateTimeFormat("ar-LY", dateOnly
  ? { timeZone: "UTC", weekday: "short", day: "numeric", month: "short", year: "numeric" }
  : { timeZone: "Africa/Tripoli", weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(dateOnly ? `${iso}T12:00:00Z` : iso));
const FIELD: Record<string, string> = {
  in_stock: "موجودة", grams: "الوزن الباقي", grams_in: "الوزن", sold_on: "تاريخ الخروج", received_on: "تاريخ الدخول", type_name: "النوع",
  karat: "العيار", supplier_name: "المورد", cost_dirhams: "التكلفة", making_sale_rate: "المصنعية", item_code: "الكود",
};
const val = (f: string, v: unknown) => v == null ? "—" : f === "in_stock" ? (v ? "نعم" : "لا") : f === "cost_dirhams" ? ld(v as number) : String(v);

function build(h: H): { events: Ev[]; summary: string[]; warn: string[] } {
  const ev: Ev[] = [];
  const branchByName = new Map(Object.entries(h.branch_names ?? {}).map(([code, name]) => [name.trim(), code]));

  // المخزون: الدخول الأصلي، والتحويلات (الفرع الجديد «مورده» اسم الفرع القديم)، والخروج.
  for (const s of h.stock) {
    const fromBranch = branchByName.get(String(s.supplier_name ?? "").trim());
    if (s.received_on) {
      if (fromBranch && fromBranch !== s.branch_code) {
        ev.push({ at: s.received_on, dateOnly: true, tone: "out", title: `تحوّلت من ${branchLabel(fromBranch)} لـ ${branchLabel(s.branch_code)}`,
          lines: [`الوزن ${s.grams_in} جم`] });
      } else {
        ev.push({ at: s.received_on, dateOnly: true, tone: "in", title: `دخلت المخزون في ${branchLabel(s.branch_code)}`,
          lines: [`${s.type_name ?? "—"} · عيار ${s.karat ?? "—"} · ${s.grams_in} جم (صافي ${s.pure_grams_in ?? "—"})`,
            `المورد: ${s.supplier_name ?? "—"} · التكلفة ${ld(s.cost_dirhams)} · مصنعية شراء ${s.making_cost_rate ?? "—"} / بيع ${s.making_sale_rate ?? "—"}`] });
      }
    }
    if (s.sold_on) {
      const sale = h.invoices.find((i) => i.kind === "sale" && !i.deleted && i.branch === s.branch_code && String(i.at).slice(0, 10) <= s.sold_on && String(i.at).slice(0, 10) >= s.sold_on);
      const movedTo = h.stock.find((o) => o !== s && o.received_on === s.sold_on && branchByName.get(String(o.supplier_name ?? "").trim()) === s.branch_code);
      if (!sale && !movedTo) {
        ev.push({ at: s.sold_on, dateOnly: true, tone: "bad", title: `أمارسوفت طلّعها من ${branchLabel(s.branch_code)} — بلا فاتورة بيع ولا تحويل عندنا` });
      }
    }
  }

  // مستند إدخالها (TSF بنفس رقمها): أول حركة = تسجّل، بعدها تعديل، D = انمسح.
  h.entry.forEach((e, i) => {
    const t = e.status === "D" ? "انمسح مستند إدخالها" : e.status === "A" ? "تزاد مستند إدخالها" : i === 0 ? "تسجّل مستند إدخالها" : "تعدّل مستند إدخالها";
    ev.push({ at: e.at, tone: e.status === "D" ? "bad" : i === 0 ? "in" : "edit", title: `${t} (TSF ${Number(e.no)} في ${branchLabel(e.branch)})`, machine: e.machine,
      lines: e.status === "D" ? ["أمارسوفت يطلّع القطعة من المخزون لما المستند هذا ينمسح."] : undefined });
  });

  // الفواتير وحركاتها.
  for (const inv of h.invoices) {
    const isSale = inv.kind === "sale";
    const l = inv.line ?? {};
    const lineTxt = `${l.grams ?? "—"} جم · ${ld(l.amount_dirhams)}${Number(l.discount_dirhams) ? ` (خصم ${ld(l.discount_dirhams)})` : ""} · سعر الجرام ${l.rate_per_gram ? Math.round(Number(l.rate_per_gram)) : "—"}`;
    const pays = (inv.payments ?? []).map((p: Json) => `${p.account} ${ld(p.amount_dirhams)}`).join(" + ");
    const head = `${isSale ? "فاتورة بيع" : "فاتورة رجوع"} ${inv.no} · ${branchLabel(inv.branch)}`;
    const people = [`البائع: ${inv.seller ?? "—"}`, `الزبون: ${inv.customer ?? "—"}${inv.phone ? ` (${inv.phone})` : ""}`];
    const evs: Json[] = inv.events ?? [];
    const added = evs.find((e) => e.status === "A");
    ev.push({ at: added?.at ?? inv.at, tone: isSale ? "out" : "good", title: isSale ? `تباعت — ${head}` : `رجعت — ${head}`, machine: added?.machine,
      lines: [lineTxt, ...people, `الفاتورة كاملة: ${ld(inv.net)} · ${inv.lines} قطعة${pays ? ` · ${pays}` : ""}`] });
    const prints = evs.filter((e) => e.status === "P");
    if (prints.length) ev.push({ at: prints[0].at, tone: "info", title: `تطبعت ${head}${prints.length > 1 ? ` (${prints.length} مرات)` : ""}`, machine: prints[0].machine });
    for (const e of evs.filter((x) => x.status === "E")) {
      ev.push({ at: e.at, tone: "edit", title: `تعدّلت ${head}`, machine: e.machine });
    }
    for (const e of evs.filter((x) => x.status === "D")) {
      ev.push({ at: e.at, tone: "bad", title: `انمسحت ${head}`, machine: e.machine, lines: ["لو القطعة ما رجعتش للمخزون بعدها، يطلع «No Stock» لما تتباع."] });
    }
    if (inv.deleted && !evs.some((e) => e.status === "D")) ev.push({ at: inv.at, tone: "bad", title: `${head} — انمسحت` });
  }
  // نسخ قديمة للفواتير: لو السطر تبدّل (وزن/سعر)، ولا القطعة تشالت من الفاتورة.
  for (const v of h.versions) {
    const cur = h.invoices.find((i) => i.branch === v.branch && i.kind === v.kind && i.no === v.no);
    const head = `${v.kind === "sale" ? "فاتورة بيع" : "فاتورة رجوع"} ${v.no} · ${branchLabel(v.branch)}`;
    if (!cur) {
      const vev: Json[] = v.events ?? [];
      const del = [...vev].reverse().find((e) => e.status === "D");
      const printed = vev.some((e) => e.status === "P" && (!del || e.at < del.at));
      const added = vev.find((e) => e.status === "A");
      const lines = [`كانت: ${v.line?.grams ?? "—"} جم · ${ld(v.line?.amount_dirhams)}${v.customer ? ` · الزبون ${v.customer}` : ""}`];
      if (added) lines.push(`الفاتورة تسجّلت ${fmt(added.at)} من جهاز ${machineKey(added.machine)}${printed ? " وتطبعت" : ""}`);
      if (del) {
        // انمسحت: تصحيح (تسجّلت في فاتورة بعدها)، ولا رجوع عادي، ولا «مسح بدل رجوع» (رجعت للمخزون بلا فاتورة رجوع).
        const resold = h.invoices.find((i) => i.kind === "sale" && !i.deleted && i.at >= String(v.date ?? del.at));
        const returned = h.invoices.some((i) => i.kind === "return" && !i.deleted);
        const live = h.stock.some((s) => s.in_stock);
        const sameDayQuick = !printed && added && String(v.date ?? "") >= new Date(del.at).toISOString().slice(0, 10)
          && new Date(del.at).getTime() - new Date(added.at).getTime() <= 60 * 60_000;
        const instead = !resold && !returned && live && !sameDayQuick;
        ev.push({ at: del.at, tone: instead || !resold ? "bad" : "edit", machine: del.machine,
          title: instead ? `مسح بدل رجوع: انمسحت ${head} والقطعة رجعت للمخزون بلا فاتورة رجوع`
            : resold ? `انمسحت ${head} — وتسجّلت بعدها في فاتورة ${resold.no}`
            : sameDayQuick && live ? `اتلغت ${head} قبل ما تتطبع (إلغاء عند الكاشير)` : `انمسحت ${head} — والقطعة مش في المخزون`,
          lines: [...lines, ...(instead ? ["البيع ولّى كأنه ما صارش: لازم فاتورة رجوع، مش مسح الفاتورة."] : [])] });
      } else {
        ev.push({ at: v.seen, tone: "bad", title: `القطعة كانت في ${head} — وتشالت منها`, lines });
      }
    } else if (cur.line && (Number(cur.line.grams) !== Number(v.line?.grams) || Number(cur.line.amount_dirhams) !== Number(v.line?.amount_dirhams))) {
      ev.push({ at: v.seen, tone: "edit", title: `قبل التعديل في ${head}`,
        lines: [`كانت ${v.line?.grams ?? "—"} جم بـ ${ld(v.line?.amount_dirhams)} ← ولّت ${cur.line.grams} جم بـ ${ld(cur.line.amount_dirhams)}`] });
    }
  }

  // تبديلات مخزون أمارسوفت (من 29 نوفمبر 2026).
  for (const c of h.changes) {
    if (c.event === "appeared") ev.push({ at: c.at, tone: "in", title: `ظهرت في مخزون ${branchLabel(c.branch)}`, lines: [`الوزن ${c.changes?.grams ?? "—"} · المورد ${c.changes?.supplier ?? "—"}`] });
    else if (c.event === "removed") ev.push({ at: c.at, tone: "bad", title: `انشالت من مخزون ${branchLabel(c.branch)}` });
    else {
      const ch = (c.changes ?? {}) as Record<string, [unknown, unknown]>;
      const outNow = ch.in_stock && ch.in_stock[1] === false;
      const backNow = ch.in_stock && ch.in_stock[1] === true;
      ev.push({ at: c.at, tone: outNow ? "bad" : backNow ? "good" : "edit",
        title: outNow ? `طلعت من مخزون ${branchLabel(c.branch)}` : backNow ? `رجعت لمخزون ${branchLabel(c.branch)}` : `تبدّلت في مخزون ${branchLabel(c.branch)}`,
        lines: Object.entries(ch).map(([f, [a, b]]) => `${FIELD[f] ?? f}: ${val(f, a)} ← ${val(f, b)}`) });
    }
  }

  // التطبيق.
  for (const p of h.app) {
    ev.push({ at: p.created_at, tone: "info", title: `تسجّلت في التطبيق: ${p.name ?? "—"}`, who: p.created_by, lines: [`${p.weight ?? "—"} جم · ${p.branch ?? "—"} · الحالة توا: ${p.status}`] });
    for (const s of p.sales ?? []) {
      ev.push({ at: s.at, tone: "out", title: `تباعت من التطبيق${s.invoice ? ` (فاتورة ${s.invoice})` : ""}`, who: s.by, lines: s.price ? [`السعر ${Number(s.price).toLocaleString("en-US")} د.ل`] : undefined });
      if (s.returned_at) ev.push({ at: s.returned_at, tone: "good", title: "رجعت في التطبيق", who: s.returned_by, lines: s.reason ? [`السبب: ${s.reason}`] : undefined });
    }
    for (const t of p.transfers ?? []) {
      ev.push({ at: t.at, tone: "out", title: `طلب تحويل في التطبيق: ${t.from ?? "—"} ← ${t.to ?? "—"} (${t.status})`, who: t.by, lines: t.reason ? [`السبب: ${t.reason}`] : undefined });
      if (t.received_at) ev.push({ at: t.received_at, tone: "in", title: `استلم التحويل في ${t.to ?? "—"}`, who: t.received_by });
    }
    for (const r of p.reservations ?? []) ev.push({ at: r.at, tone: "info", title: `انحجزت لـ ${r.customer ?? "زبون"} (${r.status})`, who: r.by });
  }
  for (const s of h.scans) ev.push({ at: s.at, tone: "info", title: `انمسحت في الجرد في ${branchLabel(s.branch)}`, who: s.by });
  for (const r of h.reports) ev.push({ at: r.at, tone: "bad", title: `بلاغ: ما تتباعش في ${branchLabel(r.branch)}`, who: r.by, lines: r.note ? [`«${r.note}»`] : undefined });
  if (h.note) ev.push({ at: h.note.at, tone: "info", title: `الإدارة: ${h.note.status}${h.note.note ? ` — ${h.note.note}` : ""}`, who: h.note.by });

  ev.sort((a, b) => (a.dateOnly ? `${a.at}T00:00` : a.at).localeCompare(b.dateOnly ? `${b.at}T00:00` : b.at));

  // الملخص: وين هي توا، كم مرة تباعت ورجعت — والرجوع بالذات (لو حد قال «رجعت»).
  const live = h.stock.filter((s) => s.in_stock);
  const sales = h.invoices.filter((i) => i.kind === "sale" && !i.deleted);
  const returns = h.invoices.filter((i) => i.kind === "return" && !i.deleted);
  const appReturns = h.app.flatMap((p) => (p.sales ?? []).filter((s: Json) => s.returned_at));
  const summary = [
    live.length ? `توا في مخزون أمارسوفت: ${live.map((s) => `${branchLabel(s.branch_code)} (${s.grams} جم)`).join("، ")}` : "توا: مش موجودة في مخزون أمارسوفت في حتى فرع",
    `تباعت ${sales.length} مرة${sales.length ? ` — آخرها فاتورة ${sales[sales.length - 1].no} في ${branchLabel(sales[sales.length - 1].branch)}` : ""}`,
    returns.length ? `فواتير رجوع: ${returns.map((r) => `${r.no} (${branchLabel(r.branch)})`).join("، ")}` : "فواتير رجوع: ما فيش ولا وحدة",
  ];
  const warn: string[] = [];
  if (sales.length && !returns.length && !appReturns.length) warn.push("القطعة تباعت وما فيش ولا فاتورة رجوع بيها في أمارسوفت ولا التطبيق — لو حد قال «رجعت»، الرجوع ما تسجّلش.");
  if (sales.length && live.length && !returns.length) warn.push("غريبة: القطعة متباعة وأمارسوفت يقول موجودة — يا الباركود مكرّر، يا رجعت بلا فاتورة رجوع.");
  if (h.entry.some((e) => e.status === "D")) warn.push("مستند إدخالها انمسح — شوف السطر الأحمر تحت (امتى ومن أنهي جهاز).");
  return { events: ev, summary, warn };
}

export default function PieceHistory({ tag }: { tag: string }) {
  const { roles } = useAuth();
  const qc = useQueryClient();
  const isAdmin = roles.includes("admin");
  const q = useQuery({
    queryKey: ["stock-tag-history", tag],
    queryFn: async () => {
      const { data, error } = await sb.rpc("stock_tag_history", { p_tag: tag });
      if (error) throw error;
      return data as H;
    },
  });
  const nameMachine = useMutation({
    mutationFn: async (p: { machine: string; person: string }) => {
      const { error } = p.person
        ? await sb.from("amarsoft_machines").upsert({ machine: p.machine, person: p.person, updated_at: new Date().toISOString() })
        : await sb.from("amarsoft_machines").delete().eq("machine", p.machine);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("تسجّل"); qc.invalidateQueries({ queryKey: ["stock-tag-history"] }); qc.invalidateQueries({ queryKey: ["stock-issues"] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  const v = useMemo(() => (q.data ? build(q.data) : null), [q.data]);

  if (q.isLoading) return <div className="flex justify-center py-6"><Loader2 className="size-5 animate-spin text-primary" /></div>;
  if (q.error || !q.data || !v) return null;
  const machines = q.data.machines ?? {};
  const who = (m: string | null | undefined) => {
    const k = machineKey(m);
    if (!k) return null;
    return (
      <span className="inline-flex items-center gap-1">
        جهاز <b dir="ltr">{k}</b>{machines[k] && <> = <b>{machines[k]}</b></>}
        {isAdmin && (
          <button type="button" aria-label="سمّي الجهاز" className="text-muted-foreground" onClick={() => {
            const p = window.prompt(`مين يستعمل الجهاز ${k} في أمارسوفت؟ (فاضي = امسح الاسم)`, machines[k] ?? "");
            if (p !== null) nameMachine.mutate({ machine: k, person: p.trim() });
          }}><PencilLine className="size-3" /></button>
        )}
      </span>
    );
  };
  // الأجهزة اللي مسّت القطعة، وكم مرة.
  const touched = new Map<string, number>();
  for (const e of v.events) if (e.machine) touched.set(machineKey(e.machine), (touched.get(machineKey(e.machine)) ?? 0) + 1);

  return (
    <Card className="p-3 space-y-3">
      <p className="font-bold">سجل القطعة كامل</p>
      <div className="space-y-0.5 text-sm">
        {v.summary.map((s, i) => <p key={i}>{s}</p>)}
        {!!touched.size && (
          <p className="text-xs text-muted-foreground">مسّها في أمارسوفت: {[...touched.entries()].map(([k, n]) => `${k}${machines[k] ? ` (${machines[k]})` : ""} ×${n}`).join("، ")}</p>
        )}
      </div>
      {v.warn.map((w, i) => <p key={i} className="rounded-lg bg-red-50 p-2 text-xs font-semibold text-red-900 dark:bg-red-950/40 dark:text-red-200">{w}</p>)}

      <ol className="relative space-y-3 border-r-2 border-muted pr-4">
        {v.events.map((e, i) => (
          <li key={i} className="relative">
            <span className={`absolute -right-[1.4rem] top-1.5 size-3 rounded-full ring-2 ring-background ${DOT[e.tone]}`} />
            <p className="text-[11px] text-muted-foreground">{fmt(e.at, e.dateOnly)}</p>
            <p className={`text-sm font-semibold ${e.tone === "bad" ? "text-red-700 dark:text-red-300" : ""}`}>{e.title}</p>
            {e.lines?.map((l, j) => <p key={j} className="text-xs text-muted-foreground">{l}</p>)}
            {(e.machine || e.who) && <p className="text-xs">{e.machine ? who(e.machine) : <>بواسطة <b>{e.who}</b></>}</p>}
          </li>
        ))}
      </ol>
      <p className="text-[11px] text-muted-foreground">
        المصدر: مخزون أمارسوفت، ومستندات وفواتير أمارسوفت (مع الجهاز اللي سجّل)، والتطبيق. تبديلات المخزون (الوزن، طلعت، رجعت) تتسجّل من 29 نوفمبر 2026.
        أمارسوفت يبعت اسم الجهاز بس — {isAdmin ? "اضغط ✎ جنب الجهاز وسمّيه باسم اللي يستعمله." : "المدير العام يقدر يسمّي الأجهزة."}
      </p>
    </Card>
  );
}

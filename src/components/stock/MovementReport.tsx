// «كل الناقص»: لكل فرع، القطع اللي في الفرع حسب حركاتها في أمارسوفت (إدخال، استلام، بيع، تحويل، رجوع —
// مش رصيد أمارسوفت المخزّن اللي فيه أغلاط) مقارنة بالقطع المسجّلة في التطبيق:
//   ناقصة = في الفرع ومش مسجّلة في التطبيق (دوّر عليها وسجّلها؛ اللي يفضل بعد الجرد ضايع)،
//   مسجّلة وتباعت = في التطبيق «متاحة» والحركات تقول تباعت ولا تحوّلت،
//   وأغلاط رصيد أمارسوفت في الاتجاهين (عشان يعيدوا احتسابه). البيانات من دالة stock_movement_report.
import { useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Download, Loader2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { sb, branchLabel, formatTripoli } from "@/lib/amarsoft";
import { moveLabel } from "@/lib/stockIssues";

type Piece = { tag: string; type_name: string | null; karat: string | null; grams: number | null; received_on?: string | null;
  mv_last_type: string | null; mv_last_no: string | null; mv_last_on: string | null; amar_in?: boolean };
type AppGone = Piece & { id: string; name: string; now_in: string[] | null };
type Report = { synced_at: string | null; in_branch: number; in_grams: number; amar_in_branch: number; registered: number;
  missing: Piece[]; app_gone: AppGone[]; amar_in: Piece[]; amar_out: Piece[] };

const BRANCHES = ["01", "02", "03", "05"];
const kg = (g: number) => (g >= 1000 ? `${(g / 1000).toFixed(1)} كجم` : `${Math.round(g)} جم`);
const PAGE = 200;

function downloadCsv(branch: string, rows: Piece[]) {
  const head = ["الباركود", "النوع", "العيار", "الوزن", "دخلت", "آخر حركة"];
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const body = rows.map((r) => [r.tag, r.type_name, r.karat, r.grams, r.received_on, moveLabel(r.mv_last_type, r.mv_last_no, r.mv_last_on)].map(esc).join(","));
  const blob = new Blob(["\uFEFF" + [head.map(esc).join(","), ...body].join("\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `ناقصة-${branchLabel(branch)}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

function Row({ p, extra }: { p: Piece; extra?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-2 py-2 text-sm">
      <div className="min-w-0">
        <Link to={`/check?tag=${p.tag}`} dir="ltr" className="font-bold tabular-nums underline-offset-2 hover:underline">{p.tag}</Link>
        <p className="truncate text-xs text-muted-foreground">{p.type_name ?? "—"} · عيار {p.karat ?? "—"} · آخر حركة: {moveLabel(p.mv_last_type, p.mv_last_no, p.mv_last_on)}</p>
        {extra}
      </div>
      <span className="shrink-0 font-semibold tabular-nums">{p.grams ?? "—"} جم</span>
    </div>
  );
}

export default function MovementReport() {
  const [branch, setBranch] = useState("01");
  const [q, setQ] = useState("");
  const [shown, setShown] = useState(PAGE);
  const { data, isLoading, error } = useQuery({
    queryKey: ["stock-movement-report", branch],
    queryFn: async () => {
      const { data, error } = await sb.rpc("stock_movement_report", { p_branch: branch });
      if (error) throw error;
      return data as Report;
    },
  });
  const missing = useMemo(() => {
    const s = q.trim();
    const list = data?.missing ?? [];
    return s ? list.filter((p) => p.tag.includes(s.replace(/\D/g, "") || "\u0000") || (p.type_name ?? "").includes(s)) : list;
  }, [data, q]);
  // أكثر الأنواع الناقصة — يساعد تعرف وين تدوّر.
  const types = useMemo(() => {
    const m = new Map<string, { n: number; g: number }>();
    for (const p of data?.missing ?? []) { const k = `${p.type_name ?? "—"} ${p.karat ?? ""}`.trim(); const x = m.get(k) ?? { n: 0, g: 0 }; x.n++; x.g += p.grams ?? 0; m.set(k, x); }
    return [...m.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 8);
  }, [data]);
  const missingGrams = useMemo(() => missing.reduce((s, p) => s + (p.grams ?? 0), 0), [missing]);

  return (
    <div className="space-y-3">
      <div className="flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
        {BRANCHES.map((b) => <Button key={b} size="sm" className="shrink-0" variant={branch === b ? "default" : "outline"} onClick={() => { setBranch(b); setShown(PAGE); }}>{branchLabel(b)}</Button>)}
      </div>

      {isLoading ? <div className="flex justify-center py-12"><Loader2 className="size-6 animate-spin text-primary" /></div>
        : error ? <Card className="p-4 text-sm text-destructive">ما قدرناش نجيبو القائمة: {(error as Error).message}</Card>
        : data && (<>
          <div className="grid grid-cols-2 gap-2">
            <Card className="p-3"><p className="text-2xl font-black">{data.in_branch}</p><p className="text-xs text-muted-foreground">قطعة في الفرع حسب حركاتها · {kg(data.in_grams)}</p></Card>
            <Card className="p-3"><p className="text-2xl font-black">{data.registered}</p><p className="text-xs text-muted-foreground">منها مسجّلة في التطبيق</p></Card>
            <Card className="p-3"><p className={`text-2xl font-black ${data.missing.length ? "text-red-600 dark:text-red-400" : ""}`}>{data.missing.length}</p><p className="text-xs text-muted-foreground">ناقصة: مش مسجّلة في التطبيق</p></Card>
            <Card className="p-3"><p className={`text-2xl font-black ${data.app_gone.length ? "text-amber-600 dark:text-amber-400" : ""}`}>{data.app_gone.length}</p><p className="text-xs text-muted-foreground">في التطبيق «متاحة» والحركات تقول طلعت</p></Card>
          </div>
          <p className="text-xs text-muted-foreground">
            الحساب من حركات أمارسوفت نفسها (إدخال، استلام، بيع، تحويل، رجوع؛ المستندات الممسوحة ما تنحسبش)، مش من رصيده المخزّن —
            رصيد أمارسوفت يقول {data.amar_in_branch} قطعة. آخر تحديث: {formatTripoli(data.synced_at)}.
          </p>

          {!!data.app_gone.length && (
            <Card className="p-3 space-y-1">
              <p className="font-bold">مسجّلة في التطبيق والحركات تقول طلعت ({data.app_gone.length})</p>
              <p className="text-[11px] text-muted-foreground">لو القطعة في المحل: يا رجعت من غير فاتورة رجوع، يا الفاتورة غلط — سجّل رجوع في أمارسوفت. لو مش في المحل: اقفلها في التطبيق.</p>
              <div className="divide-y">
                {data.app_gone.map((p) => (
                  <Row key={p.tag} p={p} extra={<p className="text-xs"><Link to={`/products/${p.id}`} className="underline">{p.name}</Link>{p.now_in?.length ? ` · الحركات تقول هي في ${p.now_in.map(branchLabel).join("، ")}` : ""}</p>} />
                ))}
              </div>
            </Card>
          )}

          <Card className="p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="font-bold">ناقصة: في الفرع ومش مسجّلة ({missing.length} · {kg(missingGrams)})</p>
              <Button size="sm" variant="outline" className="h-8 gap-1" disabled={!missing.length} onClick={() => downloadCsv(branch, missing)}><Download className="size-4" />Excel</Button>
            </div>
            <p className="text-[11px] text-muted-foreground">دوّر على كل قطعة وسجّلها في التطبيق (الأثقل فوق). اللي يفضل بعد ما تكمّل الجرد — هذي القطع الضايعة.</p>
            {!!types.length && (
              <div className="flex flex-wrap gap-1">
                {types.map(([k, x]) => (
                  <button key={k} type="button" onClick={() => setQ(q === k.split(" ")[0] ? "" : k.split(" ")[0])} className={`rounded-full border px-2 py-0.5 text-[11px] ${q && k.startsWith(q) ? "bg-primary text-primary-foreground" : ""}`}>{k}: {x.n}</button>
                ))}
              </div>
            )}
            <Input value={q} onChange={(e) => { setQ(e.target.value); setShown(PAGE); }} placeholder="دوّر برقم ولا بنوع (خاتم، طقم…)" className="h-9" />
            <div className="divide-y">
              {missing.slice(0, shown).map((p) => <Row key={p.tag} p={p} />)}
              {!missing.length && <p className="py-4 text-center text-sm text-muted-foreground">ما فيش — كل قطع الفرع مسجّلة.</p>}
            </div>
            {missing.length > shown && <Button variant="outline" className="w-full" onClick={() => setShown(shown + PAGE)}>أكثر ({missing.length - shown} باقيات)</Button>}
          </Card>

          <Card className="p-3 space-y-2">
            <p className="font-bold">أغلاط رصيد أمارسوفت المخزّن</p>
            <p className="text-[11px] text-muted-foreground">أمارسوفت يبيع ويقول «No Stock» حسب رصيده المخزّن، والرصيد هذا ما يطابقش حركاته. اطلب من أمارسوفت يعيدوا احتساب الأرصدة.</p>
            {([["amar_out", "أمارسوفت يقول مش موجودة، والحركات تقول في الفرع", data.amar_out], ["amar_in", "أمارسوفت يقول موجودة، والحركات تقول تباعت ولا تحوّلت", data.amar_in]] as const).map(([k, label, list]) => (
              <details key={k} className="text-sm">
                <summary className="cursor-pointer">{label} ({list.length})</summary>
                <div className="divide-y ps-2">{list.slice(0, 300).map((p) => <Row key={p.tag} p={p} />)}</div>
              </details>
            ))}
          </Card>
        </>)}
    </div>
  );
}

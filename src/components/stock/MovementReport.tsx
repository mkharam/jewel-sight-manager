// آ«ظƒظ„ ط§ظ„ظ†ط§ظ‚طµآ»: ظ„ظƒظ„ ظپط±ط¹طŒ ط§ظ„ظ‚ط·ط¹ ط§ظ„ظ„ظٹ ظپظٹ ط§ظ„ظپط±ط¹ ط­ط³ط¨ ط­ط±ظƒط§طھظ‡ط§ ظپظٹ ط£ظ…ط§ط±ط³ظˆظپطھ (ط¥ط¯ط®ط§ظ„طŒ ط§ط³طھظ„ط§ظ…طŒ ط¨ظٹط¹طŒ طھط­ظˆظٹظ„طŒ ط±ط¬ظˆط¹ â€”
// ظ…ط´ ط±طµظٹط¯ ط£ظ…ط§ط±ط³ظˆظپطھ ط§ظ„ظ…ط®ط²ظ‘ظ† ط§ظ„ظ„ظٹ ظپظٹظ‡ ط£ط؛ظ„ط§ط·) ظ…ظ‚ط§ط±ظ†ط© ط¨ط§ظ„ظ‚ط·ط¹ ط§ظ„ظ…ط³ط¬ظ‘ظ„ط© ظپظٹ ط§ظ„طھط·ط¨ظٹظ‚:
//   ظ†ط§ظ‚طµط© = ظپظٹ ط§ظ„ظپط±ط¹ ظˆظ…ط´ ظ…ط³ط¬ظ‘ظ„ط© ظپظٹ ط§ظ„طھط·ط¨ظٹظ‚ (ط¯ظˆظ‘ط± ط¹ظ„ظٹظ‡ط§ ظˆط³ط¬ظ‘ظ„ظ‡ط§ط› ط§ظ„ظ„ظٹ ظٹظپط¶ظ„ ط¨ط¹ط¯ ط§ظ„ط¬ط±ط¯ ط¶ط§ظٹط¹)طŒ
//   ظ…ط³ط¬ظ‘ظ„ط© ظˆطھط¨ط§ط¹طھ = ظپظٹ ط§ظ„طھط·ط¨ظٹظ‚ آ«ظ…طھط§ط­ط©آ» ظˆط§ظ„ط­ط±ظƒط§طھ طھظ‚ظˆظ„ طھط¨ط§ط¹طھ ظˆظ„ط§ طھط­ظˆظ‘ظ„طھطŒ
//   ظˆط£ط؛ظ„ط§ط· ط±طµظٹط¯ ط£ظ…ط§ط±ط³ظˆظپطھ ظپظٹ ط§ظ„ط§طھط¬ط§ظ‡ظٹظ† (ط¹ط´ط§ظ† ظٹط¹ظٹط¯ظˆط§ ط§ط­طھط³ط§ط¨ظ‡). ط§ظ„ط¨ظٹط§ظ†ط§طھ ظ…ظ† ط¯ط§ظ„ط© stock_movement_report.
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
const kg = (g: number) => (g >= 1000 ? `${(g / 1000).toFixed(1)} ظƒط¬ظ…` : `${Math.round(g)} ط¬ظ…`);
const PAGE = 200;

function downloadCsv(branch: string, rows: Piece[]) {
  const head = ["ط§ظ„ط¨ط§ط±ظƒظˆط¯", "ط§ظ„ظ†ظˆط¹", "ط§ظ„ط¹ظٹط§ط±", "ط§ظ„ظˆط²ظ†", "ط¯ط®ظ„طھ", "ط¢ط®ط± ط­ط±ظƒط©"];
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const body = rows.map((r) => [r.tag, r.type_name, r.karat, r.grams, r.received_on, moveLabel(r.mv_last_type, r.mv_last_no, r.mv_last_on)].map(esc).join(","));
  const blob = new Blob(["\uFEFF" + [head.map(esc).join(","), ...body].join("\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `ظ†ط§ظ‚طµط©-${branchLabel(branch)}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

function Row({ p, extra }: { p: Piece; extra?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-2 py-2 text-sm">
      <div className="min-w-0">
        <Link to={`/check?tag=${p.tag}`} dir="ltr" className="font-bold tabular-nums underline-offset-2 hover:underline">{p.tag}</Link>
        <p className="truncate text-xs text-muted-foreground">{p.type_name ?? "â€”"} آ· ط¹ظٹط§ط± {p.karat ?? "â€”"} آ· ط¢ط®ط± ط­ط±ظƒط©: {moveLabel(p.mv_last_type, p.mv_last_no, p.mv_last_on)}</p>
        {extra}
      </div>
      <span className="shrink-0 font-semibold tabular-nums">{p.grams ?? "â€”"} ط¬ظ…</span>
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
  // ط£ظƒط«ط± ط§ظ„ط£ظ†ظˆط§ط¹ ط§ظ„ظ†ط§ظ‚طµط© â€” ظٹط³ط§ط¹ط¯ طھط¹ط±ظپ ظˆظٹظ† طھط¯ظˆظ‘ط±.
  const types = useMemo(() => {
    const m = new Map<string, { n: number; g: number }>();
    for (const p of data?.missing ?? []) { const k = `${p.type_name ?? "â€”"} ${p.karat ?? ""}`.trim(); const x = m.get(k) ?? { n: 0, g: 0 }; x.n++; x.g += p.grams ?? 0; m.set(k, x); }
    return [...m.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 8);
  }, [data]);
  const missingGrams = useMemo(() => missing.reduce((s, p) => s + (p.grams ?? 0), 0), [missing]);

  return (
    <div className="space-y-3">
      <div className="flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
        {BRANCHES.map((b) => <Button key={b} size="sm" className="shrink-0" variant={branch === b ? "default" : "outline"} onClick={() => { setBranch(b); setShown(PAGE); }}>{branchLabel(b)}</Button>)}
      </div>

      {isLoading ? <div className="flex justify-center py-12"><Loader2 className="size-6 animate-spin text-primary" /></div>
        : error ? <Card className="p-4 text-sm text-destructive">ظ…ط§ ظ‚ط¯ط±ظ†ط§ط´ ظ†ط¬ظٹط¨ظˆ ط§ظ„ظ‚ط§ط¦ظ…ط©: {(error as Error).message}</Card>
        : data && (<>
          <div className="grid grid-cols-2 gap-2">
            <Card className="p-3"><p className="text-2xl font-black">{data.in_branch}</p><p className="text-xs text-muted-foreground">ظ‚ط·ط¹ط© ظپظٹ ط§ظ„ظپط±ط¹ ط­ط³ط¨ ط­ط±ظƒط§طھظ‡ط§ آ· {kg(data.in_grams)}</p></Card>
            <Card className="p-3"><p className="text-2xl font-black">{data.registered}</p><p className="text-xs text-muted-foreground">ظ…ظ†ظ‡ط§ ظ…ط³ط¬ظ‘ظ„ط© ظپظٹ ط§ظ„طھط·ط¨ظٹظ‚</p></Card>
            <Card className="p-3"><p className={`text-2xl font-black ${data.missing.length ? "text-red-600 dark:text-red-400" : ""}`}>{data.missing.length}</p><p className="text-xs text-muted-foreground">ظ†ط§ظ‚طµط©: ظ…ط´ ظ…ط³ط¬ظ‘ظ„ط© ظپظٹ ط§ظ„طھط·ط¨ظٹظ‚</p></Card>
            <Card className="p-3"><p className={`text-2xl font-black ${data.app_gone.length ? "text-amber-600 dark:text-amber-400" : ""}`}>{data.app_gone.length}</p><p className="text-xs text-muted-foreground">ظپظٹ ط§ظ„طھط·ط¨ظٹظ‚ آ«ظ…طھط§ط­ط©آ» ظˆط§ظ„ط­ط±ظƒط§طھ طھظ‚ظˆظ„ ط·ظ„ط¹طھ</p></Card>
          </div>
          <p className="text-xs text-muted-foreground">
            ط§ظ„ط­ط³ط§ط¨ ظ…ظ† ط­ط±ظƒط§طھ ط£ظ…ط§ط±ط³ظˆظپطھ ظ†ظپط³ظ‡ط§ (ط¥ط¯ط®ط§ظ„طŒ ط§ط³طھظ„ط§ظ…طŒ ط¨ظٹط¹طŒ طھط­ظˆظٹظ„طŒ ط±ط¬ظˆط¹ط› ط§ظ„ظ…ط³طھظ†ط¯ط§طھ ط§ظ„ظ…ظ…ط³ظˆط­ط© ظ…ط§ طھظ†ط­ط³ط¨ط´)طŒ ظ…ط´ ظ…ظ† ط±طµظٹط¯ظ‡ ط§ظ„ظ…ط®ط²ظ‘ظ† â€”
            ط±طµظٹط¯ ط£ظ…ط§ط±ط³ظˆظپطھ ظٹظ‚ظˆظ„ {data.amar_in_branch} ظ‚ط·ط¹ط©. ط¢ط®ط± طھط­ط¯ظٹط«: {formatTripoli(data.synced_at)}.
          </p>

          {!!data.app_gone.length && (
            <Card className="p-3 space-y-1">
              <p className="font-bold">ظ…ط³ط¬ظ‘ظ„ط© ظپظٹ ط§ظ„طھط·ط¨ظٹظ‚ ظˆط§ظ„ط­ط±ظƒط§طھ طھظ‚ظˆظ„ ط·ظ„ط¹طھ ({data.app_gone.length})</p>
              <p className="text-[11px] text-muted-foreground">ظ„ظˆ ط§ظ„ظ‚ط·ط¹ط© ظپظٹ ط§ظ„ظ…ط­ظ„: ظٹط§ ط±ط¬ط¹طھ ظ…ظ† ط؛ظٹط± ظپط§طھظˆط±ط© ط±ط¬ظˆط¹طŒ ظٹط§ ط§ظ„ظپط§طھظˆط±ط© ط؛ظ„ط· â€” ط³ط¬ظ‘ظ„ ط±ط¬ظˆط¹ ظپظٹ ط£ظ…ط§ط±ط³ظˆظپطھ. ظ„ظˆ ظ…ط´ ظپظٹ ط§ظ„ظ…ط­ظ„: ط§ظ‚ظپظ„ظ‡ط§ ظپظٹ ط§ظ„طھط·ط¨ظٹظ‚.</p>
              <div className="divide-y">
                {data.app_gone.map((p) => (
                  <Row key={p.tag} p={p} extra={<p className="text-xs"><Link to={`/products/${p.id}`} className="underline">{p.name}</Link>{p.now_in?.length ? ` آ· ط§ظ„ط­ط±ظƒط§طھ طھظ‚ظˆظ„ ظ‡ظٹ ظپظٹ ${p.now_in.map(branchLabel).join("طŒ ")}` : ""}</p>} />
                ))}
              </div>
            </Card>
          )}

          <Card className="p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="font-bold">ظ†ط§ظ‚طµط©: ظپظٹ ط§ظ„ظپط±ط¹ ظˆظ…ط´ ظ…ط³ط¬ظ‘ظ„ط© ({missing.length} آ· {kg(missingGrams)})</p>
              <Button size="sm" variant="outline" className="h-8 gap-1" disabled={!missing.length} onClick={() => downloadCsv(branch, missing)}><Download className="size-4" />Excel</Button>
            </div>
            <p className="text-[11px] text-muted-foreground">ط¯ظˆظ‘ط± ط¹ظ„ظ‰ ظƒظ„ ظ‚ط·ط¹ط© ظˆط³ط¬ظ‘ظ„ظ‡ط§ ظپظٹ ط§ظ„طھط·ط¨ظٹظ‚ (ط§ظ„ط£ط«ظ‚ظ„ ظپظˆظ‚). ط§ظ„ظ„ظٹ ظٹظپط¶ظ„ ط¨ط¹ط¯ ظ…ط§ طھظƒظ…ظ‘ظ„ ط§ظ„ط¬ط±ط¯ â€” ظ‡ط°ظٹ ط§ظ„ظ‚ط·ط¹ ط§ظ„ط¶ط§ظٹط¹ط©.</p>
            {!!types.length && (
              <div className="flex flex-wrap gap-1">
                {types.map(([k, x]) => (
                  <button key={k} type="button" onClick={() => setQ(q === k.split(" ")[0] ? "" : k.split(" ")[0])} className={`rounded-full border px-2 py-0.5 text-[11px] ${q && k.startsWith(q) ? "bg-primary text-primary-foreground" : ""}`}>{k}: {x.n}</button>
                ))}
              </div>
            )}
            <Input value={q} onChange={(e) => { setQ(e.target.value); setShown(PAGE); }} placeholder="ط¯ظˆظ‘ط± ط¨ط±ظ‚ظ… ظˆظ„ط§ ط¨ظ†ظˆط¹ (ط®ط§طھظ…طŒ ط·ظ‚ظ…â€¦)" className="h-9" />
            <div className="divide-y">
              {missing.slice(0, shown).map((p) => <Row key={p.tag} p={p} />)}
              {!missing.length && <p className="py-4 text-center text-sm text-muted-foreground">ظ…ط§ ظپظٹط´ â€” ظƒظ„ ظ‚ط·ط¹ ط§ظ„ظپط±ط¹ ظ…ط³ط¬ظ‘ظ„ط©.</p>}
            </div>
            {missing.length > shown && <Button variant="outline" className="w-full" onClick={() => setShown(shown + PAGE)}>ط£ظƒط«ط± ({missing.length - shown} ط¨ط§ظ‚ظٹط§طھ)</Button>}
          </Card>

          <Card className="p-3 space-y-2">
            <p className="font-bold">ط£ط؛ظ„ط§ط· ط±طµظٹط¯ ط£ظ…ط§ط±ط³ظˆظپطھ ط§ظ„ظ…ط®ط²ظ‘ظ†</p>
            <p className="text-[11px] text-muted-foreground">ط£ظ…ط§ط±ط³ظˆظپطھ ظٹط¨ظٹط¹ ظˆظٹظ‚ظˆظ„ آ«No Stockآ» ط­ط³ط¨ ط±طµظٹط¯ظ‡ ط§ظ„ظ…ط®ط²ظ‘ظ†طŒ ظˆط§ظ„ط±طµظٹط¯ ظ‡ط°ط§ ظ…ط§ ظٹط·ط§ط¨ظ‚ط´ ط­ط±ظƒط§طھظ‡. ط§ط·ظ„ط¨ ظ…ظ† ط£ظ…ط§ط±ط³ظˆظپطھ ظٹط¹ظٹط¯ظˆط§ ط§ط­طھط³ط§ط¨ ط§ظ„ط£ط±طµط¯ط©.</p>
            {([["amar_out", "ط£ظ…ط§ط±ط³ظˆظپطھ ظٹظ‚ظˆظ„ ظ…ط´ ظ…ظˆط¬ظˆط¯ط©طŒ ظˆط§ظ„ط­ط±ظƒط§طھ طھظ‚ظˆظ„ ظپظٹ ط§ظ„ظپط±ط¹", data.amar_out], ["amar_in", "ط£ظ…ط§ط±ط³ظˆظپطھ ظٹظ‚ظˆظ„ ظ…ظˆط¬ظˆط¯ط©طŒ ظˆط§ظ„ط­ط±ظƒط§طھ طھظ‚ظˆظ„ طھط¨ط§ط¹طھ ظˆظ„ط§ طھط­ظˆظ‘ظ„طھ", data.amar_in]] as const).map(([k, label, list]) => (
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

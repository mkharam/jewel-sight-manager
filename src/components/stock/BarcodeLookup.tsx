// بحث الرئيسية بالباركود: لما الموظف يكتب أرقام (3 ولا أكثر)، نعرضو القطع اللي في أمارسوفت بالباركود هذا —
// موجودة ولا لا (من حركاتها، زي شاشة البيع)، وعندها صورة في التطبيق ولا لا. البيانات من stock_barcode_lookup().
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Camera, CameraOff } from "lucide-react";
import { sb, branchLabel } from "@/lib/amarsoft";
import { getThumbUrl } from "@/lib/constants";

type Hit = {
  tag: string; type: string | null; karat: string | null; grams: number | null; received_on: string | null;
  present_in: string[] | null; home: string;
  product: { id: string; sku: string | null; name: string | null; status: string; img: { s: string; t: string | null } | null } | null;
};

const barcodeDigits = (q: string) => {
  const t = q.trim();
  return /^[\d\s-]+$/.test(t) ? t.replace(/\D/g, "") : "";
};

export default function BarcodeLookup({ q }: { q: string }) {
  const d = barcodeDigits(q);
  const { data, isFetching } = useQuery({
    queryKey: ["barcode-lookup", d],
    enabled: d.length >= 3,
    queryFn: async () => {
      const { data, error } = await sb.rpc("stock_barcode_lookup", { p_q: d, p_limit: 8 });
      if (error) throw error;
      return (data ?? []) as Hit[];
    },
    staleTime: 30_000,
  });
  if (d.length < 3) return null;
  if (!data) return isFetching ? <p className="px-1 text-xs text-muted-foreground">ندوّر في أمارسوفت…</p> : null;
  if (!data.length) return <p className="px-1 text-xs text-muted-foreground">ما فيش باركود في أمارسوفت فيه «{d}».</p>;

  return (
    <div className="space-y-1.5 rounded-2xl border bg-card p-2.5 shadow-card">
      <p className="px-1 text-xs font-bold text-muted-foreground">في أمارسوفت ({data.length})</p>
      {data.map((h) => {
        const p = h.product;
        const thumb = p?.img ? getThumbUrl({ storage_path: p.img.s, thumb_path: p.img.t }) : null;
        const present = h.present_in?.length ? h.present_in : null;
        return (
          <div key={h.tag} className="flex items-center gap-2.5 rounded-xl border px-2 py-1.5">
            {thumb
              ? <img src={thumb} alt={p?.name ?? h.tag} loading="lazy" className="size-12 shrink-0 rounded-lg border object-cover" />
              : <div className="flex size-12 shrink-0 items-center justify-center rounded-lg border border-dashed text-muted-foreground"><CameraOff className="size-5" /></div>}
            <div className="min-w-0 flex-1 text-xs">
              <p className="text-sm">
                <Link to={`/check?tag=${h.tag}`} dir="ltr" className="font-bold tabular-nums hover:underline">{h.tag}</Link>
                <span className="text-muted-foreground"> · {h.type ?? "—"} · عيار {h.karat ?? "—"} · {h.grams ?? "—"} جم</span>
              </p>
              <p className={present ? "text-emerald-600 dark:text-emerald-400" : "text-destructive"}>
                {present ? `موجودة في ${present.map(branchLabel).join("، ")}` : `مش في المخزون (${branchLabel(h.home)})`}
              </p>
              {p ? (
                <Link to={`/products/${p.id}`} className="inline-flex items-center gap-1 font-semibold text-primary hover:underline">
                  <Camera className="size-3.5" /> {thumb ? "عندها صورة" : "مسجّلة بلا صورة"}{p.sku ? ` · ${p.sku}` : ""}{p.status === "sold" ? " · مبيوعة في التطبيق" : ""}
                </Link>
              ) : (
                <p className="inline-flex items-center gap-1 font-semibold text-amber-600 dark:text-amber-400"><CameraOff className="size-3.5" /> ما عندهاش صورة في التطبيق</p>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// حالة القطعة في مخزون أمارسوفت — نفس قاعدة amarsoft_row_present في القاعدة (المطابقة والجرد):
//   موجودة: رصيدها فوق الصفر.
//   مش مؤكدة: رصيدها صفر، لكن دخلت بوزن وما عندهاش تاريخ بيع. يمكن في المحل، ويمكن رجعت للمورّد —
//             البيانات المتزامنة ما تفرّقش، فتبان بعددها ووزنها وحدها وما تنزادش على المجموع.
//   مباعة: الباقي.
import { useQuery } from "@tanstack/react-query";
import { sb } from "@/lib/amarsoft";

export type PieceState = "present" | "uncertain" | "sold";

export function pieceState(p: { in_stock: boolean; sold_on: string | null; grams_in: number | null }): PieceState {
  if (p.in_stock) return "present";
  return !p.sold_on && Number(p.grams_in ?? 0) > 0 ? "uncertain" : "sold";
}

/** فلتر PostgREST للمباعة بس (مع in_stock = false): عكس «مش مؤكدة» في pieceState. */
export const SOLD_FILTER = "sold_on.not.is.null,grams_in.is.null,grams_in.lte.0";

export const UNCERTAIN_LABEL = "رصيدها صفر وما انباعتش";

export type UncertainPiece = {
  tag: string; branch_code: string; type_name: string | null; karat: string | null; grams: number; received_on: string | null;
  supplier_code: string; supplier_name: string | null; entry_deleted: boolean;
};
export type UncertainSum = { pieces: number; grams: number; entryDeleted: number };

export function sumUncertain(rows: UncertainPiece[]): UncertainSum {
  return rows.reduce((t, r) => ({
    pieces: t.pieces + 1, grams: t.grams + Number(r.grams), entryDeleted: t.entryDeleted + (r.entry_deleted ? 1 : 0),
  }), { pieces: 0, grams: 0, entryDeleted: 0 });
}

/** المجموع لكل فرع أو لكل مورّد. */
export function uncertainBy(rows: UncertainPiece[], key: "branch_code" | "supplier_code"): Map<string, UncertainSum> {
  const groups = new Map<string, UncertainPiece[]>();
  for (const r of rows) groups.set(r[key], [...(groups.get(r[key]) ?? []), r]);
  return new Map([...groups].map(([k, v]) => [k, sumUncertain(v)]));
}

export function useUncertainStock() {
  return useQuery({
    queryKey: ["amarsoft-stock-uncertain"],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await sb.rpc("amarsoft_stock_uncertain");
      if (error) throw error;
      return (data ?? []) as UncertainPiece[];
    },
  });
}

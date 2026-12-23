// حالة ربط MSTRMND من mstrmnd_link_status (ترجع صف للمدير العام بس). تتحدّث كل دقيقتين، فالتنبيه يروح وحده لما الربط يرجع.
import { useQuery } from "@tanstack/react-query";
import { sb } from "@/lib/amarsoft";
import { mstrmndHealth, type MstrmndSync } from "@/lib/mstrmndHealth";

export type MstrmndStatus = MstrmndSync & { mirror_at: string | null };

export function useMstrmndStatus(enabled = true) {
  const q = useQuery({
    queryKey: ["mstrmnd-status"],
    enabled,
    refetchInterval: 2 * 60_000,
    queryFn: async () => {
      const { data, error } = await sb.rpc("mstrmnd_link_status");
      if (error) throw error;
      return (data?.[0] ?? null) as MstrmndStatus | null;
    },
  });
  return { status: q.data ?? null, health: mstrmndHealth(q.data, q.dataUpdatedAt) };
}

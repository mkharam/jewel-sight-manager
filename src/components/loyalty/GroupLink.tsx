// رابط المجموعة للفرع (outreach_links): الإدارة تختار الفرع والمستوى، وتبعت الرابط على واتساب الفرع؛ الفرع يفتحه بحسابه من
// تليفون المحل ويلقى الرسايل جاهزة (/outreach/:id). نفس المجموعة = نفس الرابط، ويوقف بعد 30 يوم ولا من هنا.
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, Copy, Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { sb } from "@/lib/amarsoft";
import { groupName, outreachPhone, type TierKey, type Who } from "@/lib/yearEnd";

type Link = { id: string; who: Who; tier: TierKey | null; expires_at: string };
const urlOf = (id: string) => `${window.location.origin}${import.meta.env.BASE_URL}outreach/${id}`;

export default function GroupLink({ branch, branchName, phone, who, tier, total, left }: {
  branch: string; branchName: string; phone: string | null; who: Who; tier: TierKey | null; total: number; left: number;
}) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const key = ["outreach-links", branch];
  const links = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await sb.from("outreach_links").select("id, who, tier, expires_at").eq("branch_code", branch)
        .gt("expires_at", new Date().toISOString()).order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Link[];
    },
  });
  const link = links.data?.find((l) => l.who === who && l.tier === tier);
  const name = groupName(who, tier);

  const make = async () => {
    setBusy(true);
    const { error } = await sb.from("outreach_links").insert({ branch_code: branch, who, tier });
    setBusy(false);
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: key });
  };
  const stop = async () => {
    if (!link || !window.confirm(`توقف رابط «${name}» متاع ${branchName}؟ الفرع ما يقدرش يفتحه بعدها.`)) return;
    const { error } = await sb.from("outreach_links").update({ expires_at: new Date().toISOString() }).eq("id", link.id);
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: key });
  };
  const text = link ? `حملة نهاية السنة — ${branchName}\n${name}: ${left} زبون باقي.\nافتح الرابط من تليفون المحل وادخل بحسابك، واضغط على واتساب جنب كل زبون: الرسالة جاهزة، ابعتها بس.\n${urlOf(link.id)}` : "";
  const ph = phone ? outreachPhone(phone) : null;

  return (
    <div className="space-y-2 rounded-lg border border-primary/40 bg-primary/5 p-2.5">
      <p className="font-bold">🔗 رابط {branchName}: {name} <span className="font-normal text-muted-foreground">({total} زبون، باقي {left})</span></p>
      {!link ? (
        <Button size="sm" disabled={busy || links.isLoading || !total} onClick={make}>{busy ? <Loader2 className="size-4 animate-spin" /> : "اصنع الرابط"}</Button>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          <Button size="sm" className="gap-1" onClick={() => window.open(`https://wa.me/${ph ?? ""}?text=${encodeURIComponent(text)}`, "_blank")}><Send className="size-4" />ابعته للفرع</Button>
          <Button size="sm" variant="outline" className="gap-1" onClick={() => navigator.clipboard.writeText(text).then(() => toast.success("اتنسخ"), () => toast.error("ما قدرتش ننسخه"))}><Copy className="size-4" />انسخه</Button>
          <Button size="sm" variant="ghost" className="gap-1 text-destructive" onClick={stop}><Ban className="size-4" />وقّفه</Button>
        </div>
      )}
      <p className="text-[11px] text-muted-foreground">يفتح بحسابات {branchName} بس، ويوريهم المجموعة هذي بس. لما يبعتوا لزبون يتعلّم «تم» عندك هنا.{!ph && link ? " رقم الفرع مش محطوط: واتساب يخليك تختار لمين تبعته." : ""}</p>
    </div>
  );
}

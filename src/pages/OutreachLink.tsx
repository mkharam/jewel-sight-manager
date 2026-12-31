// رابط المجموعة عند الفرع (/outreach/:id): زباين المجموعة اللي بعتتها الإدارة، وجنب كل واحد زر يفتح واتساب والرسالة جاهزة
// من تليفون المحل. الضغط يعلّمه «تم» (يبان للإدارة). الصلاحية في القاعدة: حساب من نفس الفرع ولا إدارة، والرابط شغال.
import { useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import OutreachRow from "@/components/loyalty/OutreachRow";
import { sb } from "@/lib/amarsoft";
import { normalizeAr } from "@/lib/arabic-search";
import { groupName, outreachPhone, yearText, type OutreachCustomer, type TierKey, type Who } from "@/lib/yearEnd";

type Data = { branch_name: string; branch_phone: string | null; who: Who; tier: TierKey | null; category: string; rows: OutreachCustomer[] };
const PAGE = 40;

export default function OutreachLink() {
  const { id } = useParams();
  const qc = useQueryClient();
  const [showDone, setShowDone] = useState(false);
  const [find, setFind] = useState("");
  const [shown, setShown] = useState(PAGE);
  const key = ["outreach-link", id];
  const { data, error, isLoading } = useQuery({
    queryKey: key,
    retry: false,
    queryFn: async () => {
      const { data, error } = await sb.rpc("outreach_link_open", { p_id: id });
      if (error) throw error;
      return data as Data;
    },
  });
  if (isLoading) return <div className="flex justify-center py-12"><Loader2 className="size-6 animate-spin text-primary" /></div>;
  if (error || !data) return <Card className="mx-auto max-w-md p-6 text-center">{/^[\u0600-\u06FF]/.test((error as Error)?.message ?? "") ? (error as Error).message : "الرابط مش صحيح — اطلبه من الإدارة"}</Card>;

  const isDone = (r: OutreachCustomer) => r.contacted.includes(data.category);
  const doneN = data.rows.filter(isDone).length;
  const q = find.trim(), qd = q.replace(/\D/g, "").replace(/^0/, "");
  const list = data.rows.filter((r) => isDone(r) === showDone && (!q || normalizeAr(r.full_name).includes(normalizeAr(q)) || (qd.length >= 3 && r.phone9.includes(qd))));

  const mark = async (r: OutreachCustomer, done: boolean) => {
    const { error } = await sb.rpc("outreach_link_mark", { p_id: id, p_phone9: r.phone9, p_done: done });
    if (error) return toast.error(error.message);
    qc.setQueryData<Data>(key, (old) => old && ({ ...old, rows: old.rows.map((x) => (x.phone9 !== r.phone9 ? x
      : { ...x, contacted: done ? [...x.contacted, old.category] : x.contacted.filter((c) => c !== old.category) })) }));
    if (done) toast.success(`${r.full_name}: تم`, { action: { label: "رجّعه", onClick: () => void mark(r, false) } });
  };
  const send = (r: OutreachCustomer) => {
    const ph = outreachPhone(r.phone);
    if (!ph) return;
    window.open(`https://wa.me/${ph}?text=${encodeURIComponent(yearText(r, data.branch_phone))}`, "_blank");
    if (!isDone(r)) void mark(r, true);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-3">
      <Card className="space-y-2 p-3">
        <h1 className="text-lg font-bold">🎉 حملة نهاية السنة — {data.branch_name}</h1>
        <p className="text-sm text-muted-foreground">{groupName(data.who, data.tier)}. اضغط على زر الواتساب جنب الزبون: الرسالة تنفتح جاهزة، اضغط إرسال، وارجع للي بعده.</p>
        <div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full bg-primary" style={{ width: `${data.rows.length ? (doneN / data.rows.length) * 100 : 0}%` }} /></div>
        <div className="grid grid-cols-2 gap-1.5">
          <Button variant={showDone ? "outline" : "default"} onClick={() => { setShowDone(false); setShown(PAGE); }}>باقي ({data.rows.length - doneN})</Button>
          <Button variant={showDone ? "default" : "outline"} onClick={() => { setShowDone(true); setShown(PAGE); }}>بعتنالهم ({doneN})</Button>
        </div>
        <Input value={find} onChange={(e) => { setFind(e.target.value); setShown(PAGE); }} placeholder="دوّر بالاسم ولا الرقم" className="h-9" />
        <p className="text-xs text-amber-600">ابعتوا 40 لـ50 في اليوم بالكثير — لو بعتوا مئات مرة وحدة، واتساب ممكن يوقف رقم المحل.</p>
      </Card>
      {!list.length && <Card className="p-8 text-center text-muted-foreground">{showDone ? "ما بعتوش لحد لين توا." : q ? "ما لقيناش حد." : "كمّلتوا القائمة كلها 👏"}</Card>}
      {list.slice(0, shown).map((r) => <OutreachRow key={r.phone9} r={r} done={isDone(r)} onSend={() => send(r)} onMark={() => mark(r, !isDone(r))} />)}
      {list.length > shown && <Button variant="outline" className="w-full" onClick={() => setShown(shown + PAGE)}>وريني أكثر (باقي {list.length - shown})</Button>}
    </div>
  );
}

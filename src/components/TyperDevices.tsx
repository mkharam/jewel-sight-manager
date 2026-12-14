// «كاتب الفواتير» بلا دخول (للمدير العام بس، فوق صفحة «بيع من التلفون»):
// كمبيوتر جديد ركّبوا فيه الكاتب يطلّع على شاشته كود من 4 أرقام، ويطلع هنا فوق. تقارن الكود وتضغط «وافق»:
// الكمبيوتر ياخذ مفتاح لفرعه بس ويبدا يخدم في ثواني — بلا حساب ولا كلمة سر. الموافق عليهم في «تفاصيل» تحت،
// مع آخر مرة اتصلوا، و«شيل» يقطع الكمبيوتر لين يتوافق عليه من جديد.
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Monitor, X } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { sb, branchLabel, formatTripoli } from "@/lib/amarsoft";

export type TyperDevice = {
  id: string; branch_code: string; pc_name: string; code: string; status: "pending" | "approved";
  created_at: string; decided_at: string | null; last_seen_at: string | null;
};

export default function TyperDevices() {
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ["typer-devices"],
    refetchInterval: 5000,   // a PC waiting for approval shows up by itself
    queryFn: async () => {
      const { data, error } = await sb.rpc("typer_devices_list");
      if (error) throw error;
      return (data ?? []) as TyperDevice[];
    },
  });

  const decide = async (d: TyperDevice, action: "approve" | "reject" | "revoke") => {
    if (action === "revoke" && !window.confirm(`نشيل كاتب الفواتير من «${d.pc_name}»؟ يوقف لين توافق عليه من جديد.`)) return;
    setBusy(d.id);
    const { error } = await sb.rpc("typer_device_decide", { p_id: d.id, p_action: action });
    setBusy(null);
    if (error) { toast.error(error.message); return; }
    toast.success(action === "approve" ? "تمام — الكمبيوتر يبدا يخدم في ثواني" : "تم");
    qc.invalidateQueries({ queryKey: ["typer-devices"] });
  };

  if (!q.data) return null;
  const pending = q.data.filter((d) => d.status === "pending");
  const approved = q.data.filter((d) => d.status === "approved");
  return (
    <>
      {pending.map((d) => (
        <Card key={d.id} className="space-y-2 border-amber-500/60 bg-amber-500/10 p-3" data-testid="typer-pending">
          <p className="flex items-center gap-2 font-semibold"><Monitor className="size-4" /> كمبيوتر جديد يبي يكتب الفواتير</p>
          <p className="text-sm">{branchLabel(d.branch_code)} · {d.pc_name || "بلا اسم"} · {formatTripoli(d.created_at)}</p>
          <p className="text-sm">
            وافق لو نفس الكود على شاشته: <span className="font-mono text-2xl font-bold tabular-nums" dir="ltr">{d.code}</span>
          </p>
          <div className="flex gap-2">
            <Button className="h-10" disabled={busy === d.id} onClick={() => decide(d, "approve")}><Check className="size-4" /> وافق</Button>
            <Button className="h-10" variant="outline" disabled={busy === d.id} onClick={() => decide(d, "reject")}><X className="size-4" /> لا</Button>
          </div>
        </Card>
      ))}
      {approved.length > 0 && (
        <details className="rounded-lg border bg-card p-3 text-sm">
          <summary className="cursor-pointer font-medium">كمبيوترات كاتب الفواتير ({approved.length})</summary>
          <ul className="mt-2 divide-y">
            {approved.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-2 py-2">
                <span>
                  {branchLabel(d.branch_code)} · {d.pc_name || "بلا اسم"}
                  <span className="block text-xs text-muted-foreground">آخر مرة اتصل: {d.last_seen_at ? formatTripoli(d.last_seen_at) : "لسه"}</span>
                </span>
                <Button size="sm" variant="ghost" className="h-10 text-destructive" disabled={busy === d.id} onClick={() => decide(d, "revoke")}>شيل</Button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

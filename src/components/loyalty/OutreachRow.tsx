// زبون في حملة التواصل: اسمه ومستواه ورقمه، زر الواتساب (الرسالة جاهزة)، وزر «تم». نفسه في صفحة الإدارة ورابط الفرع.
import { Check, MessageCircle } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { SILVER, TIER_ROWS, outreachPhone, tierOf, type OutreachCustomer } from "@/lib/yearEnd";

const fmt = (n: number) => Math.round(n).toLocaleString("en-US");

export default function OutreachRow({ r, done, onSend, onMark }: { r: OutreachCustomer; done: boolean; onSend: () => void; onMark: () => void }) {
  const t = tierOf(r), ph = outreachPhone(r.phone);
  return (
    <Card className={`flex items-center gap-2 p-3 ${done ? "opacity-60" : ""}`}>
      <div className="min-w-0 flex-1">
        <p className="truncate font-bold">{r.full_name}
          <span className="ms-1.5 rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-normal">{TIER_ROWS.find((x) => x.key === t)!.label}</span>
          <span className={`ms-1 rounded-full px-1.5 py-0.5 text-[10px] font-normal ${r.has_card ? "bg-emerald-500/15 text-emerald-600" : "bg-amber-500/15 text-amber-600"}`}>
            {r.has_card ? `عنده بطاقة${r.card_installed ? "" : " (مش مركّبة)"}` : "بلا بطاقة"}
          </span>
        </p>
        <p className="text-xs text-muted-foreground">
          <span dir="ltr">{ph?.startsWith("218") ? `0${r.phone9}` : r.phone}</span> · {r.branch_name} · {fmt(r.total_ld)} د.ل · {r.purchase_days} شرية
          · آخر شرية {new Date(r.last_at).toLocaleDateString("en-GB", { timeZone: "Africa/Tripoli" })}
          {t === "near" ? ` · باقيله ${fmt(SILVER - r.total_ld)} للفضي` : ""}
          {!ph && <span className="font-semibold text-destructive"> · الرقم مش واضح</span>}
        </p>
      </div>
      <Button size="icon" disabled={!ph} onClick={onSend} aria-label="افتح الرسالة في واتساب"><MessageCircle className="size-4" /></Button>
      <Button size="icon" variant={done ? "default" : "outline"} onClick={onMark} aria-label={done ? "إلغاء تم" : "تم التواصل"}><Check className="size-4" /></Button>
    </Card>
  );
}

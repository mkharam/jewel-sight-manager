// شريط العرض للموظفين: شن العرض، قداش، ولين متى — باش البياع يعرف علاش الخصم أكبر من خصم البطاقة.
import { PartyPopper } from "lucide-react";
import { untilText, usePromos, type Promo } from "@/lib/loyaltyPromo";

/** سطر العرض بالضبط زي ما يشوفه الموظف — تستعمله معاينة شاشة العروض كمان. */
export function PromoLine({ promo: p }: { promo: Pick<Promo, "label" | "extra_pct" | "ends_at"> }) {
  return (
    <p className="flex items-start gap-1.5">
      <PartyPopper className="mt-0.5 size-4 shrink-0 text-primary" />
      <span>
        <b>عرض «{p.label}»: خصم {Number(p.extra_pct)}% زيادة</b> على خصم البطاقة، لكل اللي عندهم بطاقة ولاء، على كل الفواتير — {untilText(p.ends_at)}.
        <span className="block text-xs text-muted-foreground">مثال: بطاقته 3% ← تخصمله {3 + Number(p.extra_pct)}%. البرنامج يحسبها وحده في الخصم اللي يطلعلك.</span>
      </span>
    </p>
  );
}

export const PROMO_BOX = "space-y-1 rounded-xl border border-primary/50 bg-gold-soft px-3 py-2 text-sm";

export default function PromoBanner({ className = "" }: { className?: string }) {
  const { active } = usePromos();
  if (!active.length) return null;
  return (
    <div className={`${PROMO_BOX} ${className}`} data-testid="promo-banner">
      {active.map((p) => <PromoLine key={p.id} promo={p} />)}
    </div>
  );
}

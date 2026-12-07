// الخصم اللي يتكتب في أمارسوفت على الفاتورة هذي: مستوى الزبون بعد الشرية هذي، مش قبلها.
// لو شرياته (الأكبر: اللي على البطاقة ولا القديمة برقمه — البطاقة الجديدة لسه ما وصلتلها) مع قيمة الفاتورة
// توصل الذهبي ولا الفضي، الخصم 5% (ولا 3%) على الفاتورة هذي من أول مرة. نفس حسبة loyalty_card_pct_at في القاعدة.
// بلا واجهة، تنجرّب لوحدها.

export type TierKey = "bronze" | "silver" | "gold";
export type TierSettings = {
  ld_per_point: number; silver_points: number; gold_points: number;
  bronze_discount: number; silver_discount: number; gold_discount: number;
};

export function tierAt(total: number, s: TierSettings): { tier: TierKey; pct: number } {
  const silver = s.silver_points * s.ld_per_point, gold = s.gold_points * s.ld_per_point;
  return total >= gold ? { tier: "gold", pct: s.gold_discount } : total >= silver ? { tier: "silver", pct: s.silver_discount } : { tier: "bronze", pct: s.bronze_discount };
}

/**
 * pct: الخصم على الفاتورة هذي. base: شرياته قبلها. why: ليش أكبر من خصم البطاقة توا —
 * «this» الشرية هذي توصّله، «history» شرياته القديمة توصّله والبطاقة لسه ما تحدّثتش.
 */
export function discountNow(p: { card_pct: number | null; purchases: number | null; history_ld?: number | null }, value: number, s?: TierSettings | null) {
  const card = Number(p.card_pct ?? 0);
  const base = Math.max(Number(p.purchases ?? 0), Number(p.history_ld ?? 0));
  if (!s) return { pct: card, base, tier: null as TierKey | null, why: null as "this" | "history" | null };
  const after = tierAt(base + Math.max(0, value), s);
  const pct = Math.max(card, after.pct);
  const why: "this" | "history" | null = pct > card ? (tierAt(base, s).pct >= pct ? "history" : "this") : null;
  return { pct, base, tier: after.tier, why };
}

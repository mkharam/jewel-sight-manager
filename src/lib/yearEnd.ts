// حملة نهاية السنة: رسالة كل زبون، والرقم اللي تنبعتله. بلا واجهة، تنجرّب لوحدها.
import { WALLET_CARDS, cardInstallUrl, cardPhone } from "@/lib/loyalty";

export const SILVER = 70_000, GOLD = 100_000, NEAR = 50_000;
export type TierKey = "gold" | "silver" | "near" | "bronze";
export const TIER_ROWS: { key: TierKey; label: string; hint: string; pct: number }[] = [
  { key: "gold", label: "ذهبي", hint: "شرياتهم 100,000 فما فوق — خصم 5%", pct: 5 },
  { key: "silver", label: "فضي", hint: "من 70,000 لـ100,000 — خصم 3%", pct: 3 },
  { key: "near", label: "برونزي قريب للفضي", hint: "من 50,000 لـ70,000 — شوية ويوصلوا الفضي", pct: 1 },
  { key: "bronze", label: "برونزي", hint: "تحت 50,000 — خصم 1%", pct: 1 },
];
export const tierOf = (r: { total_ld: number }): TierKey => (r.total_ld >= GOLD ? "gold" : r.total_ld >= SILVER ? "silver" : r.total_ld >= NEAR ? "near" : "bronze");

const LEVEL: Record<TierKey, string> = { gold: "الذهبية", silver: "الفضية", near: "البرونزية", bronze: "البرونزية" };
const fmt = (n: number) => Math.round(n).toLocaleString("en-US");
const first = (n: string) => (n === "بلا اسم" ? "" : ` ${n.trim().split(/\s+/)[0]}`);

/**
 * الرسالة: بلا بطاقة = البطاقة هدية برابطها (الرابط فيه فرع الزبون، فالبطاقة تنحسب لفرعه)؛ عنده بطاقة = تهنئة وخصمه.
 * branchPhone: رقم الفرع — ينكتب في الرسالة باش الزبون يكلّم فرعه.
 */
export function yearText(r: { full_name: string; total_ld: number; has_card: boolean; branch_code: string; branch_name: string }, branchPhone?: string | null): string {
  const k = tierOf(r), pct = TIER_ROWS.find((x) => x.key === k)!.pct;
  const toSilver = k === "near" ? `\nباقيلك ${fmt(SILVER - r.total_ld)} د.ل بس وتوصل الفضية (خصم 3%).` : "";
  const where = branchPhone ? `للاستفسار كلّمنا في فرع ${r.branch_name}: ${branchPhone}` : `نستنوك في فرع ${r.branch_name}.`;
  const hi = `مرحبا${first(r.full_name)} 💚\nكل عام وانت بخير من مجوهرات مخرّم 🎉`;
  return r.has_card
    ? `${hi} شكراً إنك معانا السنة هذي.\nبطاقتك ${LEVEL[k]}: خصم ${pct}% على كل شرية.${toSilver}\n${where}`
    : `${hi} بمناسبة نهاية السنة عندك هدية منا: بطاقة ولاء ${LEVEL[k]} بخصم ${pct}% على كل شرية، وشرياتك القديمة محسوبة.${toSilver}\nركّبها على موبايلك من هنا وسجّل بنفس رقمك:\n${cardInstallUrl(WALLET_CARDS[0].hash, r.branch_code)}\n${where}`;
}

/**
 * رقم واتساب الزبون (بلا +). الأجنبي (تركي، تونسي…) بمفتاح دولته — ما نحطوش 218 قدامه، لأنها تمشي لواحد ثاني.
 * null = الرقم مش واضح (تراجعه في الفاتورة).
 */
export function outreachPhone(raw: string): string | null {
  const d = raw.replace(/\D/g, "");
  const p = cardPhone(d);
  if ("e164" in p) return p.e164.slice(1);
  if (/^[1-9]\d{10,14}$/.test(d) && !d.startsWith("218")) {
    const q = cardPhone(`+${d}`);
    if ("e164" in q) return q.e164.slice(1);
  }
  return null;
}

/** زبون في قائمة التواصل (loyalty_outreach ورابط الفرع outreach_link_open). */
export type OutreachCustomer = {
  phone9: string; phone: string; full_name: string; branch_code: string; branch_name: string; purchase_days: number; total_ld: number; last_at: string;
  has_card: boolean; card_installed: boolean; contacted: string[];
};
export type Who = "none" | "card" | "all";
/** «بلا بطاقة · ذهبي» — اسم المجموعة في الرابط. */
export const groupName = (who: Who, tier: TierKey | null) =>
  [who === "none" ? "بلا بطاقة" : who === "card" ? "عندهم بطاقة" : "كل الزباين", tier ? TIER_ROWS.find((t) => t.key === tier)!.label : ""].filter(Boolean).join(" · ");

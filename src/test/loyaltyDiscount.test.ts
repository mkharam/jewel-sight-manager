// الخصم على الفاتورة اللي توصّل الزبون للمستوى: من أول مرة، مش من الشرية الجاية.
import { describe, expect, it } from "vitest";
import { discountNow, tierAt } from "@/lib/loyaltyDiscount";

const s = { ld_per_point: 100, silver_points: 700, gold_points: 1000, bronze_discount: 1, silver_discount: 3, gold_discount: 5 };
describe("discountNow", () => {
  it("بطاقة جديدة (برونزي 1%) وفاتورة 120,000: خصم 5% على الفاتورة هذي", () => {
    expect(discountNow({ card_pct: 1, purchases: 0, history_ld: 0 }, 120_000, s)).toMatchObject({ pct: 5, tier: "gold", why: "this" });
  });
  it("شرياته 60,000 + فاتورة 45,000 = 105,000: ذهبي من الفاتورة هذي", () => {
    expect(discountNow({ card_pct: 1, purchases: 60_000, history_ld: 60_000 }, 45_000, s)).toMatchObject({ pct: 5, why: "this" });
  });
  it("شرياته القديمة 150,000 والبطاقة لسه برونزي (ما وصلتلهاش): 5% حتى بلا قيمة", () => {
    expect(discountNow({ card_pct: 1, purchases: 0, history_ld: 150_000 }, 0, s)).toMatchObject({ pct: 5, why: "history" });
  });
  it("فاتورة صغيرة ما توصّلش: خصم البطاقة كما هو", () => {
    expect(discountNow({ card_pct: 1, purchases: 10_000, history_ld: 10_000 }, 5_000, s)).toMatchObject({ pct: 1, why: null });
    expect(discountNow({ card_pct: 3, purchases: 80_000 }, 5_000, s)).toMatchObject({ pct: 3, why: null });
  });
  it("فضي من الفاتورة هذي: 3%", () => {
    expect(discountNow({ card_pct: 1, purchases: 50_000 }, 25_000, s)).toMatchObject({ pct: 3, tier: "silver", why: "this" });
  });
  it("ما ينقصش عن خصم البطاقة، وبلا إعدادات = خصم البطاقة", () => {
    expect(discountNow({ card_pct: 5, purchases: 0 }, 1_000, s).pct).toBe(5);
    expect(discountNow({ card_pct: 1, purchases: 0, history_ld: 200_000 }, 0, null).pct).toBe(1);
  });
  it("الحدود بالضبط", () => {
    expect(tierAt(100_000, s)).toEqual({ tier: "gold", pct: 5 });
    expect(tierAt(99_999, s)).toEqual({ tier: "silver", pct: 3 });
    expect(tierAt(70_000, s)).toEqual({ tier: "silver", pct: 3 });
  });
});

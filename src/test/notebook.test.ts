import { describe, expect, it } from "vitest";
import { needsLook, outCheck, type Line } from "@/lib/notebook";

const L = (kind: Line["kind"], amount: number | null, doubt: string | null = null): Line => ({ kind, amount, name: null, doubt });

describe("الكراسة", () => {
  it("السطر اللي الذكاء شاكّ فيه ولا بلا مبلغ يبي مراجعة — البيعات والمجاميع لا", () => {
    expect(needsLook(L("expense", 60))).toBe(false);
    expect(needsLook(L("expense", 710, "الرقم ممكن 710 ولا 2710"))).toBe(true);
    expect(needsLook(L("personal", null))).toBe(true);
    expect(needsLook(L("payment", 0))).toBe(true);
    expect(needsLook(L("sale", null, "الوزن مش واضح"))).toBe(false);
    expect(needsLook(L("other", null))).toBe(false);
  });

  it("مجموع السحب: كراسة حي الأندلس 6/12 (مصروفات 3,705 + خاص 4,680 = 8,385)", () => {
    const lines = [L("expense", 3705), L("personal", 4680), L("sale", 41000), L("other", 51090)];
    expect(outCheck(lines, { out: 8385 })).toBe(0);
    // قراها 2710 بدل 710: زيادة 2,000 — يبان إن في سطر غلط.
    expect(outCheck([...lines, L("expense", 2000)], { out: 8385 })).toBe(2000);
    expect(outCheck(lines, { out: null })).toBeNull();
  });
});

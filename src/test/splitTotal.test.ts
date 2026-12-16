import { describe, expect, it } from "vitest";
import { splitByWeight } from "@/pages/PhoneSale";

describe("القيمة كاملة تتقسم على القطع", () => {
  it("على قد الوزن، أرقام كاملة، والمجموع بالضبط", () => {
    const v = splitByWeight(10000, [3.2, 5.1, 1.7]);
    expect(v.every(Number.isInteger)).toBe(true);
    expect(v.reduce((a, x) => a + x, 0)).toBe(10000);
    expect(v[1]).toBeGreaterThan(v[0]);
  });
  it("وزن ناقص: بالتساوي", () => {
    expect(splitByWeight(1000, [2, null, 4])).toEqual([333, 333, 334]);
  });
});

import { afterEach, describe, expect, it } from "vitest";
import { promoPctAt, setPromos, untilText } from "@/lib/loyaltyPromo";

const promo = { id: 1, label: "بضاعة جديدة", extra_pct: 2, starts_at: "2026-12-22T00:00:00+02:00", ends_at: "2026-12-25T00:00:00+02:00" };

describe("عروض الولاء", () => {
  afterEach(() => setPromos([]));
  it("2% زيادة بس داخل الثلاث أيام (بتوقيت طرابلس)", () => {
    setPromos([promo]);
    expect(promoPctAt("2026-12-21T23:59:00+02:00")).toBe(0);
    expect(promoPctAt("2026-12-22T00:00:00+02:00")).toBe(2);
    expect(promoPctAt("2026-12-24T23:59:00+02:00")).toBe(2);
    expect(promoPctAt("2026-12-25T00:00:00+02:00")).toBe(0);
  });
  it("بلا عروض = صفر", () => expect(promoPctAt("2026-12-23T12:00:00+02:00")).toBe(0));
  it("آخر يوم يبان صح", () => expect(untilText(promo.ends_at)).toContain("24/12"));
});

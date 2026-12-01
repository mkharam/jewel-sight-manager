// قبل ما توصل بيانات الاستمارة «اليوم» يكون "" — دوال التاريخ لازم ما تطيّحش الصفحة (سفاري: «Invalid Date»).
import { describe, expect, it } from "vitest";
import { addDaysYmd, dayLabel, defaultMonth, halfLabel, halfStart, isYmd, monthLabel, prevHalfDay, shiftMonth, weekKey, weekLabel, weekOpen } from "@/lib/evaluation";
import { addDays, prevMonth } from "@/lib/amarsoft";

describe("evaluation dates with empty or bad input", () => {
  for (const bad of ["", "abc", "2026-13-40", undefined as unknown as string]) {
    it(`does not throw for ${JSON.stringify(bad)}`, () => {
      expect(() => [addDaysYmd(bad, -1), weekKey(bad), weekOpen(bad), weekLabel(bad), halfLabel(bad), halfStart(bad ?? ""),
        prevHalfDay(bad), dayLabel(bad, "2026-12-01"), defaultMonth(bad), monthLabel(bad), shiftMonth(bad, -1),
        addDays(bad ?? "", 1), prevMonth(bad ?? "")]).not.toThrow();
      expect(weekLabel(bad)).toBe("");
      expect(weekOpen(bad)).toBe(false);
    });
  }
  it("keeps working for real dates", () => {
    expect(isYmd("2026-12-01")).toBe(true);
    expect(addDaysYmd("2026-12-01", -1)).toBe("2026-11-30");
    expect(weekKey("2026-12-01")).toBe("2026-11-26");
    expect(weekLabel("2026-12-01")).toBe("خميس 26 نوفمبر");
    expect(weekOpen("2026-11-28")).toBe(true);
    expect(weekOpen("2026-12-01")).toBe(false);
    expect(prevHalfDay("2026-12-01")).toBe("2026-11-30");
    expect(defaultMonth("2026-12-01")).toBe("2026-11-01");
    expect(monthLabel("2026-11-01")).toBe("نوفمبر 2026");
    expect(dayLabel("2026-11-30", "2026-12-01")).toBe("أمس");
  });
});

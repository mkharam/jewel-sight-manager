// قواعد عروض الولاء: حدود الأيام بتوقيت طرابلس، شن يتقبل، والتداخل.
import { afterEach, describe, expect, it } from "vitest";
import { promoPctAt, setPromos, untilText } from "@/lib/loyaltyPromo";
import {
  dayCount, draftError, draftToRow, endedMidDay, firstDay, lastDay, levelPreview, overlapping, parsePct, peakExtra, promoState, toDraft,
  type PromoDraft,
} from "@/lib/loyaltyPromoAdmin";

const now = Date.parse("2026-12-23T21:00:00+02:00");
const live = { id: 1, label: "بضاعة جديدة", extra_pct: 2, starts_at: "2026-12-22T22:00:00+00:00", ends_at: "2026-12-25T22:00:00+00:00" };
const draft = (p: Partial<PromoDraft> = {}): PromoDraft => ({ label: "عرض", pct: "2", from: "2026-12-28", to: "2026-12-30", ...p });

describe("أيام طرابلس", () => {
  afterEach(() => setPromos([]));

  it("آخر يوم داخل: 23–25 = لين نص ليل 26، والخصم يمشي لآخر دقيقة", () => {
    const row = draftToRow(draft({ from: "2026-12-23", to: "2026-12-25" }), null);
    expect(Date.parse(row.starts_at)).toBe(Date.parse(live.starts_at));
    expect(Date.parse(row.ends_at)).toBe(Date.parse(live.ends_at));
    setPromos([{ id: 9, ...row }]);
    expect(promoPctAt("2026-12-22T23:59:59+02:00")).toBe(0);
    expect(promoPctAt("2026-12-23T00:00:00+02:00")).toBe(2);
    expect(promoPctAt("2026-12-25T23:59:59+02:00")).toBe(2);
    expect(promoPctAt("2026-12-26T00:00:00+02:00")).toBe(0);
    expect(untilText(row.ends_at)).toContain("25/12");
  });

  it("من الجدول للفورم وبالعكس نفس الأيام، حتى آخر الشهر والسنة", () => {
    expect([firstDay(live), lastDay(live)]).toEqual(["2026-12-23", "2026-12-25"]);
    expect(draftToRow(toDraft(live), live)).toEqual({ label: live.label, extra_pct: 2, starts_at: live.starts_at, ends_at: live.ends_at });
    expect(Date.parse(draftToRow(draft({ to: "2026-12-31" }), null).ends_at)).toBe(Date.parse("2027-01-01T00:00:00+02:00"));
    expect(dayCount("2026-12-30", "2027-01-01")).toBe(3);
  });

  it("الحالة تتبدّل على نص الليل بالضبط", () => {
    expect(promoState(live, Date.parse(live.starts_at) - 1)).toBe("upcoming");
    expect(promoState(live, Date.parse(live.starts_at))).toBe("active");
    expect(promoState(live, Date.parse(live.ends_at) - 1)).toBe("active");
    expect(promoState(live, Date.parse(live.ends_at))).toBe("past");
  });

  it("اللي وقف وسط النهار: آخر يوم هو نفس اليوم", () => {
    const stopped = { ...live, ends_at: "2026-12-24T12:30:00+00:00" };
    expect(lastDay(stopped)).toBe("2026-12-24");
    expect(endedMidDay(stopped)).toBe(true);
    expect(endedMidDay(live)).toBe(false);
  });
});

describe("شن يتقبل", () => {
  it("عرض صحيح، وعرض يبدا اليوم", () => {
    expect(draftError(draft(), null, now)).toBeNull();
    expect(draftError(draft({ from: "2026-12-23", to: "2026-12-23" }), null, now)).toBeNull();
  });
  it("اليوم بتوقيت طرابلس مش UTC", () => {
    const afterMidnight = Date.parse("2026-12-24T00:30:00+02:00"); // لسه 23 في UTC
    expect(draftError(draft({ from: "2026-12-23" }), null, afterMidnight)).toMatch("أول يوم فات");
  });
  it.each([
    [{ label: "  " }, "اكتب اسم العرض"], [{ label: "ع".repeat(61) }, "طويل"],
    [{ pct: "" }, "أكبر من صفر"], [{ pct: "0" }, "أكبر من صفر"], [{ pct: "-2" }, "أكبر من صفر"], [{ pct: "abc" }, "أكبر من صفر"],
    [{ pct: "20.5" }, "20% بالكثير"], [{ from: "" }, "أول يوم"], [{ to: "" }, "آخر يوم"],
    [{ from: "2026-12-22" }, "أول يوم فات"], [{ to: "2026-12-27" }, "بعد أول يوم"],
  ])("%o ينرفض", (p, msg) => expect(draftError(draft(p), null, now)).toMatch(msg));
  it("20 تتقبل، والأرقام العربية تنقرا", () => {
    expect(draftError(draft({ pct: "20" }), null, now)).toBeNull();
    expect(["٢٫٥", "2,5", "2.5%"].map(parsePct)).toEqual([2.5, 2.5, 2.5]);
  });
  it("الشغال: أول يوم مقفول، وآخر يوم ما يرجعش لورا؛ واللي وفى ما يتعدّلش", () => {
    expect(draftError({ ...toDraft(live), to: "2026-12-27" }, live, now)).toBeNull();
    expect(draftError({ ...toDraft(live), from: "2026-12-24" }, live, now)).toMatch("بدا خلاص");
    expect(draftError({ ...toDraft(live), to: "2026-12-22" }, live, now)).toMatch("بعد أول يوم");
    expect(draftError({ ...toDraft(live), to: "2026-12-23" }, live, now + 86400_000)).toMatch("وقّف العرض توا");
    expect(draftError(toDraft(live), live, Date.parse(live.ends_at))).toMatch("ما يتعدّلش");
  });
});

describe("التداخل", () => {
  const a = { ...live, id: 2, label: "أ", extra_pct: 3, ...pick("2026-12-25", "2026-12-28") };
  const b = { ...live, id: 3, label: "ب", extra_pct: 4, ...pick("2026-12-26", "2026-12-27") };
  function pick(from: string, to: string) { const r = draftToRow(draft({ from, to }), null); return { starts_at: r.starts_at, ends_at: r.ends_at }; }

  it("يوم مشترك واحد تداخل؛ ورا بعضهم لا", () => {
    expect(overlapping(a, [live, b]).map((p) => p.id)).toEqual([1, 3]);
    expect(overlapping(b, [live])).toEqual([]);
  });
  it("أكبر زيادة = اللي يتلاقو فعلاً، وزي ما يحسبها البرنامج", () => {
    expect(peakExtra(live, [a, b])).toBe(5);
    expect(peakExtra(a, [live, b])).toBe(7); // 3+4، مش 2+3+4
    expect(peakExtra(b, [])).toBe(4);
    setPromos([live, a, b]);
    expect(promoPctAt("2026-12-25T12:00:00+02:00")).toBe(5);
    expect(promoPctAt("2026-12-26T12:00:00+02:00")).toBe(7);
    setPromos([]);
  });
});

it("خصم كل مستوى؛ اللي بلا خصم ما ياخذش العرض", () => {
  const at = (bronze_discount: number) => levelPreview({ bronze_discount, silver_discount: 3, gold_discount: 5 }, 2).map((l) => l.total);
  expect(at(1)).toEqual([3, 5, 7]);
  expect(at(0)).toEqual([0, 5, 7]);
});

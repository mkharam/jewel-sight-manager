// نقاط المتصدرين = «الجودة» في الاجتماع، ومعاها شن اللي منزّل كل واحد.
import { describe, expect, it } from "vitest";
import { pointsOf, rankByPoints, toQualityRow, type QualityRow } from "@/lib/leaderboardPoints";
import { quality } from "@/lib/meetingPaper";

const row = (o: Partial<QualityRow>): QualityRow => ({
  branch_code: "01", sman: "A", salesman_name: "علي", invoices: 24, rec: 13, cards: 2, customers: 20, returners: 1, on_time: 18, entry_known: 24, ...o,
});

describe("pointsOf", () => {
  it("نفس نقاط الاجتماع، والأقل هو اللي منزّله", () => {
    const r = row({});
    const p = pointsOf(r);
    expect(p.score).toBe(quality({ invoices: 24, rec: 13, cards: 2, customers: 20, returners: 1, onTime: 75 }).score);
    expect(p.parts.map((x) => x.key)).toEqual(["rec", "cards", "returners", "onTime"]);
    expect(p.weakest?.key).toBe("returners"); // 1 من 20 = 5% (أقل من الولاء 2 من 24)
  });

  it("زباين رجعوله تدخل من 5 زباين، وفي وقتها لو معروفة", () => {
    const p = pointsOf(row({ customers: 4, returners: 0, entry_known: 0, on_time: 0 }));
    expect(p.parts.map((x) => x.key)).toEqual(["rec", "cards"]);
  });

  it("أقل من 5 فواتير: بلا نقاط وبلا «منزّله»", () => {
    const p = pointsOf(row({ invoices: 4, rec: 1, cards: 0, customers: 3 }));
    expect(p.score).toBeNull();
    expect(p.weakest).toBeNull();
  });

  it("كامل في كل شي: ما فيش «منزّله»", () => {
    const p = pointsOf(row({ rec: 24, cards: 24, customers: 20, returners: 20, on_time: 24 }));
    expect(p.score).toBe(100);
    expect(p.weakest).toBeNull();
  });
});

describe("rankByPoints", () => {
  it("الأعلى فوق، والمتعادلين بالفواتير، واللي بلا نقاط تحت", () => {
    const xs = [
      { id: "a", invoices: 10, pts: pointsOf(row({ invoices: 3 })) },
      { id: "b", invoices: 10, pts: { score: 50, parts: [], weakest: null } },
      { id: "c", invoices: 30, pts: { score: 50, parts: [], weakest: null } },
      { id: "d", invoices: 5, pts: { score: 80, parts: [], weakest: null } },
    ];
    expect(rankByPoints(xs).map((x) => x.id)).toEqual(["d", "c", "b", "a"]);
  });

  it("الأرقام من القاعدة نصوص → أرقام", () => {
    const r = toQualityRow({ branch_code: "02", sman: "X", salesman_name: null, invoices: "12", rec: "3", cards: "1", customers: "9", returners: "2", on_time: "10", entry_known: "12" });
    expect(r.invoices).toBe(12);
    expect(pointsOf(r).score).not.toBeNull();
  });
});

// ورق الاجتماع: الأمثلة تتحسب من الأرقام — نفس أرقام نوفمبر 2026 (من جوايز نوفمبر).
import { describe, expect, it } from "vitest";
import { fixList, howCounted, quality } from "@/lib/meetingPaper";
import type { AwardBranch, AwardPerson } from "@/lib/awards";

const B = (code: string, name: string, grams: number, prevGrams: number, invoices: number, rec: number, onTime: number | null, cards: number, customers: number, returners: number, old: number): AwardBranch =>
  ({ code, name, grams, prevGrams, invoices, rec, onTime, waPct: null, team: [], cards, customers, returners, old });
const branches = [
  B("01", "حي الأندلس", 3011.6, 2514.2, 61, 37, 88, 3, 37, 3, 43),
  B("02", "القادسية", 644.5, 1379.7, 46, 4, 6, 0, 3, 0, 19),
  B("03", "الجرابة", 3257.2, 2182, 84, 0, 0, 0, 0, 0, 32),
  B("05", "النوفليين", 2193.3, 1517.4, 59, 32, 14, 9, 31, 2, 38),
];
const P = (name: string, code: string, manager: boolean, invoices: number, rec: number, cards: number, customers: number, returners: number, onTime: number | null, evalFinal: number | null, old: number, pieces: number): AwardPerson =>
  ({ id: `${code}|${name}`, name, code, manager, invoices, grams: 0, rec, cards, customers, returners, onTime, evalFinal, old, pieces });
const people = [
  P("مهيمن", "01", false, 31, 15, 1, 15, 1, 92, 4.37, 13, 43), P("احمد", "01", false, 23, 20, 2, 20, 1, 87, 4.36, 16, 37), P("عبدالله", "01", true, 7, 2, 0, 2, 1, 71, 4.82, 14, 22),
  P("مالك", "02", false, 21, 2, 0, 2, 0, 10, null, 5, 12), P("سراج", "02", false, 3, 1, 0, 1, 0, 0, null, 2, 5),
  P("امحمد الهمالي", "03", false, 38, 0, 0, 0, 0, 0, 5, 10, 39), P("علي عمورة", "03", true, 32, 0, 0, 0, 0, 0, null, 18, 49),
  P("محمد", "05", false, 39, 21, 9, 21, 0, 22, 5, 18, 56),
];

describe("ورق الاجتماع — كيف تنحسب", () => {
  const how = Object.fromEntries(howCounted(branches, people, [
    { code: "01", asked: 40, replied: 30, pct: 75, median: 6 }, { code: "02", asked: 40, replied: 12, pct: 30, median: 25 },
  ]).map((x) => [x.title, x]));
  it("التسجيل: الأعلى احمد 20 من 23، والأقل الهمالي 0 من 38 (المتعادل بصفر: صاحب الفواتير الأكثر)", () => {
    expect(how["سجّل الزبون"].examples[0]).toBe("الأعلى: احمد (حي الأندلس) — الاسم والرقم في 20 من 23 فاتورة (87%).");
    expect(how["سجّل الزبون"].examples[1]).toBe("الأقل: امحمد الهمالي (الجرابة) — 0 من 38 فاتورة (0%)، يعني ولا زبون واحد ينعرف مين هو.");
    expect(how["سجّل الزبون"].examples[2]).toBe("في الفروع: حي الأندلس 37 من 61 (61%)، والجرابة 0 من 84 (0%).");
  });
  it("الولاء: الأعلى محمد، واللي ما عندهمش ولا فاتورة بالاسم — سراج (3 فواتير) ما يدخلش", () => {
    expect(how["بطاقة الولاء"].examples[0]).toBe("الأعلى: محمد (النوفليين) — 9 من 39 فاتورة لزباين عندهم بطاقة (23%).");
    expect(how["بطاقة الولاء"].examples[1]).toContain("عبدالله (حي الأندلس) من 7 فواتير");
    expect(how["بطاقة الولاء"].examples[1]).not.toContain("سراج");
  });
  it("الواتساب والتطوّر بالأرقام", () => {
    expect(how["الرد في قروب الواتساب"].examples[0]).toBe("حي الأندلس رد على 30 من 40 طلب (75%)، ونص ردوده في خلال 6 دقايق، والقادسية رد على 12 من 40 طلب (30%)، ونص ردوده في خلال 25 دقيقة.");
    expect(how["الرد في قروب الواتساب"].what).toContain("في خلال 3 ساعات");
    expect(how["التطوّر (للفروع)"].examples).toEqual([
      "الجرابة: 3,257 جم قدام 2,182 جم على قد عادته = +49%", "النوفليين: 2,193 جم قدام 1,517 جم على قد عادته = +45%",
      "حي الأندلس: 3,012 جم قدام 2,514 جم على قد عادته = +20%", "القادسية: 645 جم قدام 1,380 جم على قد عادته = -53%",
    ]);
  });
  it("الجودة: نفس حسبة الجداول، والمثال يبيّن الأجزاء", () => {
    expect(quality({ invoices: 23, rec: 20, cards: 2, customers: 20, returners: 1, onTime: 87 }).score).toBe(61); // (20/23 + 2/23 + 0.87) ÷ 3 — بلا «نسبة الراجعين»
    expect(quality({ invoices: 3, rec: 1, cards: 0, customers: 1, returners: 0, onTime: 0 }).score).toBeNull();
    expect(how["«الجودة» من 100 (في الجداول)"].examples[0]).toBe("احمد (حي الأندلس) جودته 61: سجّل الزبون 87% + بطاقة الولاء 9% + في وقتها 87% — متوسطهم 61.");
  });
  it("بلا ملف واتساب: يقول ما انحسبتش", () => {
    const w = howCounted(branches, people, null).find((x) => x.title === "الرد في قروب الواتساب")!;
    expect(w.examples).toEqual(["ما فيش ملف واتساب للشهر هذا — النقطة هذي ما انحسبتش."]);
  });
});

describe("ورق الاجتماع — تصليحات", () => {
  const fx = fixList({
    branches, people, open: false, noWa: false, extras: [{ name: "عبدالرحمن البلعزي (عبدو)" }, { name: "عامل 1" }],
    checks: {
      internal: [{ branch_code: "01", invoice_no: "1228", date: "2026-11-07", customer: "دهب مسبوك", grams: 162.91 }],
      suspect: [{ branch_code: "03", invoice_no: "942", date: "2026-11-16", seller: "علي عمورة", grams: 122.51, lines: 3, rate: 1141, usual: 1349 }],
      no_seller: [{ branch_code: "02", invoices: 3, grams: 70 }],
    },
  });
  const by = Object.fromEntries(fx.map((x) => [x.title, x]));
  it("التقييم الناقص بالأسماء (المشرف علي، والموظف مالك — سراج فواتيره قليلة)", () => {
    expect(by["ناقصهم تقييم الشهر"].lines[0]).toContain("علي عمورة (الجرابة)");
    expect(by["ناقصهم تقييم الشهر"].lines[1]).toContain("مالك (القادسية)");
    expect(by["ناقصهم تقييم الشهر"].lines[1]).not.toContain("سراج");
  });
  it("الفاتورة المشكوك فيها بتفاصيلها، والمسبوك للعلم، والعمال بلا أسماء", () => {
    const s = by["فاتورة تبي مراجعة: الجرابة رقم 942 (16/11)"];
    expect(s.tone).toBe("amber");
    expect(s.lines[0]).toBe("3 قطع وزنها 122.51 جم، بلا اسم زبون، والجرام بـ 1,141 د.ل والمعتاد في الفرع 1,349 — غالباً بيعة جملة ولا مسبوك ما تكتبش اسمه.");
    expect(s.lines[1]).toContain("على علي عمورة و");
    expect(by["مسبوك وكسر — طالعين من الحسبة"].lines[0]).toBe("حي الأندلس فاتورة 1228 (7/11) «دهب مسبوك» 162.91 جم — مش بيع لزبون، فما تنحسبش للفرع ولا لحد.");
    expect(by["«برا الجوايز» ناقصها أسماء"].lines[0]).toContain("«عامل 1»");
    expect(by["فواتير بلا اسم بائع"].lines[0]).toBe("القادسية 3 فواتير (70 جم) — ما تنحسب لحتى حد في الجوايز.");
    expect(by[`أقل من 5 فواتير — ما دخلوش ترتيب الموظفين`].lines[0]).toContain("سراج (القادسية) 3 فواتير");
  });
});

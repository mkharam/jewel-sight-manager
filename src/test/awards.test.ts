// جوايز نوفمبر 2026 بالأرقام الحقيقية — القواعد تطلّع نفس اللي يطلع بالعقل.
import { describe, expect, it } from "vitest";
import { awardMoney, computeAwards, improvements, thanksList, type AwardBranch, type AwardPerson } from "@/lib/awards";

const B = (code: string, name: string, grams: number, prevGrams: number, invoices: number, rec: number, onTime: number, waPct: number, team: string[]): AwardBranch =>
  ({ code, name, grams, prevGrams, invoices, rec, onTime, waPct, team });
const branches = [
  B("01", "حي الأندلس", 2998.5, 2514.2, 57, 37, 88, 62, ["مهيمن", "احمد", "عبدالله"]),
  B("02", "القادسية", 644.5, 1379.7, 46, 4, 6, 42, ["مالك", "معاد", "غازي", "سراج"]),
  B("03", "الجرابة", 3257.2, 2182, 84, 0, 0, 45, ["امحمد الهمالي", "علي عمورة", "القمودي"]),
  B("05", "النوفليين", 2193.3, 1517.4, 59, 32, 14, 41, ["محمد", "امحمد", "اشرف"]),
];
const P = (name: string, code: string, manager: boolean, invoices: number, grams: number, rec: number, cards: number, customers: number, returners: number, onTime: number | null, evalFinal: number | null): AwardPerson =>
  ({ id: `${code}|${name}`, name, code, manager, invoices, grams, rec, cards, customers, returners, onTime, evalFinal });
const people = [
  P("مهيمن", "01", false, 27, 921, 15, 1, 15, 1, 92, 4.37), P("احمد", "01", false, 23, 759, 20, 4, 20, 1, 87, 4.36), P("عبدالله", "01", true, 7, 1242, 2, 0, 2, 1, 71, 4.82),
  P("مالك", "02", false, 21, 291, 2, 0, 2, 0, 10, null), P("معاد", "02", false, 17, 122, 1, 0, 1, 0, 6, null), P("غازي", "02", true, 5, 61, 0, 0, 0, 0, 0, null),
  P("امحمد الهمالي", "03", false, 38, 564, 0, 0, 0, 0, 0, 5), P("علي عمورة", "03", true, 32, 2391, 0, 0, 0, 0, 0, null), P("القمودي", "03", false, 14, 275, 0, 0, 0, 0, 0, 5),
  P("محمد", "05", false, 39, 1645, 21, 9, 21, 0, 22, 5), P("امحمد", "05", false, 13, 420, 7, 0, 7, 1, 0, 4.51), P("اشرف", "05", true, 7, 121, 4, 0, 3, 1, 0, 5),
];

describe("جوايز الشهر", () => {
  const a = Object.fromEntries(computeAwards(branches, people).map((x) => [x.key, x]));
  it("الفروع: أحسن فرع حي الأندلس، وأكثر تطوّر النوفليين (الجرابة كبرت أكثر لكن ما تسجّلش الزباين)", () => {
    expect(a.branch.winner).toBe("حي الأندلس");
    expect(a.improved.winner).toBe("النوفليين");
  });
  it("أحسن مشرف عبدالله (تعادل النقاط مع اشرف — فريقه يسجّل أكثر)", () => {
    expect(a.manager.winner).toBe("عبدالله");
  });
  it("الموظفين: من الأكبر للأصغر — أحسن موظف احمد (أعلى نتيجة)، الفواتير مهيمن، المبيعات محمد", () => {
    expect(a.employee.winner).toBe("احمد");
    expect(a.employee.why).toMatch(/^56 من 100/);
    expect(a.invoices.winner).toBe("مهيمن");
    expect(a.sales.winner).toBe("محمد");
  });

  it("الوزن داخل بنسبة صغيرة: يفرّق لما الفواتير قريبة، وما يغطّيش على الباقي", () => {
    // نفس الفواتير تقريباً ووزن أكبر بكثير ← الوزن يرجّح.
    const x = [P("أ", "01", false, 20, 2000, 0, 0, 0, 0, 0, null), P("ب", "01", false, 21, 200, 0, 0, 0, 0, 0, null)];
    expect(Object.fromEntries(computeAwards(branches, x).map((y) => [y.key, y])).employee.winner).toBe("أ");
    // فرق كبير في التسجيل ← الوزن ما يقلبش النتيجة.
    const y = [P("أ", "01", false, 20, 2000, 2, 0, 0, 0, 20, 4), P("ب", "01", false, 20, 200, 18, 2, 0, 0, 90, 4.5)];
    expect(Object.fromEntries(computeAwards(branches, y).map((z) => [z.key, z])).employee.winner).toBe("ب");
  });
  const all = computeAwards(branches, people);
  const money = Object.fromEntries(awardMoney(all, 10000).map((x) => [x.key, x]));

  it("الفلوس: 10,000 على الفايزين — الفرع بالتساوي على فريقه (الجمعة برّا الميزانية)", () => {
    expect(money.branch.amount).toBe(3000);
    expect(money.branch.pay.map((x) => x.amount)).toEqual([1000, 1000, 1000]);
    expect(money.sales.amount).toBe(1250);
    expect("friday" in money).toBe(false);
    const by = new Map<string, number>();
    for (const x of Object.values(money)) for (const p of x.pay) by.set(p.name, (by.get(p.name) ?? 0) + p.amount);
    expect(Object.fromEntries(by)).toEqual({ "احمد": 2500, "مهيمن": 2250, "عبدالله": 2500, "محمد": 1750, "امحمد": 500, "اشرف": 500 });
    expect([...by.values()].reduce((a, b) => a + b, 0)).toBe(10000);
  });

  it("جايزة ما فيهاش فايز: فلوسها تتقسم على الباقيين (المجموع يبقى 10,000)", () => {
    const m = awardMoney(computeAwards(branches, people.filter((p) => !p.manager)), 10000);
    expect(m.find((x) => x.key === "manager")!.amount).toBe(0);
    expect(m.reduce((a, x) => a + x.amount, 0)).toBeGreaterThanOrEqual(9998);
  });

  it("يستحقوا الشكر: اللي قربوا وما خذوش حتى جايزة — واللي خذوا جايزة لحالهم بملاحظاتهم", () => {
    const { thanks, winners } = thanksList(all);
    expect(thanks.map((x) => x.name).sort()).toEqual(["الجرابة", "امحمد الهمالي"].sort());
    expect(thanks.find((x) => x.name === "امحمد الهمالي")!.notes[0]).toContain("ناقصه");
    expect(thanks.find((x) => x.name === "الجرابة")!.notes[0]).toContain("لو يسجّل");
    const w = Object.fromEntries(winners.map((x) => [x.name, x]));
    expect(Object.keys(w).sort()).toEqual(["النوفليين", "اشرف", "مهيمن", "محمد"].sort());
    expect(w["النوفليين"].won).toEqual(["أكثر فرع تطوّر"]);
    expect(w["اشرف"].won).toEqual(["أكثر فرع تطوّر"]);
    expect(w["اشرف"].notes[0]).toContain("أحسن مشرف");
    expect(w["مهيمن"].won).toEqual(["أحسن فرع", "أحسن فواتير"]);
  });

  it("شن ناقص اللي ما ربحوش: الضعاف بالأرقام، والهدف اللي كان يخلّيهم يربحوا", () => {
    const im = Object.fromEntries(improvements(branches, people, all).map((x) => [x.name, x]));
    // الفايزين بجوايزهم ما يطلعوش (حي الأندلس، عبدالله، احمد، مهيمن، محمد).
    for (const n of ["حي الأندلس", "عبدالله", "احمد", "مهيمن", "محمد"]) expect(im[n]).toBeUndefined();
    expect(im["القادسية"].weak).toBe(true);
    expect(im["القادسية"].problems.join(" ")).toContain("نزل −53%");
    expect(im["الجرابة"].toWin.join(" ")).toContain("يسجّل الزبون في 17 من 84");
    expect(im["علي عمورة"].problems.join(" ")).toContain("ما قيّموهش");
    expect(im["امحمد الهمالي"].toWin.join(" ")).toContain("7 فواتير زيادة");
    expect(im["اشرف"].got).toEqual(["أكثر فرع تطوّر"]);
    // الهدف فعلاً يربّح: مالك لو سجّل وقتها زي ما مكتوب يعدّي احمد في «أحسن موظف».
    expect(im["مالك"].toWin[0]).toMatch(/يسجّل الزبون في 19 من 21 و90%/);
  });
});

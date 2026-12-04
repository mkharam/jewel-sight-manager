// جوايز نوفمبر 2026 بالأرقام الحقيقية — القواعد تطلّع نفس اللي يطلع بالعقل.
import { describe, expect, it } from "vitest";
import { awardMoney, computeAwards, thanksList, type AwardBranch, type AwardPerson, type FridayShift } from "@/lib/awards";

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
  it("الموظفين: كل واحد جايزة وحدة — المبيعات محمد، الفواتير احمد، أحسن موظف مهيمن", () => {
    expect(a.sales.winner).toBe("محمد");
    expect(a.invoices.winner).toBe("احمد");
    expect(a.employee.winner).toBe("مهيمن");
  });
  // جمعة 27 نوفمبر: اللي باعوا فيها.
  const fri: FridayShift[] = [["احمد", "حي الأندلس"], ["مهيمن", "حي الأندلس"], ["معاد", "القادسية"], ["سراج", "القادسية"], ["امحمد الهمالي", "الجرابة"],
    ["القمودي", "الجرابة"], ["علي عمورة", "الجرابة"], ["اشرف", "النوفليين"], ["امحمد", "النوفليين"], ["محمد", "النوفليين"]].map(([name, branch]) => ({ name, branch, days: 1 }));
  const all = computeAwards(branches, people, fri);
  const money = Object.fromEntries(awardMoney(all, 10000).map((x) => [x.key, x]));

  it("الفلوس: 10,000 على الفايزين — الفرع بالتساوي على فريقه، والجمعة بعدد الجمعات", () => {
    expect(money.branch.amount).toBe(2500);
    expect(money.branch.pay.map((x) => x.amount)).toEqual([833, 833, 833]);
    expect(money.sales.amount).toBe(1000);
    expect(money.friday.amount).toBe(1500);
    expect(money.friday.pay).toHaveLength(10);
    expect(money.friday.pay[0].amount).toBe(150);
    const total = Object.values(money).reduce((a, x) => a + x.amount, 0);
    expect(total).toBe(10000);
  });

  it("كشف الصرف لنوفمبر", () => {
    const by = new Map<string, number>();
    for (const x of Object.values(money)) for (const p of x.pay) by.set(p.name, (by.get(p.name) ?? 0) + p.amount);
    expect([...by.values()].reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(9995);
  });

  it("جايزة ما فيهاش فايز: فلوسها تتقسم على الباقيين (المجموع يبقى 10,000)", () => {
    const m = awardMoney(computeAwards(branches, people, []), 10000);
    expect(m.find((x) => x.key === "friday")!.amount).toBe(0);
    expect(m.reduce((a, x) => a + x.amount, 0)).toBeGreaterThanOrEqual(9998);
  });

  it("يستحقوا الشكر: اللي قربوا — وما فيهمش حد ربح جايزة", () => {
    const t = thanksList(all);
    const names = t.map((x) => x.name);
    expect(names).toEqual(expect.arrayContaining(["النوفليين", "الجرابة", "اشرف", "امحمد الهمالي"]));
    expect(names).not.toContain("مهيمن");
    expect(t.find((x) => x.name === "امحمد الهمالي")!.notes[0]).toContain("ناقصه فاتورتين");
    expect(t.find((x) => x.name === "الجرابة")!.notes[0]).toContain("لو يسجّل");
  });
});

import { describe, expect, it } from "vitest";
import { board21, of21, split21, without21, type K21Row } from "@/lib/karat21";

const row = (p: Partial<K21Row>): K21Row => ({
  branch_code: "01", sman: "01", seller: "احمد", invoice_no: "1", invoice_date: "2026-11-05", pieces: 1, grams: 100,
  amount_lyd: 150000, gold_lyd: 100000, only21: true, items: null, ...p,
});

describe("عيار 21 بروحه", () => {
  it("ينطرح من الوزن ووزن الفاتورة والربح", () => {
    const x = without21({ grams: 300, grams21: 100, invoices: 11, amount: 450000, gold: 300000 }, [row({})]);
    expect(x.grams).toBe(200);
    expect(x.avgInv).toBe(20);
    expect(x.abovePct).toBeCloseTo(50);
  });
  it("بلا عيار 21 ما يتبدّل شي", () => {
    expect(without21({ grams: 300, grams21: 0, invoices: 10, amount: 300, gold: 200 }, [])).toEqual({ grams: 300, avgInv: 30, abovePct: 50 });
  });
  it("الفرعين يبانوا حتى لو صفر، والفترة منفصلة عن السنة", () => {
    const b = board21([row({}), row({ invoice_no: "2", invoice_date: "2026-12-02", grams: 20, amount_lyd: 30000 })], "2026-12-01");
    expect(b.map((x) => x.code)).toEqual(["01", "03"]);
    expect(b[0].now.grams).toBe(20);
    expect(b[0].year.grams).toBe(120);
    expect(b[1].year.invoices).toBe(0);
  });
  it("الوزن الكلي ينكتب مفصول، وبلا عيار 21 ما يطلع شي", () => {
    const g = of21([{ branch_code: "01", ym: "2026-11", grams: 600, lyd: 9 }, { branch_code: "01", ym: "2026-10", grams: 50, lyd: 1 }, { branch_code: "03", ym: "2026-11", grams: 33, lyd: 1 }], "01");
    expect(g).toEqual({ g21: 650, s21: 10 });
    expect(split21(3764, g.g21)).toBe("عيار 18: 3,114 · عيار 21: 650 جم");
    expect(split21(3764, 0)).toBeNull();
  });
});

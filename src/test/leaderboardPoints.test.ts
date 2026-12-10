// نقاط المتصدرين = «أحسن موظف» في الجوايز (بلا تقييم المشرف)، والمشرفين لحالهم، وكم نقطة ضاعت في كل بند.
import { describe, expect, it } from "vitest";
import { buildBoard, ptsWord, raceBoard, toQualityRow, type QualityRow } from "@/lib/leaderboardPoints";
import { computeAwards, employeeScorer, type AwardPerson } from "@/lib/awards";

const row = (o: Partial<QualityRow>): QualityRow => ({
  branch_code: "01", sman: "A", salesman_name: "علي", is_manager: false, invoices: 24, rec: 13, cards: 2, customers: 20,
  returners: 1, on_time: 18, entry_known: 24, grams: 300, old_pieces: 4, pieces: 0, stock_old_share: null, ...o,
});
const rows: QualityRow[] = [
  row({ sman: "A", salesman_name: "علي" }),
  row({ sman: "B", salesman_name: "سالم", invoices: 40, rec: 30, cards: 10, customers: 35, returners: 6, on_time: 35, entry_known: 40, grams: 900, old_pieces: 10 }),
  row({ sman: "C", salesman_name: "خالد", invoices: 3, rec: 1, cards: 0, customers: 3, returners: 0, on_time: 3, entry_known: 3, grams: 40, old_pieces: 0 }),
  row({ branch_code: "02", sman: "M", salesman_name: "مشرف", is_manager: true, invoices: 60, rec: 20, cards: 5, customers: 50, returners: 9, on_time: 50, entry_known: 60, grams: 3000, old_pieces: 30 }),
];

describe("buildBoard", () => {
  const b = buildBoard(rows);

  it("المشرفين لحالهم، والموظفين بالترتيب (أقل من 5 فواتير تحت بلا نقاط)", () => {
    expect(b.managers.map((x) => x.sman)).toEqual(["M"]);
    expect(b.employees.map((x) => x.sman)).toEqual(["B", "A", "C"]);
    expect(b.employees[2].score).toBeNull();
  });

  it("نفس نقاط «أحسن موظف» في الجوايز", () => {
    const people: AwardPerson[] = rows.filter((r) => !r.is_manager).map((r) => ({
      id: `${r.branch_code}|${r.sman}`, name: r.salesman_name ?? r.sman, code: r.branch_code, manager: false, invoices: r.invoices,
      grams: r.grams, rec: r.rec, cards: r.cards, customers: r.customers, returners: r.returners,
      onTime: Math.round((r.on_time / r.entry_known) * 100), evalFinal: null, old: r.old_pieces,
    }));
    const sc = employeeScorer(people.filter((p) => p.invoices >= 5));
    for (const it of b.employees.filter((x) => x.score != null)) {
      expect(it.score).toBe(Math.round(sc.score(people.find((p) => p.id === it.id)!)! * 100));
    }
    // والفايز بـ«أحسن موظف» في الجوايز هو الأول هنا.
    const best = computeAwards([{ code: "01", name: "ف1", grams: 1200, prevGrams: 1000, invoices: 67, rec: 44, onTime: 80, waPct: null, team: ["علي", "سالم"], cards: 12, customers: 58, returners: 7 }], people)
      .find((a) => a.key === "employee");
    expect(best?.winner).toBe(b.employees[0].salesman_name);
  });

  it("النقاط اللي ضاعت مجموعها 100 − النقاط، و«اللي منزّله» أكثر بندين", () => {
    for (const it of [...b.employees, ...b.managers].filter((x) => x.score != null)) {
      expect(it.parts.reduce((a, x) => a + x.lost, 0)).toBe(100 - it.score!);
      const top = [...it.parts].sort((x, y) => y.lost - x.lost).slice(0, 2).filter((x) => x.lost > 0);
      expect(it.weakest.map((x) => x.lost)).toEqual(top.map((x) => x.lost));
    }
  });

  it("كل بند: كم يسوى (المجموع 100)، وشن ناقصه بالكلام لو ضاعت عليه نقاط — بلا «−7»", () => {
    for (const it of [...b.employees, ...b.managers].filter((x) => x.score != null)) {
      expect(it.parts.reduce((a, x) => a + x.max, 0)).toBe(100);
      for (const p of it.parts) {
        expect(p.max).toBeGreaterThanOrEqual(p.lost);
        expect(Boolean(p.tip)).toBe(p.lost > 0);
        expect(p.tip).not.toMatch(/[−-]\s*\d/);
      }
    }
    expect(ptsWord(1)).toBe("نقطة وحدة");
    expect(ptsWord(2)).toBe("نقطتين");
    expect(ptsWord(7)).toBe("7 نقاط");
    expect(ptsWord(12)).toBe("12 نقطة");
  });

  it("بلا تقييم المشرف ولا «نسبة الراجعين»، والوزن بالكلام بلا جرامات", () => {
    const a = b.employees.find((x) => x.sman === "A")!;
    expect(a.parts.some((x) => x.key === "eval")).toBe(false);
    expect(a.parts.map((x) => x.key)).not.toContain("retRate");
    expect(a.parts.find((x) => x.key === "grams")?.text).toBe("أقل من سالم في الوزن");
    expect(b.employees.find((x) => x.sman === "B")!.parts.find((x) => x.key === "grams")?.text).toBe("أكثر واحد في الوزن");
  });

  it("الأرقام من القاعدة نصوص → أرقام", () => {
    const r = toQualityRow({ branch_code: "02", sman: "X", salesman_name: null, is_manager: true, invoices: "12", rec: "3", cards: "1",
      customers: "9", returners: "2", on_time: "10", entry_known: "12", grams: "55.5", old_pieces: "2" });
    expect(r.grams).toBe(55.5);
    expect(r.is_manager).toBe(true);
  });
});

describe("raceBoard — سباق جوايز الموظفين", () => {
  const rb = raceBoard(rows, (r) => r.salesman_name ?? r.sman, (c) => `فرع ${c}`);

  it("كل جايزة لواحد، وكل واحد جايزة وحدة، والماشي ياخذها عنده «leads»", () => {
    const winners = rb.awards.map((a) => a.winner).filter(Boolean);
    expect(new Set(winners).size).toBe(winners.length);
    for (const a of rb.awards) if (a.winner) expect(rb.employees.find((e) => e.name === a.winner)?.leads).toContain(a.title);
  });

  it("المركز 1 في كل جايزة عنده أعلى نقاط، واللي فواتيره قليلة بلا مركز", () => {
    for (const k of ["employee", "sales"] as const) {
      const top = rb.employees.find((e) => e.races[k].rank === 1)!;
      const max = Math.max(...rb.employees.map((e) => e.races[k].score ?? -1));
      expect(top.races[k].score).toBe(max);
    }
    expect(rb.employees.find((e) => e.sman === "C")!.races.employee.rank).toBeNull();
  });

  it("اللي ما هوش ماشي ياخذ جايزة: عنده «باش يربح» بالأرقام، والمشرفين برا", () => {
    const rest = rb.employees.filter((e) => !e.leads && e.score != null);
    for (const e of rest) expect(e.toWin.length).toBeGreaterThan(0);
    expect(rb.employees.some((e) => e.is_manager)).toBe(false);
  });

  it("الموظفين ما يشوفوش جرامات: القوة والضعف وباش يربح والملاحظات كلهم بالكلام", () => {
    const texts = rb.employees.flatMap((e) => [...e.medals, ...e.problems, ...e.toWin, ...e.notes, ...e.parts.map((p) => p.text)]);
    expect(texts.filter((t) => /\d\s*جم/.test(t))).toEqual([]);
    expect(rb.employees.find((e) => e.sman === "B")!.medals.join(" ")).toContain("أكثر واحد في الوزن");
  });

  it("📈 أكثر واحد تحسّن: كم زادت نقاطه على الشهر اللي فات (بلا تقييم)، وبلا شهر قبله ما فيش فايز", () => {
    const more = [...rows,
      row({ sman: "D", salesman_name: "نوري", invoices: 12, rec: 8, cards: 1, customers: 8, returners: 0, on_time: 9, entry_known: 12, grams: 90 }),
      // «سامي» يبيع هلبا بلا تسجيل: ياخذ المبيعات، فنوري يقعد للتحسّن.
      row({ sman: "E", salesman_name: "سامي", invoices: 50, rec: 0, cards: 0, customers: 0, returners: 0, on_time: 0, entry_known: 50, grams: 2000, old_pieces: 20 })];
    const nm = (r: QualityRow) => r.salesman_name ?? r.sman, bn = (c: string) => `فرع ${c}`;
    const none = raceBoard(more, nm, bn);
    expect(none.hasPrev).toBe(false);
    expect(none.awards.find((a) => a.key === "rising")!.winner).toBeNull();
    // الشهر اللي فات نوري ما سجّلش حتى زبون — توا سجّل 8 من 12: هو اللي تحسّن.
    const prev = more.map((r) => (r.sman === "D" ? { ...r, rec: 0, cards: 0, customers: 0, on_time: 0 } : r));
    const rb2 = raceBoard(more, nm, bn, prev);
    expect(rb2.hasPrev).toBe(true);
    const nouri = rb2.employees.find((e) => e.sman === "D")!;
    expect(nouri.races.rising.score).toBeGreaterThan(0);
    expect(rb2.awards.find((a) => a.key === "rising")!.winner).toBe("نوري");
    expect(nouri.leads).toContain("أكثر واحد تحسّن");
    // كل واحد جايزة وحدة: «أحسن موظف» و«المبيعات» لغيره.
    expect(rb2.awards.map((a) => a.winner)).toEqual(expect.arrayContaining(["سالم", "سامي", "نوري"]));
  });
});

describe("القديم «على قد مخزون الفرع»", () => {
  it("نفس البيع، مخزون مختلف: اللي مخزونه أقل قديم ياخذ أكثر — والقديم ينكتب بالنسب", () => {
    // اثنين باعوا 45 قديمة من 100: الأول القديم 90% من مخزون فرعه، الثاني 50% — الثاني دفّع القديم أكثر.
    const rs = [
      row({ branch_code: "01", sman: "X", salesman_name: "س", old_pieces: 45, pieces: 100, stock_old_share: 0.9 }),
      row({ branch_code: "02", sman: "Y", salesman_name: "ص", old_pieces: 45, pieces: 100, stock_old_share: 0.5 }),
    ];
    const b = buildBoard(rs);
    const oldLost = (sman: string) => b.employees.find((x) => x.sman === sman)!.parts.find((p) => p.key === "old")!.lost;
    expect(oldLost("Y")).toBe(0);
    expect(oldLost("X")).toBeGreaterThan(0);
    expect(b.employees.find((x) => x.sman === "X")!.parts.find((p) => p.key === "old")!.text).toBe("القديم 45% من بيعه (و90% من مخزون فرعه)");
  });
  it("بلا نسبة المخزون: بالعدد زي قبل", () => {
    const b = buildBoard([row({ sman: "X", old_pieces: 10 }), row({ sman: "Y", old_pieces: 5 })]);
    expect(b.employees.find((x) => x.sman === "X")!.parts.find((p) => p.key === "old")!.text).toBe("10 قطعة قديمة — الأكثر 10");
  });
});

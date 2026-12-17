// الحضور من جهاز البصمة: قراءة «إجمالي بطاقة الوقت» (كل جهاز بشكل)، الفرع والبائع، وحسبة اليوم.
import { describe, expect, it } from "vitest";
import { strToU8, zipSync } from "fflate";
import {
  DEFAULT_SETTINGS, dayResult, guessBranch, guessSeller, notPunching, parsePersonLine, parseTimecard, payrollRow, personMonth, punchesOf, readXlsx,
  type AttPerson, type PersonMonth, type SellerRef,
} from "@/lib/attendance";

/** xlsx صغير: كل الخلايا نصوص من sharedStrings. */
function xlsx(rows: string[][]) {
  const strings: string[] = [];
  const idx = (s: string) => { let i = strings.indexOf(s); if (i < 0) { i = strings.length; strings.push(s); } return i; };
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const col = (i: number) => String.fromCharCode(65 + i);
  const sheet = `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows.map((r, ri) =>
    `<row r="${ri + 1}">${r.map((v, ci) => (v === "" ? "" : `<c r="${col(ci)}${ri + 1}" t="s"><v>${idx(v)}</v></c>`)).join("")}</row>`).join("")}</sheetData></worksheet>`;
  const sst = `<?xml version="1.0"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${strings.map((s) => `<si><t>${esc(s)}</t></si>`).join("")}</sst>`;
  // TextEncoder في jsdom يرجّع Uint8Array من عالم ثاني، وfflate يحسبه كائن — ننسخوه.
  const u8 = (x: string) => new Uint8Array(strToU8(x));
  return zipSync({ "xl/worksheets/sheet1.xml": u8(sheet), "xl/sharedStrings.xml": u8(sst) });
}

const head = ["إجمالي بطاقة الوقت-الحساب حسب الشخص"];
describe("قراءة ملف البصمة", () => {
  it("شكل النوفليين: سجل الحضور وحالة الجهاز", () => {
    const rows = readXlsx(xlsx([
      head, ["وقت التصدير: 2026-11-30 18:24"], ["الفترة الزمنية: 2026-11-01 - 2026-11-30"],
      ["الاسم الأول:أمحمد / اسم العائلة:نشوان/ بطاقة الهوية:3 القسم:مخرم النوفليين"],
      ["التاريخ", "أسبوع", "الفترة الزمنية", "وقت تسجيل الوصول المطلوب", "وقت تسجيل الانصراف المطلوب", "سجل الحضور", "إجمالي ساعات العمل", "حالة الحضور"],
      ["2026-11-30", "الاثنين", "توقيت العمل", "11:30", "22:00", "12:16-لا شيء", "00 : 00", "L"],
      ["2026-11-29", "الأحد", "توقيت العمل", "11:30", "22:00", "12:12-21:36", "09 : 23", "L"],
      ["2026-11-28", "السبت", "توقيت العمل", "11:30", "22:00", "-", "00 : 00", "A"],
      ["الإجمالي", "-", "-", "-", "-", "-", "159 : 26", "-"],
    ]));
    const c = parseTimecard(rows);
    expect(c).toMatchObject({ exportedAt: "2026-11-30T18:24", from: "2026-11-01", to: "2026-11-30" });
    expect(c.people).toHaveLength(1);
    expect(c.people[0]).toMatchObject({ deviceName: "أمحمد نشوان", deviceId: "3", dept: "مخرم النوفليين" });
    expect(c.people[0].days).toEqual([
      { day: "2026-11-30", punches: ["12:16"], status: "L" },
      { day: "2026-11-29", punches: ["12:12", "21:36"], status: "L" },
      { day: "2026-11-28", punches: [], status: "A" },
    ]);
  });

  it("شكل الجرابة (أعمدة زايدة) وحي الأندلس (أعمدة ناقصة)، وأكثر من موظف", () => {
    const c = parseTimecard(readXlsx(xlsx([
      head,
      ["الاسم الأول:علي اسم العائلة: عمورة  بطاقة الهوية:4 القسم:All Departments/مخرم الجرابة"],
      ["التاريخ", "أسبوع", "الفترة الزمنية", "وقت تسجيل الانصراف المطلوب", "وقت تسجيل الوصول الفعلي", "وقت تسجيل الانصراف الفعلي", "سجل الحضور", "ساعات العمل المطلوبة", "إجمالي ساعات العمل", "حالة الحضور"],
      ["2026-11-23", "الاثنين", "زمني مرن", "05:04", "21:44", "21:44", "21:44-لا شيء", "00 : 01", "00 : 00", "A"],
      ["الاسم الأول:مالك دومه اسم العائلة: بطاقة الهوية:3 القسم:مخرم بن عاشور"],
      ["التاريخ", "أسبوع", "سجل الحضور", "ساعات العمل المطلوبة", "إجمالي ساعات العمل", "حالة الحضور"],
      ["2026-11-30", "الاثنين", "11:47-21:41", "00 : 01", "09 : 53", "ح"],
    ])));
    expect(c.people.map((p) => [p.deviceName, p.dept])).toEqual([["علي عمورة", "مخرم الجرابة"], ["مالك دومه", "مخرم بن عاشور"]]);
    expect(c.people[0].days[0].punches).toEqual(["21:44"]);
    expect(c.people[1].days[0]).toMatchObject({ punches: ["11:47", "21:41"], status: "ح" });
  });

  it("ملف مش بطاقة وقت", () => {
    expect(() => parseTimecard(readXlsx(xlsx([["اسم", "رقم"]])))).toThrow(/ما لقيتش موظفين/);
    expect(() => readXlsx(new Uint8Array([1, 2, 3]))).toThrow(/مش Excel/);
  });

  it("البصمات: ترتيب، وبصمتين ورا بعض = وحدة", () => {
    expect(punchesOf("9:05-12:00-12:01-22:10")).toEqual(["09:05", "12:00", "22:10"]);
    expect(punchesOf("-")).toEqual([]);
    expect(parsePersonLine("الاسم الأول:عبدالرحمن البلعزي اسم العائلة: بطاقة الهوية:1 القسم:مخرم حي الاندلس")).toMatchObject({ deviceName: "عبدالرحمن البلعزي", deviceId: "1" });
  });
});

describe("الفرع والبائع", () => {
  const branches = [{ code: "01", name: "01 - حي الأندلس" }, { code: "02", name: "02 - القادسية" }, { code: "03", name: "03 - الجرابة" }, { code: "05", name: "05 - النوفليين" }];
  it("الفرع من القسم، و«بن عاشور» = القادسية، وإلا من اسم الملف", () => {
    expect(guessBranch("مخرم حي الاندلس", "", branches)).toBe("01");
    expect(guessBranch("مخرم بن عاشور", "", branches)).toBe("02");
    expect(guessBranch("All", "إجمالي_بطاقة_الوقت_الجرابة_2026-11-01.xlsx", branches)).toBe("03");
    expect(guessBranch("مخرم", "x.xlsx", branches)).toBeNull();
  });

  const sellers: SellerRef[] = [
    { branch_code: "01", sman: "01", name: "AHMED" }, { branch_code: "01", sman: "02", name: "ABDUALLAH" }, { branch_code: "01", sman: "03", name: "MOHAIMEN" },
    { branch_code: "01", sman: "04", name: "بيعة مشتركة", shared: true },
    { branch_code: "02", sman: "00", name: "SIRAG" }, { branch_code: "02", sman: "01", name: "GAZI" }, { branch_code: "02", sman: "02", name: "MALEK" }, { branch_code: "02", sman: "03", name: "MOAD" },
    { branch_code: "03", sman: "01", name: "علي عمورة" }, { branch_code: "03", sman: "02", name: "امحمد الهمالي" }, { branch_code: "03", sman: "03", name: "عبد الرحمن القمودي" },
    { branch_code: "05", sman: "01", name: "محمد" }, { branch_code: "05", sman: "02", name: "امحمد" }, { branch_code: "05", sman: "03", name: "اشرف" },
  ];
  it("اسم البصمة ← بائع أمارسوفت (عربي ولا إنجليزي)", () => {
    const cases: [string, string, string | null][] = [
      ["عبد الله الرياني", "01", "01|02"], ["عبد المهيمن ورغ", "01", "01|03"], ["احمد المصري", "01", "01|01"], ["عبدالرحمن البلعزي", "01", null],
      ["معاذ بن عثمان", "02", "02|03"], ["مالك دومه", "02", "02|02"], ["سراج دقدوق", "02", "02|00"],
      ["علي عمورة", "03", "03|01"], ["عبد الرحمن القمودي", "03", "03|03"], ["امحمد الهمالي", "03", "03|02"],
      ["أمحمد نشوان", "05", "05|02"], ["محمد المويلحي", "05", "05|01"],
    ];
    for (const [name, b, want] of cases) expect(guessSeller(name, b, sellers), name).toBe(want);
  });
});

describe("حسبة اليوم والشهر", () => {
  const p: AttPerson = { id: "p", branch_code: "05", device_name: "x", name: "x", seller: "05|01", salary: 1300, shift_start: null, shift_end: null, active: true };
  const s = { ...DEFAULT_SETTINGS, late_fee: 5, miss_fee: 10 };
  const day = (d: string, punches: string[], partial = false) => ({ day: d, punches, partial });

  it("حضر في وقته، تأخّر، خرج بدري", () => {
    expect(dayResult(p, day("2026-11-29", ["11:40", "22:05"]), s, 0, [])).toMatchObject({ kind: "ok", late: 0, early: 0, worked: 625, fee: 0 });
    expect(dayResult(p, day("2026-11-29", ["12:16", "21:36"]), s, 0, [])).toMatchObject({ late: 46, early: 24, fee: 5 });
  });

  it("بصمة وحدة: قبل نص الدوام دخول، بعده خروج — ويوم التصدير ما ينحسبش ناقص", () => {
    expect(dayResult(p, day("2026-11-29", ["12:00"]), s, 0, [])).toMatchObject({ inT: "12:00", missing: "out", fee: 10 + 5 });
    expect(dayResult(p, day("2026-11-29", ["21:44"]), s, 0, [])).toMatchObject({ outT: "21:44", missing: "in" });
    expect(dayResult(p, day("2026-11-30", ["12:00"], true), s, 0, [])).toMatchObject({ missing: null });
  });

  it("بلا بصمة: عنده فواتير = حضر بلا بصمة، ما عندهش = غياب (يوم من المرتب)، والجمعة راحة", () => {
    expect(dayResult(p, day("2026-11-29", []), s, 3, [])).toMatchObject({ kind: "nopunch", fee: 10 });
    expect(dayResult(p, day("2026-11-29", []), s, 0, [])).toMatchObject({ kind: "absent", fee: 50 });
    expect(dayResult(p, day("2026-11-27", []), s, 0, [])).toMatchObject({ kind: "off", fee: 0, workedOff: false });
    // جمعة مخرّم: خدم في يوم الراحة — يبان، وما فيهوش خصم.
    expect(dayResult(p, day("2026-11-27", ["14:00"]), s, 5, [])).toMatchObject({ kind: "off", fee: 0, workedOff: true });
    expect(dayResult(p, day("2026-11-30", [], true), s, 0, [])).toMatchObject({ kind: "open", fee: 0 });
  });

  it("إجازة وعذر وخصم يدوي", () => {
    const a = (kind: "leave" | "excused" | "deduct", amount: number | null = null) => ({ person_id: "p", day: "2026-11-29", kind, amount, note: null });
    expect(dayResult(p, day("2026-11-29", []), s, 0, [a("leave")])).toMatchObject({ kind: "leave", fee: 0 });
    expect(dayResult(p, day("2026-11-29", []), s, 0, [a("excused")])).toMatchObject({ kind: "absent", excused: true, fee: 0 });
    expect(dayResult(p, day("2026-11-29", ["12:30", "22:00"]), s, 0, [a("deduct", 20)])).toMatchObject({ fee: 5, manual: 20 });
  });

  it("الشهر: العدّ، والخصم، و«ما يبصمش»", () => {
    const days = [
      day("2026-11-01", ["11:30", "22:00"]), day("2026-11-02", ["12:00", "22:00"]), day("2026-11-03", []), day("2026-11-04", []),
      day("2026-11-05", []), day("2026-11-06", []), day("2026-11-07", []),
    ].map((d) => ({ ...d, person_id: "p" }));
    const m = personMonth(p, days, s, new Map([["2026-11-04", 2], ["2026-11-05", 1], ["2026-11-07", 4]]),
      [{ person_id: "p", day: "2026-11-10", kind: "deduct", amount: 15, note: "تأخير التسليم" }]);
    expect(m).toMatchObject({ work: 6, present: 2, nopunch: 3, absent: 1, late: 1, lateMin: 30, punchPct: 33, fee: 5 + 30 + 50, manual: 15, total: 100 });
    expect(m.days.map((d) => d.day)).toContain("2026-11-10");
    expect(notPunching(m)).toBe(true);
  });
});

describe("payrollRow — كشف المرتبات", () => {
  const base = { work: 26, present: 24, nopunch: 0, absent: 2, leave: 0, excused: 0, late: 3, lateMin: 60, early: 0, missing: 0, offWorked: 0, hours: 200, punchPct: 92, days: [] };
  const person = { id: "x", branch_code: "01", device_name: "a", device_id: null, name: "عبد الرحمن", seller: null, salary: 5000, shift_start: null, shift_end: null, active: true };
  const s = { ...DEFAULT_SETTINGS, absent_fee: 300, late_fee: 0 };
  it("زي ملف Excel: المرتب − الغياب × 300 − الاستقطاعات − السلفة + الإضافي", () => {
    const m = { ...base, person, fee: 600, manual: 0, total: 600 } as unknown as PersonMonth;
    const p = payrollRow(m, s, { extra: 200, deduct: 900, advance: 100, note: null });
    expect(p.absentDed).toBe(600);
    expect(p.other).toBe(0);
    expect(p.net).toBe(5000 - 600 + 200 - 900 - 100);
  });
  it("اللي ما يبصمش: غيابه ما ينخصمش آلي، والخصم اليدوي يقعد", () => {
    const m = { ...base, punchPct: 20, person, fee: 600, manual: 50, total: 650 } as unknown as PersonMonth;
    const p = payrollRow(m, s, undefined);
    expect(p.absentSure).toBe(false);
    expect(p.absentDed).toBe(0);
    expect(p.other).toBe(50);
    expect(p.net).toBe(4950);
  });
});

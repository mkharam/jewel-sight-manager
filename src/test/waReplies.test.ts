// سرعة الرد في قروب الواتساب: قراءة التصدير (آيفون وأندرويد) والحسبة.
import { describe, expect, it } from "vitest";
import { computeReplies, waCover, parseChat, verdictOf, vsUsual, waAllTime, waMonths, waRows, type WaMsg, type WaPerson } from "@/lib/waReplies";

const ios = [
  "[1/11/2026, 2:00:00 PM] Uncle Mohamed: ‎image omitted",
  "[1/11/2026, 2:00:30 PM] Uncle Mohamed: ‎image omitted",
  "[1/11/2026, 2:05:00 PM] مهيمن: حي الاندلس لا",
  "[1/11/2026, 2:12:00 PM] ~ مالك دومه: قادسيه لايوجد",
  "[1/11/2026, 2:40:00 PM] Ahme Unkel: الجرابه",
  // طلب ثاني: النوفليين لقاها بالوزن، الجرابة ما ردتش قبلها → ما تنحسبش عليها.
  "[1/11/2026, 4:00:00 PM] Ahme Unkel: وين موجود هادا؟",
  "[1/11/2026, 4:03:00 PM] Emhamed: نوفليين 12.40 جرام",
  "[1/11/2026, 4:30:00 PM] مهيمن: حي الاندلس لا",
  // طلب ثالث: الجرابة ردت، واللي سأل قال «تم» → الباقيين تمام.
  "[1/11/2026, 6:00:00 PM] Uncle Mohamed: \u200eimage omitted",
  "[1/11/2026, 6:04:00 PM] Ahme Unkel: الجرابة لا",
  "[1/11/2026, 6:10:00 PM] Uncle Mohamed: تم شكرا",
  // برّا الدوام: ما ينحسبش.
  "[1/11/2026, 11:30:00 PM] Uncle Mohamed: وين هادا؟",
  "سطر ثاني لنفس الرسالة",
].join("\n");

const people: WaPerson[] = [
  { wa_name: "Uncle Mohamed", branch_code: null, role: "asker", mgmt: true },
  { wa_name: "مهيمن", branch_code: "01", role: "staff" },
  { wa_name: "مالك دومه", branch_code: "02", role: "staff" },
  // عمي احمد: إدارة قاعد في الجرابة — ردوده ما تنحسبش للفرع ولا للموظفين.
  { wa_name: "Ahme Unkel", branch_code: "03", role: "staff", mgmt: true },
  { wa_name: "علي عمورة", branch_code: "03", role: "staff" },
  { wa_name: "Emhamed", branch_code: "05", role: "staff" },
];

describe("قروب الواتساب", () => {
  const msgs = parseChat(ios);
  it("يقرا آيفون: الوقت، الاسم بلا ~، النوع، والسطور الزايدة", () => {
    expect(msgs).toHaveLength(12);
    expect(msgs[0]).toMatchObject({ at: "2026-11-01T14:00:00", sender: "Uncle Mohamed", kind: "img" });
    expect(msgs[3].sender).toBe("مالك دومه");
    expect(msgs[11].body).toContain("سطر ثاني");
  });

  it("يقرا أندرويد بـ 24 ساعة", () => {
    const a = parseChat("01/11/2026, 14:05 - مهيمن: حي الاندلس لا\n13/11/2026, 09:00 - بوي: وين؟");
    expect(a.map((m) => m.at)).toEqual(["2026-11-01T14:05:00", "2026-11-13T09:00:00"]);
  });

  const r = computeReplies(msgs, people, { day_start: 10, day_end: 22, window_min: 180 }, "2026-11-01", "2026-11-30");
  const b = (c: string) => r.branches.find((x) => x.code === c)!;

  it("الصور ورا بعض طلب واحد، وبرّا الدوام ما ينحسبش", () => {
    expect(r.requests).toHaveLength(3);
    expect(r.outside).toBe(1);
  });

  it("كل فرع: رد ولا لا، وبعد كم دقيقة من آخر صورة", () => {
    expect(r.requests[0].answers["01"]).toMatchObject({ min: 5, by: "مهيمن", verdict: "no" });
    expect(r.requests[0].answers["02"].min).toBe(12);
    // عمي احمد رد للجرابة: رده لوحده (إدارة)، مش رد الفرع.
    expect(r.requests[0].answers["03"]).toBeUndefined();
    expect(r.requests[0].bossAnswers?.["03"]).toMatchObject({ min: 40, by: "Ahme Unkel" });
    // النوفليين ما ردش على الأول، ورد على الثاني (عمي احمد — طلب إدارة برضو).
    expect(b("05").mgmt).toMatchObject({ asked: 2, replied: 1, pct: 50 });
    expect(r.requests[0].answers["05"]).toBeUndefined();
  });

  it("طلب من فرع: فرعه ما يتحاسبش، واللي ما ردش قبل ما يلقوها ما ينحسبش عليه", () => {
    const q = r.requests[1];
    expect(q.mgmt).toBe(true);
    expect(q.expected).toEqual(["01", "02", "05"]);
    expect(q.foundMin).toBe(3);
    // القادسية ما ردتش، لكن النوفليين لقاها قبل → ما تنحسبش عليها.
    expect(b("02").asked).toBe(1);
    expect(b("01")).toMatchObject({ asked: 2, replied: 2 });
  });

  it("اللي سأل قال «تم»: الفروع اللي ما ردتش ما تنحسبش عليها", () => {
    expect(r.requests[2].closedMin).toBe(10);
    // حي الأندلس: الطلب الثالث ما ينحسبش عليه.
    expect(b("01").asked).toBe(2);
  });

  it("عمي احمد من الإدارة: ارقامه ما تأثرش على الجرابة ولا على موظفينها", () => {
    // رد هو بس على الطلبين: الجرابة ما تتحاسبش عليهم لا لها ولا عليها.
    expect(b("03")).toMatchObject({ asked: 0, replied: 0, missed: 0 });
    expect(r.people.map((p) => p.name)).not.toContain("Ahme Unkel");
    expect(r.bosses).toEqual([expect.objectContaining({ name: "Ahme Unkel", code: "03", replies: 2 })]);
    // الموظف لو رد بعده، الرد ينحسبله هو.
    const later = computeReplies([...msgs, { at: "2026-11-01T14:50:00", sender: "علي عمورة", kind: "txt", body: "الجرابة لا" }], people,
      { day_start: 10, day_end: 22, window_min: 180 }, "2026-11-01", "2026-11-30");
    expect(later.requests[0].answers["03"]).toMatchObject({ by: "علي عمورة", min: 50 });
    expect(later.branches.find((x) => x.code === "03")).toMatchObject({ asked: 1, replied: 1 });
  });

  it("نوع الرد، واللي يطلبوا", () => {
    expect(r.requests[1].answers["05"].verdict).toBe("found");
    const um = r.askers.find((a) => a.name === "Uncle Mohamed")!;
    expect(um).toMatchObject({ mgmt: true, requests: 2, closed: 1, firstMedian: 4.5 });
  });

  it("الموظفين: كم رد ومتوسط وقته", () => {
    const m = r.people.find((p) => p.name === "مهيمن")!;
    expect(m.replies).toBe(2);
    expect(m.median).toBe(17.5);
  });
});

describe("نوع الرد", () => {
  it("«لا» جوّا كلمة (الاندلس، الابيض، السلام) مش «مش موجود»", () => {
    expect(verdictOf("حي الاندلس \n89.70 جرام")).toBe("found");
    expect(verdictOf("عندي ع الابيض")).toBe("found");
    expect(verdictOf("السلام عليكم")).toBe("other");
    expect(verdictOf("حي الاندلس")).toBe("other");
  });
  it("مش موجود / انباع", () => {
    for (const t of ["حي الاندلس لا", "قادسيه لايوجد", "نوفليين لا يوجد", "مش في حي الاندلس", "لا", "الجرابة لا."]) expect(verdictOf(t), t).toBe("no");
    for (const t of ["حي الاندلس انباعت", "مبيوع", "القادسية مبيوعه ليها فترة"]) expect(verdictOf(t), t).toBe("sold");
  });
});

describe("كل الوقت: كل واحد مقارنة بعادته", () => {
  // عمي محمد يبعت صورة كل يوم (20 يوم في الشهر). عبدالرحمن (الجرابة) يرد كل يوم في سبتمبر وأكتوبر،
  // وفي نوفمبر ردّين بس — علي جا في نوفمبر وصار هو اللي يرد. النوفليين فيه موظف ما يردش أبداً.
  const ppl: WaPerson[] = [
    { wa_name: "Uncle Mohamed", branch_code: null, role: "asker", mgmt: true },
    { wa_name: "عبدالرحمن", branch_code: "03", role: "staff" },
    { wa_name: "علي", branch_code: "03", role: "staff" },
    { wa_name: "ساكت", branch_code: "05", role: "staff" },
  ];
  const day = (mon: string, d: number) => `2026-${mon}-${String(d).padStart(2, "0")}`;
  const msgs: WaMsg[] = [];
  for (const mon of ["09", "10", "11"]) for (let d = 1; d <= 20; d++) {
    msgs.push({ at: `${day(mon, d)}T14:00:00`, sender: "Uncle Mohamed", kind: "img", body: "image omitted" });
    const by = mon !== "11" || d <= 2 ? "عبدالرحمن" : "علي";
    msgs.push({ at: `${day(mon, d)}T14:05:00`, sender: by, kind: "txt", body: "الجرابة لا" });
  }
  const s = { day_start: 10, day_end: 22, window_min: 180 };
  const months = waMonths(msgs, ppl, s);
  const nov = months.find((m) => m.mon === "2026-11")!;
  const rows = waRows(nov.result, months, ppl, "2026-11", nov.active);
  const row = (n: string) => rows.find((r) => r.name === n)!;

  it("كل شهر لوحده بنفس حسبة الصفحة", () => {
    expect(months.map((m) => [m.mon, m.days])).toEqual([["2026-09", 20], ["2026-10", 20], ["2026-11", 20]]);
    expect(nov.result.branches).toEqual(computeReplies(msgs, ppl, s, "2026-11-01", "2026-11-30").branches);
  });

  it("نوفمبر ناقص لكن عادته يرد: عادته ~20 رد وحصته من فرعه 100%", () => {
    const a = row("عبدالرحمن");
    expect(a.now).toMatchObject({ rep: 2, share: 10 });
    expect(a.here).toBe(true);
    expect(a.usual).toMatchObject({ rep: 20, share: 100, months: 2 });
    expect(vsUsual(a.now.rep, a.usual!.rep)).toBe(-90);
    expect(a.months.map((m) => m.rep)).toEqual([20, 20, 2]);
  });

  it("اللي جا جديد ما عندهش عادة، واللي ما يكتبش في القروب ما يتحاسبش على شهور ما كانش فيها", () => {
    expect(row("علي")).toMatchObject({ usual: null, now: { rep: 18, share: 90 } });
    expect(row("ساكت")).toMatchObject({ here: false, usual: null, now: { rep: 0 } });
  });

  it("اللي يطلبوا في نفس الجدول: طلباته وعادته", () => {
    const u = row("Uncle Mohamed");
    expect(u).toMatchObject({ staff: false, mgmt: true, now: { req: 20, rep: 0 } });
    expect(u.usual!.req).toBe(20);
  });

  it("الشهر الناقص يتقاس على قد أيامه", () => {
    const part = msgs.filter((m) => m.at < "2026-11-06");
    const ms = waMonths(part, ppl, s);
    const n = ms.find((m) => m.mon === "2026-11")!;
    const a = waRows(n.result, ms, ppl, "2026-11").find((r) => r.name === "عبدالرحمن")!;
    expect(n.days).toBe(5);
    expect(a.usual!.rep).toBe(5);
    expect(a.usual!.perMonth).toBe(20);
  });

  it("كل الوقت: الشهور مع بعض", () => {
    const all = waAllTime(months, ppl);
    expect(all.requests).toHaveLength(60);
    expect(all.people.find((p) => p.name === "عبدالرحمن")!.replies).toBe(42);
    expect(all.branches.find((b) => b.code === "03")).toMatchObject({ asked: 60, replied: 60 });
  });
});

describe("waCover — ملف ناقص ما ينحسبش", () => {
  const days = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => `2026-12-${String(a + i).padStart(2, "0")}`);
  it("يومين من ديسمبر = ناقص", () => expect(waCover(days(1, 2), "2026-12-01", "2026-12-31", "2026-12-30")).toEqual({ have: 2, need: 29, complete: false }));
  it("لين أمس = كامل، والشهر المقفول بـ28 من 31 = كامل", () => {
    expect(waCover(days(1, 29), "2026-12-01", "2026-12-31", "2026-12-30").complete).toBe(true);
    expect(waCover(days(1, 28), "2026-12-01", "2026-12-31", "2027-01-03").complete).toBe(true);
    expect(waCover(days(1, 20), "2026-12-01", "2026-12-31", "2027-01-03").complete).toBe(false);
  });
});

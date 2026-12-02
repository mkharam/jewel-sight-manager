// سرعة الرد في قروب الواتساب: قراءة التصدير (آيفون وأندرويد) والحسبة.
import { describe, expect, it } from "vitest";
import { computeReplies, parseChat, type WaPerson } from "@/lib/waReplies";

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
  { wa_name: "Ahme Unkel", branch_code: "03", role: "staff", mgmt: true },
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
    expect(r.requests[0].answers["03"].min).toBe(40);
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
    expect(b("03").replied).toBe(2);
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

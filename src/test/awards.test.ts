// جوايز نوفمبر 2026 بالأرقام الحقيقية — القواعد تطلّع نفس اللي يطلع بالعقل.
import { describe, expect, it } from "vitest";
import { gapClosed, personalOutIds, growthMixed, recPts, recTxt, awardMoney, computeAwards, everyone, extraSellerIds, extrasFor, extrasPay, improvements, jointShares, lentShares, oldIndex, thanksList, type AwardBranch, type AwardExtra, type AwardPerson, type RiseMap } from "@/lib/awards";

const B = (code: string, name: string, grams: number, prevGrams: number, invoices: number, rec: number, onTime: number, waPct: number, team: string[], cards: number,
  customers: number, returners: number, old?: number): AwardBranch => ({ code, name, grams, prevGrams, invoices, rec, onTime, waPct, team, cards, customers, returners, old });
const branches = [
  // بطاقة الولاء: الفاتورة مرة وحدة حتى لو الزبون عنده البطاقتين (احمد 2 مش 4).
  B("01", "حي الأندلس", 2998.5, 2514.2, 57, 37, 88, 62, ["مهيمن", "احمد", "عبدالله"], 3, 37, 3, 43),
  B("02", "القادسية", 644.5, 1379.7, 46, 4, 6, 42, ["مالك", "معاد", "غازي", "سراج"], 0, 3, 0, 19),
  B("03", "الجرابة", 3257.2, 2182, 84, 0, 0, 45, ["امحمد الهمالي", "علي عمورة", "القمودي"], 0, 0, 0, 32),
  B("05", "النوفليين", 2193.3, 1517.4, 59, 32, 14, 41, ["محمد", "امحمد", "اشرف"], 9, 31, 2, 38),
];
const P = (name: string, code: string, manager: boolean, invoices: number, grams: number, rec: number, cards: number, customers: number, returners: number, onTime: number | null, evalFinal: number | null,
  old?: number, joint?: number): AwardPerson =>
  ({ id: `${code}|${name}`, name, code, manager, invoices, grams, rec, cards, customers, returners, onTime, evalFinal, old, joint });
const people = [
  P("مهيمن", "01", false, 27, 921, 15, 1, 15, 1, 92, 4.37, 13), P("احمد", "01", false, 23, 759, 20, 2, 20, 1, 87, 4.36, 16), P("عبدالله", "01", true, 7, 1242, 2, 0, 2, 1, 71, 4.82, 14),
  P("مالك", "02", false, 21, 291, 2, 0, 2, 0, 10, null, 5), P("معاد", "02", false, 17, 122, 1, 0, 1, 0, 6, null, 9), P("غازي", "02", true, 5, 61, 0, 0, 0, 0, 0, null, 3),
  P("سراج", "02", false, 3, 100, 0, 0, 0, 0, 0, null, 2),
  P("امحمد الهمالي", "03", false, 38, 564, 0, 0, 0, 0, 0, 5, 10), P("علي عمورة", "03", true, 32, 2391, 0, 0, 0, 0, 0, null, 18), P("القمودي", "03", false, 14, 275, 0, 0, 0, 0, 0, 5, 4),
  // «اشرف و محمد»: بيعة مشتركة 1,358 جم — 679 لكل واحد، لحالها (مش في الوزن).
  P("محمد", "05", false, 39, 1645, 21, 9, 21, 0, 22, 5, 18, 679), P("امحمد", "05", false, 13, 420, 7, 0, 7, 1, 0, 4.51, 13), P("اشرف", "05", true, 7, 121, 4, 0, 3, 1, 0, 5, 7, 679),
];

// «أحسن مشرف»: فريق كل مشرف في الثلاث شهور اللي قبل (نسب)، ونقاط أضعف موظف عنده الشهر هذا.
const mgrExtra: Record<string, Pick<AwardPerson, "teamBase" | "teamFloor">> = {
  "01|عبدالله": { teamBase: { rec: 50, cards: 2, onTime: 80 }, teamFloor: 52 },
  "05|اشرف": { teamBase: { rec: 45, cards: 10, onTime: 20 }, teamFloor: 24 },
  "02|غازي": { teamBase: { rec: 10, cards: 0, onTime: 10 }, teamFloor: 10 },
  "03|علي عمورة": { teamBase: { rec: 0, cards: 0, onTime: 0 }, teamFloor: 0 },
};
for (const p of people) Object.assign(p, mgrExtra[p.id] ?? {});

// 📈 «أكثر واحد تحسّن»: نقاط «أحسن موظف» الشهر اللي فات والشهر هذا — احمد +15 (لكن ياخذ «أحسن موظف» قبلها)، مهيمن +12، امحمد +4.
const rise: RiseMap = new Map([["01|مهيمن", { before: 40, now: 52 }], ["01|احمد", { before: 50, now: 65 }], ["05|امحمد", { before: 20, now: 24 }]]);

describe("جوايز الشهر", () => {
  const a = Object.fromEntries(computeAwards(branches, people, { rise }).map((x) => [x.key, x]));
  it("الفروع: أحسن فرع حي الأندلس، وأكثر تطوّر النوفليين (الجرابة كبرت أكثر لكن ما تسجّلش الزباين)", () => {
    expect(a.branch.winner).toBe("حي الأندلس");
    expect(a.improved.winner).toBe("النوفليين");
  });
  it("أكثر فرع تطوّر من 100: الفرع قدام نفسه (الوزن والفواتير قدام عادته، والجودة قدام الثلاث شهور اللي قبل) — مش الوزن بس", () => {
    // الجرابة وزنها كبر أكثر، لكن النوفليين فواتيرها كبرت وتحسّنت في التسجيل والولاء و«في وقتها».
    const rt = (rec: number, cards: number, onTime: number) => ({ rec, cards, onTime });
    const bs = branches.map((b) => b.code === "03" ? { ...b, rec: 30, prevInvoices: 84, ratesBase: rt(30, 0, 40), ratesNow: rt(36, 0, 40) }
      : b.code === "05" ? { ...b, prevInvoices: 40, ratesBase: rt(30, 2, 10), ratesNow: rt(60, 15, 60) }
      : { ...b, prevInvoices: b.invoices, ratesBase: rt(50, 3, 50), ratesNow: rt(50, 3, 50) });
    const imp = computeAwards(bs, people, { rise }).find((x) => x.key === "improved")!;
    expect(imp.winner).toBe("النوفليين");
    expect(imp.why).toMatch(/^\d+ نقطة من 100 قدام نفسه: الوزن/);
    expect(imp.why).toContain("تسجيل الزبون 30% ← 60%");
    // الشهر الضعيف ما يظلمش: لو كل الفروع نزلوا على قد بعض، الجودة هي اللي تفرّق.
    const slow = bs.map((b) => ({ ...b, grams: b.prevGrams * 0.5, invoices: Math.round((b.prevInvoices ?? b.invoices) * 0.5), rec: Math.round((b.prevInvoices ?? b.invoices) * 0.5 * 0.4) }));
    expect(computeAwards(slow, people, { rise }).find((x) => x.key === "improved")!.winner).toBe("النوفليين");
  });
  it("أحسن مشرف من 100: 80 لفريقه (بلا فواتيره) — تحسّنه، أضعف موظف، التقييم — و20 لبيعه هو", () => {
    expect(a.manager.winner).toBe("عبدالله");
    expect(a.manager.why).toMatch(/^79 نقطة من 100\./);
    // فريقه = موظفينه بلا فواتيره هو.
    expect(a.manager.why).toContain("تسجيل الزبون 50% ← 70%");
    expect(a.manager.why).toContain("أضعف موظف عنده 52 من 100");
    expect(a.manager.runnerUp).toBe("اشرف (43 نقطة)");
    // فريق عبدالله ما تحسّنش (نفس شهوره اللي فاتت) واشرف طلّع فريقه: اشرف ياخذها حتى لو فرع عبدالله أحسن فرع.
    const flat = people.map((p) => (p.id === "01|عبدالله" ? { ...p, teamBase: { rec: 65, cards: 42.9, onTime: 88 }, teamFloor: 30 } : p));
    const f = computeAwards(branches, flat, { rise });
    expect(f.find((x) => x.key === "branch")!.winner).toBe("حي الأندلس");
    expect(f.find((x) => x.key === "manager")!.winner).toBe("اشرف");
    // المشرف اللي ما باعش (0 فواتير): ياخذ صفر في «بيعه هو» (20 من 100) — 39 بدل 43.
    const idle = people.map((p) => (p.id === "05|اشرف" ? { ...p, invoices: 0, rec: 0, cards: 0, grams: 0 } : p));
    const ev = everyone(branches, idle, computeAwards(branches, idle, { rise }));
    expect(ev.find((x) => x.name === "اشرف")!.score).toBe("39 نقطة من 100");
    // بيعه هو (مع نصيبه من البيعة المشتركة) مكتوب، وتحسّن موظفينه داخل (متوسط الزيادة).
    const w = computeAwards(branches, flat, { rise }).find((x) => x.key === "manager")!.why;
    expect(w).toMatch(/باع هو \d+ فواتير و[\d,]+ جم\./);
    expect(w).toMatch(/موظفينه (زادوا|ما فيش مقارنة)/);
    // ما فيش نص نقطة في أي مكان.
    for (const x of computeAwards(branches, people, { rise })) expect(`${x.why} ${x.runnerUp ?? ""} ${x.close.map((c) => c.note).join(" ")}`).not.toMatch(/\d\.\d+ نقط/);
  });
  it("الوزن وعدد الفواتير داخلين في «أحسن فرع» بنقاط كاملة: الجرابة (الأكثر وزن وفواتير) تطلع، لكن الجودة تقعد الأساس", () => {
    const ev = Object.fromEntries(everyone(branches, people, computeAwards(branches, people, { rise })).filter((x) => x.kind === "branch").map((x) => [x.name, x.score]));
    // الجرابة: 10 (الأكثر وزن) + 10 (الأكثر فواتير) + 10 (أكبر تطوّر) — تطلع لكن ما تفوتش حي الأندلس اللي يسجّل الزبون وفواتيره في وقتها.
    expect(ev["الجرابة"]).toBe("48 نقطة من 100");
    expect(ev["حي الأندلس"]).toBe("86 نقطة من 100");
    // ما تتعاودش في الميداليات («أكثر وزن» و«أكثر فواتير» موجودين من قبل).
    const medals = everyone(branches, people, computeAwards(branches, people, { rise })).find((x) => x.name === "الجرابة")!.medals.join(" ");
    expect(medals.match(/وزن/g)?.length ?? 0).toBeLessThanOrEqual(1);
  });
  it("بطاقة الولاء في كل الجوايز، والزباين اللي رجعوا والجدد بنسبة صغيرة", () => {
    // كل بند الأحسن 10 والباقي على قد رقمه منه (الزباين والقديم 5) — 72 من 85.
    expect(a.branch.why).toMatch(/^86 نقطة من 100: باع 2,999 جم في 57 فاتورة/);
    expect(a.branch.why).toContain("وباع 43 قطعة من البضاعة القديمة");
    expect(a.branch.why).toContain("بطاقة الولاء في 3 من 57");
    expect(a.branch.why).toContain("زباين رجعوله 3 وجدد 34");
    expect(a.employee.why).toContain("زباين رجعوله 1 وجدد 19");
    expect(a.sales.why).toContain("55% عدد الفواتير و20% الوزن و5% بطاقة الولاء و10% تسجيل الزبون و5% الزباين اللي رجعوا و5% الجدد — الفواتير أول، بعدها الوزن");
    expect(a.sales.why).toContain("9 منها ببطاقة الولاء، وزباين رجعوله 0 وجدد 21.");
  });
  it("الموظفين: من الأكبر للأصغر — أحسن موظف احمد (أعلى نتيجة)، المبيعات محمد، أكثر واحد تحسّن مهيمن (احمد خذا قبلها)", () => {
    expect(a.employee.winner).toBe("احمد");
    // 60% الجودة (بلا «نسبة الراجعين») + 5% التقييم + الباقي: 0.60×0.609 + 0.05×0.872 + … = 65.
    expect(a.employee.why).toMatch(/^75 من 100/);
    expect(a.sales.winner).toBe("محمد");
    expect(a.rising.winner).toBe("مهيمن");
    expect(a.rising.why).toBe("+12 نقطة في «أحسن موظف» على الشهر اللي فات (من 40 لـ 52، بلا تقييم المشرف).");
    // بلا نقاط الشهر اللي فات: ما فيش فايز، والنص يقول ليش.
    const noPrev = computeAwards(branches, people).find((x) => x.key === "rising")!;
    expect(noPrev.winner).toBeNull();
  });

  it("الوزن داخل بنسبة صغيرة: يفرّق لما الفواتير قريبة، وما يغطّيش على الباقي", () => {
    // نفس الفواتير تقريباً ووزن أكبر بكثير ← الوزن يرجّح.
    const x = [P("أ", "01", false, 20, 2000, 0, 0, 0, 0, 0, null), P("ب", "01", false, 21, 200, 0, 0, 0, 0, 0, null)];
    expect(Object.fromEntries(computeAwards(branches, x).map((y) => [y.key, y])).employee.winner).toBe("أ");
    // فرق كبير في التسجيل ← الوزن ما يقلبش النتيجة.
    const y = [P("أ", "01", false, 20, 2000, 2, 0, 0, 0, 20, 4), P("ب", "01", false, 20, 200, 18, 2, 0, 0, 90, 4.5)];
    expect(Object.fromEntries(computeAwards(branches, y).map((z) => [z.key, z])).employee.winner).toBe("ب");
  });
  const all = computeAwards(branches, people, { rise });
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

  it("يستحقوا الشكر: اللي قربوا وصاحب أكثر وزن، وما خذوش حتى جايزة — واللي خذوا جايزة لحالهم بملاحظاتهم", () => {
    const imp = improvements(branches, people, all, { rise });
    const { thanks, winners } = thanksList(all, { people, branches, imp });
    // امحمد الهمالي ما عادش قريب من المبيعات: ما سجّل حتى زبون (لا رجعوا ولا جدد).
    expect(thanks.map((x) => x.name).sort()).toEqual(["الجرابة", "علي عمورة"].sort());
    expect(thanks.find((x) => x.name === "الجرابة")!.notes[0]).toContain("لو يسجّل");
    // علي عمورة: أكثر وزن (مش قريب من حتى جايزة)، وملاحظاته مكتوبة معاه — منها بطاقة الولاء.
    const ali = thanks.find((x) => x.name === "علي عمورة")!;
    expect(ali.branch).toBe("الجرابة");
    // البيعة المشتركة («اشرف و محمد») مش في وزن محمد.
    expect(ali.notes).toEqual(["🏋️ أكثر وزن الشهر هذا: 2,391 جم في 32 فاتورة (بعده محمد 1,645 جم)"]);
    // فريقه = موظفينه بس (84 فاتورة للفرع، منهم 32 متاعه هو).
    expect(ali.problems.join(" ")).toContain("فريقه ولا فاتورة لزبون عنده بطاقة الولاء (0 من 52)");
    expect(ali.problems.join(" ")).toContain("فواتيره هو (32 فاتورة): سجّل الزبون في 0 منها");
    expect(ali.toWin[0]).toContain("أضعف موظف عنده يوصل");
    // بلا people ما فيش «أكثر وزن».
    expect(thanksList(all).thanks.map((x) => x.name)).not.toContain("علي عمورة");
    const w = Object.fromEntries(winners.map((x) => [x.name, x]));
    // اشرف (53 من 85 في «أحسن مشرف») مش قريب — ما يطلعش في «ملاحظات» الفايزين.
    expect(Object.keys(w).sort()).toEqual(["النوفليين", "مهيمن", "محمد"].sort());
    expect(w["النوفليين"].won).toEqual(["أكثر فرع تطوّر"]);
    expect(w["مهيمن"].won).toEqual(["أحسن فرع", "أكثر واحد تحسّن"]);
  });

  it("شن ناقص اللي ما ربحوش: الضعاف بالأرقام، والهدف اللي كان يخلّيهم يربحوا", () => {
    const im = Object.fromEntries(improvements(branches, people, all, { rise }).map((x) => [x.name, x]));
    // الفايزين بجوايزهم ما يطلعوش (حي الأندلس، عبدالله، احمد، مهيمن، محمد).
    for (const n of ["حي الأندلس", "عبدالله", "احمد", "مهيمن", "محمد"]) expect(im[n]).toBeUndefined();
    expect(im["القادسية"].weak).toBe(true);
    expect(im["القادسية"].problems.join(" ")).toContain("نزل −53%");
    expect(im["الجرابة"].toWin.join(" ")).toContain("يسجّل الزبون في 17 من 84");
    expect(im["علي عمورة"].problems.join(" ")).toContain("ما قيّموهش");
    expect(im["الجرابة"].problems.join(" ")).toContain("ولا فاتورة لزبون عنده بطاقة الولاء (0 من 84)");
    // المبيعات: الوزن ولّى 40% — اللي يبيع خفيف (564 جم قدام 1,645) يحتاج هلبا فواتير، وبطاقة الولاء بس اللي تقرّب الطريق.
    expect(im["امحمد الهمالي"].toWin.join(" ")).toContain("«أحسن موظف مبيعات»: 47 فاتورة زيادة (يوصل 85) — ولا 33 فاتورة بس لو يبيع لزباين عندهم بطاقة الولاء في 17 من 71 (زي الفايز)");
    expect(im["امحمد الهمالي"].toWin.join(" ")).toContain("«أكثر واحد تحسّن»: يدخلها لو عنده 5 فواتير وفوق في الشهرين");
    expect(im["اشرف"].got).toEqual(["أكثر فرع تطوّر"]);
    // الولاء من 17 ديسمبر: اللي يوصل 20% ببطاقة ياخذه كامل — احمد واخذه كامل، فمالك ما يعدّيهوش بالولاء.
    expect(im["مالك"].toWin[0]).toBe("«أحسن موظف»: صعب الشهر هذا — يحتاج يرفع كل حاجة");
    // «أكثر واحد تحسّن»: امحمد زاد +4 على الشهر اللي فات، والفايز (مهيمن) +12.
    expect(im["امحمد"].toWin.join(" ")).toContain("«أكثر واحد تحسّن»: نقاطه تزيد على الشهر اللي فات أكثر من +12 (توا +4)");
  });

  it("البضاعة القديمة داخلة بنسبة صغيرة: ترجّح لما الباقي قريب، وما تقلبش فرق كبير", () => {
    const win = (xs: AwardPerson[]) => computeAwards(branches, xs).find((y) => y.key === "employee")!.winner;
    // نفس كل حاجة، واحد باع قديم أكثر ← هو.
    expect(win([P("أ", "01", false, 20, 500, 10, 2, 10, 1, 50, 4, 2), P("ب", "01", false, 20, 500, 10, 2, 10, 1, 50, 4, 15)])).toBe("ب");
    // فرق كبير في التسجيل ← القديم ما يقلبش النتيجة.
    expect(win([P("أ", "01", false, 20, 500, 4, 2, 10, 1, 50, 4, 15), P("ب", "01", false, 20, 500, 16, 2, 10, 1, 50, 4, 0)])).toBe("ب");
  });

  it("البيعة المشتركة: وزنها يتقسم على الأسماء اللي فيها بالضبط (محمد مش امحمد)، و«بيعة مشتركة» بلا أسماء تبقى للفرع", () => {
    const ps = [{ id: "05|01", code: "05", name: "محمد" }, { id: "05|02", code: "05", name: "امحمد" }, { id: "05|03", code: "05", name: "اشرف" }, { id: "01|01", code: "01", name: "احمد" }];
    const j = jointShares([{ code: "05", name: "اشرف و محمد", grams: 1358 }, { code: "01", name: "بيعة مشتركة", grams: 500 }], ps);
    expect(Object.fromEntries([...j].map(([id, x]) => [id, x.grams]))).toEqual({ "05|01": 679, "05|03": 679 });
    // اسم مش موجود: نصيبه ما يمشيش لحد.
    expect(jointShares([{ code: "05", name: "اشرف و خالد", grams: 1000 }], ps).get("05|03")!.grams).toBe(500);
  });

  it("كل واحد وشن دار: الكل بترتيبه (حتى اللي ما ربحوش ولا فواتيرهم قليلة)، وميدالياته بالأرقام", () => {
    const ev = everyone(branches, people, all);
    const by = Object.fromEntries(ev.map((x) => [x.name, x]));
    // ما فيش حد ناقص: 4 فروع + كل الناس.
    expect(ev.length).toBe(branches.length + people.length);
    // الفروع والمشرفين بنفس ترتيب الجوايز.
    expect(ev.filter((x) => x.kind === "branch").map((x) => x.name)).toEqual(["حي الأندلس", "النوفليين", "الجرابة", "القادسية"]);
    expect(ev.filter((x) => x.kind === "manager").map((x) => x.name)).toEqual(["عبدالله", "اشرف", "علي عمورة", "غازي"]);
    // الموظفين: متوسط «أحسن موظف» و«أحسن موظف مبيعات» — الجودة والكمية مع بعض (محمد الأول في المبيعات و84% من احمد في الموظف).
    expect(ev.filter((x) => x.kind === "employee").map((x) => x.name)).toEqual(["محمد", "احمد", "مهيمن", "امحمد الهمالي", "امحمد", "مالك", "معاد", "القمودي", "سراج"]);
    expect(by["احمد"].score).toBe("85 من 100 (موظف 100 · مبيعات 70)");
    expect(by["محمد"].score).toBe("95 من 100 (موظف 90 · مبيعات 100)");
    // سراج (3 فواتير): ما دخلش الترتيب، لكن موجود بأرقامه.
    expect(by["سراج"].rank).toBeNull();
    expect(by["سراج"].note).toContain("فواتيره قليلة (3 فواتير)");
    // اللي ما ربحوش ينشكروا على اللي داروه: الجرابة (أكثر وزن وفواتير وتطوّر)، علي (فواتير ووزن وقطع قديمة)، الهمالي (ثاني أكثر فواتير).
    expect(by["الجرابة"].won).toEqual([]);
    expect(by["الجرابة"].medals).toEqual(["🥇 أكثر وزن: 3,257 جم", "🥇 أكثر فواتير: 84 فاتورة", "🥇 التطوّر: +49%"]);
    expect(by["علي عمورة"].medals).toContain("🥇 باع من البضاعة القديمة: 18 قطعة");
    expect(by["امحمد الهمالي"].medals).toContain("🥈 عدد الفواتير: 38 فاتورة");
    // البيعة المشتركة لحالها: مش في وزن محمد ولا ميدالياته، ومكتوبة معاه ومع اشرف.
    expect(by["محمد"].medals).toContain("🥇 الوزن: 1,645 جم");
    expect(by["محمد"].line).toContain("🤝 نصيبه من بيعة مشتركة 679 جم (لحالها — مش في الجوايز)");
    expect(by["اشرف"].line).toContain("🤝 نصيبه من بيعة مشتركة 679 جم");
    expect(by["محمد"].won).toEqual(["أكثر فرع تطوّر (فرعه)", "أحسن موظف مبيعات"]);
    // زبون واحد رجع مش إنجاز (ما ياخذش ميدالية)، والمتعادلين في القطع القديمة نفس الميدالية.
    expect(ev.flatMap((x) => x.medals).some((m) => m.includes("زباين رجعوله"))).toBe(false);
    expect(by["مهيمن"].medals).toContain("🥉 باع من البضاعة القديمة: 13 قطعة");
    expect(by["امحمد"].medals).toContain("🥉 باع من البضاعة القديمة: 13 قطعة");
  });
});

describe("برا الجوايز (المحاسب والعمال)", () => {
  const money = awardMoney(computeAwards(branches, people, { rise }), 10000);
  const X = (name: string, code: string, mode: AwardExtra["mode"], amount: number | null): AwardExtra => ({ id: name, name, code, mode, amount });
  const extras = extrasPay([
    X("عبدو", "01", "branch_win", null), X("عامل 1", "01", "fixed", 250), X("محاسب النوفليين", "05", "branch_win", 500), X("محاسب الجرابة", "03", "branch_win", null),
  ], money);
  const by = Object.fromEntries(extras.map((x) => [x.name, x]));
  it("مشرف مريض بحساب بيع (غازي، ديسمبر 2026): يطلع من الفريق والجوايز الشخصية، وياخذ نصيب بياع لو فرعه ربح", () => {
    const ids = extraSellerIds([{ ...X("غازي", "02", "branch_win", null), sman: "01" }, X("عبدو", "01", "branch_win", null)]);
    expect([...ids]).toEqual(["02|01"]);
    expect(extraSellerIds(undefined).size).toBe(0);
  });
  it("المشرف المريض (manager) ياخذ نفس مبلغ «أحسن مشرف» لو اللي مكانه في فرعه ربحها — واللي مش مشرف لا", () => {
    const mg = money.find((a) => a.key === "manager")!;
    expect(mg.code).toBeTruthy();
    const [sick, acc] = extrasPay([{ ...X("مشرف مريض", mg.code!, "branch_win", 500), manager: true }, X("محاسب", mg.code!, "branch_win", 500)], money);
    expect(sick.from.find((f) => f.key === "manager")?.amount).toBe(mg.each);
    expect(acc.from.some((f) => f.key === "manager")).toBe(false);
    const other = extrasPay([{ ...X("مشرف فرع ثاني", mg.code === "01" ? "02" : "01", "branch_win", null), manager: true }], money)[0];
    expect(other.from.some((f) => f.key === "manager")).toBe(false);
  });
  it("ما يدخلوش في تقسيم الفرع: بياعين الحي 3 والنصيب 1,000 كما هو", () => {
    const br = money.find((a) => a.key === "branch")!;
    expect(br.code).toBe("01");
    expect(br.pay.map((p) => p.name)).toEqual(["مهيمن", "احمد", "عبدالله"]);
    expect(br.each).toBe(1000);
  });
  it("لما فرعه يربح: نصيب بياع من فرعه (ولا المبلغ المكتوب)، والثابت كل شهر", () => {
    expect(by["عبدو"].from).toEqual([{ key: "branch", title: "أحسن فرع", amount: 1000 }]);
    expect(by["عبدو"].total).toBe(1000);
    expect(by["عامل 1"].total).toBe(250);
    expect(by["محاسب النوفليين"].from).toEqual([{ key: "improved", title: "أكثر فرع تطوّر", amount: 500 }]);
    // الجرابة ما ربحتش جايزة فرع.
    expect(by["محاسب الجرابة"].total).toBe(0);
  });
  it("ما ينقصوش من الميزانية", () => {
    expect(money.reduce((a, x) => a + x.amount, 0)).toBe(10000);
  });
});

describe("قطعة فرع ثاني (جت للبيعة)", () => {
  // نوفمبر: قطعة الجرابة 03003147 (6.69 جم) وصلت حي الأندلس يوم 18 وانباعت نفس اليوم، فاتورة مهيمن.
  const team = [
    { id: "01|03", code: "01" }, { id: "01|01", code: "01" }, { id: "03|01", code: "03" }, { id: "03|02", code: "03" }, { id: "03|03", code: "03" },
  ];
  const m = lentShares([{ branch_code: "01", sman: "03", grams: 6.69, lender: "03" }], team);
  it("الوزن يطلع من البياع ويتقسم بالتساوي على موظفين الفرع اللي كانت عنده", () => {
    expect(m.get("01|03")!.lentOut).toBeCloseTo(6.69);
    expect(m.get("01|03")!.lentIn).toBe(0);
    for (const id of ["03|01", "03|02", "03|03"]) expect(m.get(id)!.lentIn).toBeCloseTo(2.23);
    expect(m.get("01|01")).toBeUndefined();
  });
  it("يبان في «كل واحد وشن دار»", () => {
    const P2 = (id: string, code: string, extra: Partial<AwardPerson>): AwardPerson => ({ id, name: id, code, manager: false, invoices: 10, grams: 100, rec: 5, cards: 1, customers: 5, returners: 1, onTime: 50, evalFinal: 4, ...extra });
    const ps = [P2("01|03", "01", { lentOut: 6.69 }), P2("03|01", "03", { lentIn: 2.23 })];
    const ev = everyone(branches, ps, computeAwards(branches, ps));
    expect(ev.find((x) => x.name === "01|03")!.line).toContain("🔁 باع قطع فرع ثاني 6.7 جم (وزنها لفرعها)");
    expect(ev.find((x) => x.name === "03|01")!.line).toContain("🔁 نصيبه من قطع فرعه انباعت في فرع ثاني +2.2 جم");
  });
  it("فرع بلا موظفين الشهر هذا: الوزن ما يمشيش لحد (يقعد للفرع في التطوّر)", () => {
    const x = lentShares([{ branch_code: "01", sman: "03", grams: 5, lender: "05" }], team);
    expect(x.get("01|03")!.lentOut).toBe(5);
    expect([...x.values()].reduce((a, v) => a + v.lentIn, 0)).toBe(0);
  });
});

describe("القديم «على قد مخزون الفرع» في الفروع والمشرفين", () => {
  it("oldIndex: نسبة القديم في البيع ÷ نسبته في المخزون", () => {
    expect(oldIndex(41, 100, 0.59)).toBeCloseTo(0.695, 3);
    expect(oldIndex(5, 0, 0.8)).toBeNull();
    expect(oldIndex(5, 10, null)).toBeNull();
  });
  it("أحسن فرع: القديم يتقاس بمخزون كل فرع — الفرع اللي باع قديم أقل عدد لكن على قد مخزونه أكثر ياخذ نقاط القديم", () => {
    const B2 = (code: string, old: number, pieces: number, oldShare: number): AwardBranch => ({
      code, name: code, grams: 1000, prevGrams: 1000, invoices: 50, rec: 25, onTime: 50, waPct: null, team: [], cards: 5, customers: 20, returners: 2, old, pieces, oldShare });
    // الأول باع 40 قديمة من 100 (القديم 90% من مخزونه)، الثاني 30 من 100 (القديم 40% من مخزونه).
    const ev = everyone([B2("أ", 40, 100, 0.9), B2("ب", 30, 100, 0.4)], [], computeAwards([B2("أ", 40, 100, 0.9), B2("ب", 30, 100, 0.4)], []));
    const by = Object.fromEntries(ev.map((x) => [x.name, x]));
    expect(by["ب"].medals.join(" ")).toContain("القديم على قد المخزون");
    expect(by["أ"].medals.join(" ")).not.toContain("القديم على قد المخزون");
  });
  it("تسجيل الزبون بنسبة: اسم ورقم كاملة، اسم بس نص، رقم بس ربع — ويبان كم فاتورة فيها الاسم بس", () => {
    expect(recPts({ rec: 10, recName: 4, recPhone: 2 })).toBe(10 + 2 + 0.5);
    expect(recTxt({ rec: 10, invoices: 20, recName: 4 })).toBe("10 من 20 (و4 اسم بس)");
    // نفس الموظف: الاسم بس يرفعه شوية، لكن أقل من اللي جاب الرقم.
    const base = people.find((p) => !p.manager && p.invoices >= 10)!;
    const none = { ...base, id: "x|none", rec: 0, recName: 0 };
    const name = { ...base, id: "x|name", rec: 0, recName: base.invoices };
    const full = { ...base, id: "x|full", rec: base.invoices, recName: 0 };
    const ev = (p: AwardPerson) => everyone(branches, [...people, p], computeAwards(branches, [...people, p])).find((x) => x.name === p.name && x.score)!;
    const sc = (p: AwardPerson) => Number(ev({ ...p, name: p.id }).score.split(" ")[0]);
    expect(sc(name)).toBeGreaterThan(sc(none));
    expect(sc(full)).toBeGreaterThan(sc(name));
  });
});

describe("gapClosed — اللي واصل الحد", () => {
  it("كان كامل وقعد كامل = البند كامل، مش صفر", () => {
    expect(gapClosed(100, 100)).toBe(1);
    expect(gapClosed(100, 28)).toBe(1);
  });
  it("الباقي زي ما هو: سكّر النص، ونزل من الكامل = بالسالب", () => {
    expect(gapClosed(70, 40)).toBe(0.5);
    expect(gapClosed(80, 100)).toBeLessThan(0);
    expect(gapClosed(null, 100)).toBeNull();
  });
});

describe("growthMixed — التطوّر في «أحسن فرع» نصه وزن ونصه فواتير", () => {
  const b = { ...branches[0], grams: 1500, prevGrams: 1000, invoices: 90, prevInvoices: 100 };
  it("من ديسمبر: متوسط الزوز (+50% و−10% = +20%)", () => expect(growthMixed({ ...b, growthMix: true })).toBeCloseTo(1.2));
  it("نوفمبر وقبل: بالوزن بس", () => expect(growthMixed(b)).toBeCloseTo(1.5));
  it("بلا عادة للفواتير: الوزن بس", () => expect(growthMixed({ ...b, growthMix: true, prevInvoices: 0 })).toBeCloseTo(1.5));
});

describe("غازي: مشرف عادي، ونصيبه من جايزة الفرع برا الميزانية", () => {
  const x = (o: object) => ({ id: "g", name: "غازي", code: "02", mode: "branch_win", amount: null, sman: "01", manager: false, active: true, ...o }) as unknown as AwardExtra;
  const mgr = new Set(["02|01"]);
  it("ينافس على الجوايز الشخصية، والمريض والبياع لا", () => {
    expect(extraSellerIds([x({})]).has("02|01")).toBe(true);
    expect(personalOutIds([x({})], mgr).size).toBe(0);
    expect(personalOutIds([x({ manager: true })], mgr).has("02|01")).toBe(true);
    expect(personalOutIds([x({})], new Set()).has("02|01")).toBe(true);
  });
  it("الجايزة على 3، وهو نصيب بياع من برا، و«أحسن مشرف» ما تتحسبلهش مرتين", () => {
    const pay = extrasPay([x({})], [{ key: "branch", title: "أحسن فرع", code: "02", amount: 3000, each: 1000 }, { key: "manager", title: "أحسن مشرف", code: "02", amount: 1500, each: 1500 }]);
    expect(pay[0].total).toBe(1000);
  });
});

describe("مكافأة شهر واحد", () => {
  it("تبان في شهرها بس، والدايم يقعد كل شهر", () => {
    const xs: AwardExtra[] = [
      { id: "1", name: "أ", code: "01", mode: "fixed", amount: 500, period: "2026-12", reason: "سبب" },
      { id: "2", name: "ب", code: "01", mode: "fixed", amount: 250 },
    ];
    expect(extrasPay(extrasFor(xs, "2026-12"), []).map((x) => x.total)).toEqual([500, 250]);
    expect(extrasFor(xs, "2027-01").map((x) => x.id)).toEqual(["2"]);
    expect(extrasFor(xs, null).map((x) => x.id)).toEqual(["2"]);
  });
});

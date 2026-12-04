// جوايز الشهر — قواعد عادلة، تتحسب وحدها من الأرقام (بلا واجهة، تنجرّب لوحدها):
//  * الفرع ينقارن بنفسه (الشهر قدام متوسط الثلاث شهور اللي قبله)، وبيعات الجملة على الحساب المشترك ما تنحسبش.
//  * أحسن فرع: نقاط على 4 حاجات (الأول 4 نقاط … الرابع 1): التطوّر، تسجيل الزبون، الفواتير في وقتها، الرد في الواتساب.
//  * أكثر فرع تطوّر: أكبر زيادة على متوسطه (غير اللي خذا أحسن فرع) — بشرط يسجّل الزبون في 20% من فواتيره على الأقل
//    (البيع بلا تسجيل الزباين ما يتكافأش).
//  * أحسن مشرف: نقاط على فريقه (التسجيل، الفواتير في وقتها)، تقييم موظفينه ليه، وتطوّر فرعه.
//  * الموظفين (بلا المشرفين، 5 فواتير على الأقل)، وكل واحد جايزة وحدة بس:
//    أحسن موظف مبيعات = أكثر فواتير (عدد الزباين، مش الوزن — البيعات الكبيرة ياخذها المشرف)، والتعادل بالوزن.
//    أحسن فواتير = متوسط: سجّل الزبون، سجّلها في وقتها، بطاقة (المستويات ولا الخمس شريات).
//    أحسن موظف = متوسط: نقاط الاجتماع (التسجيل، البطاقة، الزباين الراجعين، في وقتها) وتقييم مشرفه.
//  * جايزة الجمعة (استثنائية — فتحوا يوم الجمعة مرة وحدة، 27 نوفمبر 2026): لكل اللي خدموا فيها بالتساوي (بعدد الجمعات لو
//    تكررت). الصفحة تطلّعها وحدها في نوفمبر 2026 بس، وفي غيره بالزر — وفروع ما ربحتش حاجة تاخذ منها ما تحسّش روحها انحرمت.
//  * «يستحقوا الشكر»: اللي قربوا من الجايزة (70% من رقم الفايز على الأقل) — باش يتحفّزوا الشهر الجاي.
//  * الفلوس: ميزانية وحدة تتقسم على الجوايز بنسب (تتبدّل)؛ جايزة الفرع تتقسم بالتساوي على فريقه.

export type AwardBranch = {
  code: string; name: string; grams: number; prevGrams: number; invoices: number;
  rec: number; onTime: number | null; waPct: number | null; team: string[];
};
export type AwardPerson = {
  id: string; name: string; code: string; manager: boolean; invoices: number; grams: number;
  rec: number; cards: number; customers: number; returners: number; onTime: number | null; evalFinal: number | null;
};
export type AwardKey = "branch" | "improved" | "manager" | "sales" | "invoices" | "employee" | "friday";
/** قريب من الجايزة: مين، وفرعه، وقداش قرب. */
export type Close = { name: string; branch: string | null; award: string; note: string };
export type Award = {
  key: AwardKey; title: string; icon: string; winner: string | null; branch: string | null; why: string; runnerUp: string | null;
  /** اللي ياخذوا الفلوس (للفرع: كل فريقه؛ للجمعة: كل اللي خدموا). */
  members: string[];
  /** وزن كل واحد في القسمة (الجمعة: عدد الجمعات) — بلاه بالتساوي. */
  weights?: number[];
  close: Close[];
};
/** يوم جمعة خدمه موظف: كم جمعة في الشهر. */
export type FridayShift = { name: string; branch: string; days: number };

/** النسب الافتراضية (من 100) — تتبدّل من الصفحة. */
export const AWARD_SHARES: Record<AwardKey, number> = { branch: 25, improved: 12.5, manager: 12.5, employee: 12.5, invoices: 12.5, sales: 10, friday: 15 };
export const AWARD_KEYS: AwardKey[] = ["branch", "improved", "manager", "employee", "invoices", "sales", "friday"];
/** «قريب من الجايزة»: رقمه 70% من رقم الفايز على الأقل. */
export const CLOSE_RATIO = 0.7;
export const MIN_INV = 5;
/** أقل نسبة تسجيل للزبون باش الفرع يدخل «أكثر فرع تطوّر». */
export const MIN_REC = 0.2;

const growthOf = (b: AwardBranch) => (b.prevGrams > 0 ? (b.grams / b.prevGrams - 1) * 100 : null);
const rate = (a: number, b: number) => (b > 0 ? a / b : null);
const avg = (xs: (number | null)[]) => { const v = xs.filter((x): x is number => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
const r0 = (v: number | null) => (v == null ? "—" : Math.round(v));
/** «فاتورة وحدة» / «فاتورتين» / «5 فواتير» / «38 فاتورة». */
export const invTxt = (n: number) => (n === 1 ? "فاتورة وحدة" : n === 2 ? "فاتورتين" : n >= 3 && n <= 10 ? `${n} فواتير` : `${n} فاتورة`);
/** «45%» ولا «—» لو الرقم مش موجود. */
const pc = (v: number | null) => (v == null ? "—" : `${Math.round(v)}%`);

/** نقاط بالترتيب: الأول ياخذ n، الثاني n−1 … — اللي ما عندهش رقم صفر. */
function rankPoints<T>(xs: T[], val: (x: T) => number | null): Map<T, number> {
  const withV = xs.filter((x) => val(x) != null).sort((a, b) => val(b)! - val(a)!);
  const m = new Map<T, number>(xs.map((x) => [x, 0]));
  withV.forEach((x, i) => m.set(x, xs.length - i));
  return m;
}
function ranked<T>(xs: T[], score: (x: T) => number | null, tie?: (x: T) => number): T[] {
  return xs.filter((x) => score(x) != null).sort((a, b) => score(b)! - score(a)! || (tie ? tie(b) - tie(a) : 0));
}
function best<T>(xs: T[], score: (x: T) => number | null, tie?: (x: T) => number): [T | null, T | null] {
  const s = ranked(xs, score, tie);
  return [s[0] ?? null, s[1] ?? null];
}
/** اللي بعد الفايز ورقمهم قريب منه (CLOSE_RATIO) — أقصى 2. */
function nearOf<T>(xs: T[], score: (x: T) => number | null, winner: T | null, tie?: (x: T) => number): T[] {
  if (!winner) return [];
  const w = score(winner) ?? 0;
  return ranked(xs, score, tie).filter((x) => x !== winner && w > 0 && (score(x) ?? 0) >= w * CLOSE_RATIO).slice(0, 2);
}

export function computeAwards(branches: AwardBranch[], people: AwardPerson[], fridays: FridayShift[] = []): Award[] {
  const out: Award[] = [];
  const bName = (code: string) => branches.find((b) => b.code === code)?.name ?? code;

  // أحسن فرع
  const pts = [
    rankPoints(branches, growthOf), rankPoints(branches, (b) => rate(b.rec, b.invoices)),
    rankPoints(branches, (b) => b.onTime), rankPoints(branches, (b) => b.waPct),
  ];
  const total = (b: AwardBranch) => pts.reduce((a, m) => a + (m.get(b) ?? 0), 0);
  const [bb, b2] = best(branches, total, (b) => rate(b.rec, b.invoices) ?? 0);
  out.push({
    key: "branch", title: "أحسن فرع", icon: "🏆", winner: bb?.name ?? null, branch: bb?.name ?? null, members: bb?.team ?? [],
    runnerUp: b2 ? `${b2.name} (${total(b2)} نقطة)` : null,
    close: nearOf(branches, total, bb).map((b) => ({ name: b.name, branch: b.name, award: "أحسن فرع", note: `${total(b)} نقطة والفايز ${bb ? total(bb) : 0}` })),
    why: bb ? `${total(bb)} نقطة من ${branches.length * 4}: تطوّر ${pc(growthOf(bb))} على متوسطه، الزبون مسجّل في ${bb.rec} من ${bb.invoices} فاتورة، `
      + `الفواتير في وقتها ${pc(bb.onTime)}، الرد في الواتساب ${bb.waPct == null ? "— (ارفع ملف الواتساب)" : pc(bb.waPct)}.` : "ما فيش أرقام كافية.",
  });

  // أكثر فرع تطوّر
  const [bi, bi2] = best(branches.filter((b) => b !== bb && (rate(b.rec, b.invoices) ?? 0) >= MIN_REC), growthOf);
  out.push({
    key: "improved", title: "أكثر فرع تطوّر", icon: "📈", winner: bi?.name ?? null, branch: bi?.name ?? null, members: bi?.team ?? [],
    runnerUp: bi2 ? `${bi2.name} (${pc(growthOf(bi2))})` : null,
    close: [
      ...nearOf(branches.filter((b) => b !== bb && (rate(b.rec, b.invoices) ?? 0) >= MIN_REC), growthOf, bi)
        .map((b) => ({ name: b.name, branch: b.name, award: "أكثر فرع تطوّر", note: `كبر ${pc(growthOf(b))} والفايز ${pc(bi ? growthOf(bi) : null)}` })),
      // كبر أكثر من الفايز لكن ما يسجّلش الزباين: لو يسجّل الشهر الجاي ياخذها.
      ...branches.filter((b) => b !== bb && b !== bi && (rate(b.rec, b.invoices) ?? 0) < MIN_REC && (growthOf(b) ?? -1e9) > (bi ? growthOf(bi) ?? 0 : 0))
        .map((b) => ({ name: b.name, branch: b.name, award: "أكثر فرع تطوّر",
          note: `كبر ${pc(growthOf(b))} (أكثر من الفايز) لكن سجّل الزبون في ${b.rec} من ${b.invoices} فاتورة بس — لو يسجّل ${Math.round(MIN_REC * 100)}% ياخذها` })),
    ],
    why: bi ? `باع ${Math.round(bi.grams).toLocaleString("en-US")} جم قدام متوسط ${Math.round(bi.prevGrams).toLocaleString("en-US")} جم في الثلاث شهور اللي قبل — زيادة ${pc(growthOf(bi))} (بلا بيعات الجملة).` : "—",
  });

  // أحسن مشرف
  const mgrs = people.filter((p) => p.manager);
  const team = (p: AwardPerson) => people.filter((x) => x.code === p.code);
  const teamRec = (p: AwardPerson) => rate(team(p).reduce((a, x) => a + x.rec, 0), team(p).reduce((a, x) => a + x.invoices, 0));
  const teamOn = (p: AwardPerson) => branches.find((b) => b.code === p.code)?.onTime ?? null;
  const brGrowth = (p: AwardPerson) => { const b = branches.find((x) => x.code === p.code); return b ? growthOf(b) : null; };
  const mp = [rankPoints(mgrs, teamRec), rankPoints(mgrs, teamOn), rankPoints(mgrs, (p) => p.evalFinal), rankPoints(mgrs, brGrowth)];
  const mtotal = (p: AwardPerson) => mp.reduce((a, m) => a + (m.get(p) ?? 0), 0);
  const [bm, bm2] = best(mgrs, mtotal, (p) => teamRec(p) ?? 0);
  out.push({
    key: "manager", title: "أحسن مشرف", icon: "👔", winner: bm?.name ?? null, branch: bm ? bName(bm.code) : null, members: bm ? [bm.name] : [],
    runnerUp: bm2 ? `${bm2.name} (${mtotal(bm2)} نقطة)` : null,
    close: nearOf(mgrs, mtotal, bm, (p) => teamRec(p) ?? 0).map((p) => ({ name: p.name, branch: bName(p.code), award: "أحسن مشرف",
      note: `${mtotal(p)} نقطة والفايز ${bm ? mtotal(bm) : 0}${bm && mtotal(p) === mtotal(bm) ? " (تعادل — فريق الفايز يسجّل الزباين أكثر)" : ""}` })),
    why: bm ? `فريقه سجّل الزبون في ${r0((teamRec(bm) ?? 0) * 100)}% من الفواتير، والفواتير في وقتها ${pc(teamOn(bm))}، `
      + `موظفينه قيّموه ${bm.evalFinal == null ? "—" : bm.evalFinal.toFixed(1)} من 5، وفرعه ${pc(brGrowth(bm))} على متوسطه.` : "ما فيش مشرفين مربوطين.",
  });

  // الموظفين: جايزة وحدة لكل واحد.
  const used = new Set<string>();
  const emps = () => people.filter((p) => !p.manager && p.invoices >= MIN_INV && !used.has(p.id));

  const [bs, bs2] = best(emps(), (p) => p.invoices, (p) => p.grams);
  if (bs) used.add(bs.id);
  out.push({
    key: "sales", title: "أحسن موظف مبيعات", icon: "💰", winner: bs?.name ?? null, branch: bs ? bName(bs.code) : null, members: bs ? [bs.name] : [],
    runnerUp: bs2 ? `${bs2.name} (${bs2.invoices} فاتورة)` : null,
    close: nearOf(emps(), (p) => p.invoices, bs, (p) => p.grams).map((p) => ({ name: p.name, branch: bName(p.code), award: "أحسن موظف مبيعات",
      note: `${invTxt(p.invoices)} — ${bs && bs.invoices - p.invoices > 0 ? `ناقصه ${invTxt(bs.invoices - p.invoices + 1)} باش يفوز` : "نفس العدد، والفايز باع وزن أكثر"}` })),
    why: bs ? `أكثر فواتير بين الموظفين: ${bs.invoices} فاتورة${bs.grams ? ` (${Math.round(bs.grams).toLocaleString("en-US")} جم)` : ""}. بالفواتير مش بالوزن، لأن البيعات الكبيرة ياخذها المشرف.` : "—",
  });

  const invScore = (p: AwardPerson) => avg([rate(p.rec, p.invoices), p.onTime == null ? null : p.onTime / 100, rate(p.cards, p.invoices)]);
  const [bv, bv2] = best(emps(), invScore, (p) => p.rec);
  if (bv) used.add(bv.id);
  out.push({
    key: "invoices", title: "أحسن فواتير", icon: "🧾", winner: bv?.name ?? null, branch: bv ? bName(bv.code) : null, members: bv ? [bv.name] : [],
    runnerUp: bv2 ? bv2.name : null,
    close: nearOf(emps(), invScore, bv, (p) => p.rec).map((p) => ({ name: p.name, branch: bName(p.code), award: "أحسن فواتير",
      note: `سجّل الزبون في ${p.rec} من ${p.invoices}، في وقتها ${pc(p.onTime)} — ${r0((invScore(p) ?? 0) * 100)} من 100 والفايز ${r0(((bv && invScore(bv)) ?? 0) * 100)}` })),
    why: bv ? `سجّل الزبون (اسمه ورقمه) في ${bv.rec} من ${bv.invoices} فاتورة، وفي وقتها ${pc(bv.onTime)}، و${bv.cards} فاتورة لزباين عندهم بطاقة.` : "—",
  });

  const empScore = (p: AwardPerson) => avg([
    rate(p.rec, p.invoices), rate(p.cards, p.invoices), p.customers >= MIN_INV ? rate(p.returners, p.customers) : null,
    p.onTime == null ? null : p.onTime / 100, p.evalFinal == null ? null : p.evalFinal / 5,
  ]);
  const [be, be2] = best(emps(), empScore, (p) => p.invoices);
  if (be) used.add(be.id);
  out.push({
    key: "employee", title: "أحسن موظف", icon: "⭐", winner: be?.name ?? null, branch: be ? bName(be.code) : null, members: be ? [be.name] : [],
    runnerUp: be2 ? be2.name : null,
    close: nearOf(emps(), empScore, be, (p) => p.invoices).map((p) => ({ name: p.name, branch: bName(p.code), award: "أحسن موظف",
      note: `${r0((empScore(p) ?? 0) * 100)} من 100 والفايز ${r0(((be && empScore(be)) ?? 0) * 100)}` })),
    why: be ? `${r0((empScore(be) ?? 0) * 100)} من 100: سجّل الزبون في ${be.rec} من ${be.invoices}، في وقتها ${pc(be.onTime)}، `
      + `تقييم مشرفه ${be.evalFinal == null ? "—" : be.evalFinal.toFixed(1)} من 5.` : "—",
  });

  // جايزة الجمعة: كل اللي خدموا يوم جمعة، بعدد الجمعات.
  const fr = fridays.filter((f) => f.days > 0);
  const frDays = fr.reduce((a, f) => a + f.days, 0);
  const frBranches = [...new Set(fr.map((f) => f.branch))];
  out.push({
    key: "friday", title: "جايزة فتح يوم الجمعة", icon: "🕌", winner: fr.length ? `${fr.length} موظف` : null, branch: null,
    members: fr.map((f) => f.name), weights: fr.map((f) => f.days), runnerUp: null, close: [],
    why: fr.length ? `شكراً على فتح المحل يوم الجمعة — ${frBranches.join("، ")}. تتقسم على كل اللي خدموا بعدد الجمعات (${frDays} يوم خدمة).` : "ما فيش حد خدم يوم جمعة في الشهر هذا.",
  });

  // «يستحقوا الشكر»: ما يطلعش فيها اللي ربح جايزة فردية.
  const winners = new Set(out.filter((a) => ["manager", "sales", "invoices", "employee"].includes(a.key)).map((a) => a.winner));
  for (const a of out) a.close = a.close.filter((c) => !winners.has(c.name));
  return out;
}

/** «يستحقوا الشكر»: كل اللي قربوا من أي جايزة — الاسم مرة وحدة، ومعاه كل الجوايز اللي قرب منها. */
export function thanksList(awards: Award[]): { name: string; branch: string | null; notes: string[] }[] {
  const m = new Map<string, { name: string; branch: string | null; notes: string[] }>();
  for (const a of awards) for (const c of a.close) {
    const e = m.get(c.name) ?? { name: c.name, branch: c.branch, notes: [] };
    e.notes.push(`${c.award}: ${c.note}`);
    m.set(c.name, e);
  }
  return [...m.values()];
}

/** فلوس كل جايزة من الميزانية (النسب تتجمع وتتقسم على مجموعها)، وكم ياخذ كل واحد. */
export function awardMoney(awards: Award[], budget: number, shares: Record<AwardKey, number> = AWARD_SHARES) {
  const active = awards.filter((a) => a.winner && a.members.length);
  const sum = active.reduce((a, x) => a + (shares[x.key] ?? 0), 0) || 1;
  return awards.map((a) => {
    const on = active.includes(a);
    const amount = on ? Math.round((budget * (shares[a.key] ?? 0)) / sum) : 0;
    const w = a.weights ?? a.members.map(() => 1);
    const tw = w.reduce((x, y) => x + y, 0) || 1;
    const pay = a.members.map((name, i) => ({ name, amount: Math.round((amount * w[i]) / tw) }));
    return { ...a, amount, each: pay[0]?.amount ?? 0, pay };
  });
}

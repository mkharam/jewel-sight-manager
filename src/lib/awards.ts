// جوايز الشهر — قواعد عادلة، تتحسب وحدها من الأرقام (بلا واجهة، تنجرّب لوحدها):
//  * الفرع ينقارن بنفسه (الشهر قدام متوسط الثلاث شهور اللي قبله)، وبيعات الجملة على الحساب المشترك ما تنحسبش.
//  * أحسن فرع: نقاط على 4 حاجات (الأول 4 نقاط … الرابع 1): التطوّر، تسجيل الزبون، الفواتير في وقتها، الرد في الواتساب.
//  * أكثر فرع تطوّر: أكبر زيادة على متوسطه (غير اللي خذا أحسن فرع) — بشرط يسجّل الزبون في 20% من فواتيره على الأقل
//    (البيع بلا تسجيل الزباين ما يتكافأش).
//  * أحسن مشرف: نقاط على فريقه (التسجيل، الفواتير في وقتها)، تقييم موظفينه ليه، وتطوّر فرعه.
//  * الموظفين (بلا المشرفين، 5 فواتير على الأقل)، وكل واحد جايزة وحدة بس — والتوزيع من الجايزة الأكبر للأصغر
//    (أحسن موظف، بعدها الفواتير، بعدها المبيعات)، باش الأعلى نتيجة ياخذ الأكبر:
//    أحسن موظف = 90% متوسط (سجّل الزبون، بطاقة، زباين راجعين، في وقتها، تقييم مشرفه) + 10% الوزن اللي باعه
//      (قدام أكبر وزن بين الموظفين) — جهد البيعات الكبيرة ينحسب، لكن بنسبة صغيرة لأن الكبيرة غالباً ياخذها المشرف.
//    أحسن فواتير = متوسط: سجّل الزبون، سجّلها في وقتها، بطاقة (المستويات ولا الخمس شريات).
//    أحسن موظف مبيعات = 85% عدد الفواتير (عدد الزباين) + 15% الوزن (قدام الأكبر بين الموظفين).
//  * مكافأة الجمعة مش هنا: خاصة وبرّا الميزانية (الصفحة تحسبها لحالها — مبلغ واحد لكل اللي خدموا).
//  * «يستحقوا الشكر»: اللي قربوا من الجايزة (70% من رقم الفايز على الأقل) وما خذوش حتى جايزة — باش يتحفّزوا الشهر الجاي.
//    واللي خذوا جايزة وقربوا من جايزة ثانية يطلعوا لحالهم («ملاحظات») — يعرفوا شن ناقصهم.
//  * الفلوس: ميزانية وحدة تتقسم على الجوايز بنسب (تتبدّل)؛ جايزة الفرع تتقسم بالتساوي على فريقه.

export type AwardBranch = {
  code: string; name: string; grams: number; prevGrams: number; invoices: number;
  rec: number; onTime: number | null; waPct: number | null; team: string[];
};
export type AwardPerson = {
  id: string; name: string; code: string; manager: boolean; invoices: number; grams: number;
  rec: number; cards: number; customers: number; returners: number; onTime: number | null; evalFinal: number | null;
};
export type AwardKey = "branch" | "improved" | "manager" | "sales" | "invoices" | "employee";
/** قريب من الجايزة: مين، وفرعه، وقداش قرب. */
export type Close = { name: string; branch: string | null; award: string; note: string };
export type Award = {
  key: AwardKey; title: string; icon: string; winner: string | null; branch: string | null; why: string; runnerUp: string | null;
  /** اللي ياخذوا الفلوس (للفرع: كل فريقه). */
  members: string[];
  close: Close[];
};
/** النسب الافتراضية (من 100) — تتبدّل من الصفحة. */
export const AWARD_SHARES: Record<AwardKey, number> = { branch: 30, improved: 15, manager: 15, employee: 15, invoices: 12.5, sales: 12.5 };
export const AWARD_KEYS: AwardKey[] = ["branch", "improved", "manager", "employee", "invoices", "sales"];
/** «قريب من الجايزة»: رقمه 70% من رقم الفايز على الأقل. */
export const CLOSE_RATIO = 0.7;
export const MIN_INV = 5;
/** نصيب الوزن في «أحسن موظف» و«أحسن موظف مبيعات» — صغير، باش البيعة الكبيرة تنحسب بلا ما تغطّي على الباقي. */
export const EMP_WEIGHT_SHARE = 0.1;
export const SALES_WEIGHT_SHARE = 0.15;
/** أقل نسبة تسجيل للزبون باش الفرع يدخل «أكثر فرع تطوّر». */
export const MIN_REC = 0.2;

const growthOf = (b: AwardBranch) => (b.prevGrams > 0 ? (b.grams / b.prevGrams - 1) * 100 : null);
const rate = (a: number, b: number) => (b > 0 ? a / b : null);
const avg = (xs: (number | null)[]) => { const v = xs.filter((x): x is number => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
const r0 = (v: number | null) => (v == null ? "—" : Math.round(v));
/** «فاتورة وحدة» / «فاتورتين» / «5 فواتير» / «38 فاتورة». */
export const invTxt = (n: number) => (n === 1 ? "فاتورة وحدة" : n === 2 ? "فاتورتين" : n >= 3 && n <= 10 ? `${n} فواتير` : `${n} فاتورة`);
/** «3 نقاط» / «13 نقطة». */
const ptsTxt = (n: number) => (n >= 3 && n <= 10 ? `${n} نقاط` : n === 2 ? "نقطتين" : n === 1 ? "نقطة وحدة" : `${n} نقطة`);
/** «+19%» / «−53%» للتطوّر. */
const sg = (v: number | null) => (v == null ? "—" : `${v >= 0 ? "+" : "−"}${Math.abs(Math.round(v))}%`);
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

/** معيار بالترتيب (للفروع والمشرفين): القيمة، كيف تنكتب، والهدف «أكثر من الأحسن» بالأرقام. */
type Crit<T> = { label: string; val: (x: T) => number | null; max?: number; fmt: (v: number | null) => string; goal: (x: T, top: number) => string };
const fmtG = (g: number) => Math.round(g).toLocaleString("en-US");
const pctOf = (a: number, b: number) => (b > 0 ? (a / b) * 100 : null);
const totalOf = <T,>(xs: T[], crits: Crit<T>[], val: (x: T, i: number) => number | null = (x, i) => crits[i].val(x)) => {
  const pts = crits.map((_, i) => rankPoints(xs, (x) => val(x, i)));
  return (x: T) => pts.reduce((a, m) => a + (m.get(x) ?? 0), 0);
};

/** كل حسبات النقاط في مكان واحد — الجوايز و«شن ناقصه» يستعملوا نفسها. */
function scoring(branches: AwardBranch[], people: AwardPerson[]) {
  const branchCrits: Crit<AwardBranch>[] = [
    { label: "التطوّر", val: growthOf, fmt: sg, goal: (b, top) => `يبيع أكثر من ${fmtG(b.prevGrams * (1 + top / 100))} جم (متوسطه ${fmtG(b.prevGrams)}، يعني ${sg(top)})` },
    { label: "تسجيل الزبون", val: (b) => pctOf(b.rec, b.invoices), max: 100, fmt: pc,
      goal: (b, top) => `يسجّل الزبون في ${Math.min(b.invoices, Math.floor((top / 100) * b.invoices) + 1)} من ${b.invoices} فاتورة (بدل ${b.rec})` },
    { label: "الفواتير في وقتها", val: (b) => b.onTime, max: 100, fmt: pc, goal: (b, top) => `أكثر من ${Math.round(top)}% من فواتيره تتسجّل وقت البيع (بدل ${pc(b.onTime)})` },
    { label: "الرد في الواتساب", val: (b) => b.waPct, max: 100, fmt: pc, goal: (b, top) => `يرد على أكثر من ${Math.round(top)}% من طلبات القروب (بدل ${pc(b.waPct)})` },
  ];
  const branchTotal = totalOf(branches, branchCrits);

  const mgrs = people.filter((p) => p.manager);
  const team = (p: AwardPerson) => people.filter((x) => x.code === p.code);
  const teamInv = (p: AwardPerson) => team(p).reduce((a, x) => a + x.invoices, 0);
  const teamRecN = (p: AwardPerson) => team(p).reduce((a, x) => a + x.rec, 0);
  const teamRec = (p: AwardPerson) => rate(teamRecN(p), teamInv(p));
  const teamOn = (p: AwardPerson) => branches.find((b) => b.code === p.code)?.onTime ?? null;
  const brOf = (p: AwardPerson) => branches.find((x) => x.code === p.code) ?? null;
  const brGrowth = (p: AwardPerson) => { const b = brOf(p); return b ? growthOf(b) : null; };
  const managerCrits: Crit<AwardPerson>[] = [
    { label: "فريقه يسجّل الزبون", val: (p) => pctOf(teamRecN(p), teamInv(p)), max: 100, fmt: pc,
      goal: (p, top) => `فريقه يسجّل الزبون في ${Math.min(teamInv(p), Math.floor((top / 100) * teamInv(p)) + 1)} من ${teamInv(p)} فاتورة (بدل ${teamRecN(p)})` },
    { label: "فواتير فريقه في وقتها", val: teamOn, max: 100, fmt: pc, goal: (p, top) => `أكثر من ${Math.round(top)}% من فواتير فرعه تتسجّل وقت البيع (بدل ${pc(teamOn(p))})` },
    { label: "تقييم موظفينه ليه", val: (p) => p.evalFinal, max: 5, fmt: (v) => (v == null ? "ما اتقيّمش" : v.toFixed(1)),
      goal: (p, top) => `موظفينه يقيّموه أكثر من ${top.toFixed(1)} من 5 (${p.evalFinal == null ? "ما قيّموهش لين توا" : `بدل ${p.evalFinal.toFixed(1)}`})` },
    { label: "تطوّر فرعه", val: brGrowth, fmt: sg, goal: (p, top) => { const b = brOf(p); return b ? `فرعه يبيع أكثر من ${fmtG(b.prevGrams * (1 + top / 100))} جم (${sg(top)} على متوسطه)` : "—"; } },
  ];
  const managerTotal = totalOf(mgrs, managerCrits);

  const pool = people.filter((p) => !p.manager && p.invoices >= MIN_INV);
  // الأكبر بين كل الموظفين (ثابت في كل الجوايز).
  const maxG = Math.max(0, ...pool.map((p) => p.grams)) || 1;
  const maxI = Math.max(0, ...pool.map((p) => p.invoices)) || 1;
  const empBase = (p: AwardPerson) => avg([
    rate(p.rec, p.invoices), rate(p.cards, p.invoices), p.customers >= MIN_INV ? rate(p.returners, p.customers) : null,
    p.onTime == null ? null : p.onTime / 100, p.evalFinal == null ? null : p.evalFinal / 5,
  ]);
  const empScore = (p: AwardPerson) => { const b = empBase(p); return b == null ? null : (1 - EMP_WEIGHT_SHARE) * b + EMP_WEIGHT_SHARE * (p.grams / maxG); };
  const invScore = (p: AwardPerson) => avg([rate(p.rec, p.invoices), p.onTime == null ? null : p.onTime / 100, rate(p.cards, p.invoices)]);
  const salesScoreWith = (inv: number, grams: number, mi: number) => (1 - SALES_WEIGHT_SHARE) * (inv / mi) + SALES_WEIGHT_SHARE * (grams / maxG);
  const salesScore = (p: AwardPerson) => salesScoreWith(p.invoices, p.grams, maxI);
  /** كم فاتورة زيادة يحتاج باش يعدّي الفايز في المبيعات (بنفس وزنه). */
  const invNeeded = (p: AwardPerson, w: AwardPerson) => {
    for (let n = 1; n <= 300; n++) {
      const mi = Math.max(maxI, p.invoices + n);
      if (salesScoreWith(p.invoices + n, p.grams, mi) > salesScoreWith(w.invoices, w.grams, mi)) return n;
    }
    return null;
  };
  return { branchCrits, branchTotal, mgrs, team, teamRec, teamOn, brGrowth, managerCrits, managerTotal, pool, maxG, maxI,
    empScore, invScore, salesScore, invNeeded };
}

/**
 * أقل تحسينات (معيار بمعيار) تخلّي x يعدّي w في نقاط الترتيب: كل مرة نختار المعيار اللي يزيد الفرق أكثر لو
 * x ولّى الأول فيه. يرجّع الأهداف بالأرقام، ولا null لو حتى لو ولّى الأول في كل حاجة ما يعدّيش.
 */
function pathToWin<T>(xs: T[], crits: Crit<T>[], x: T, w: T, tieIdx: number): string[] | null {
  const ov = new Map<number, number>();
  const val = (t: T, i: number) => (t === x && ov.has(i) ? ov.get(i)! : crits[i].val(t));
  const wins = () => {
    const tot = totalOf(xs, crits, val);
    const a = tot(x), b = tot(w);
    return a > b || (a === b && (val(x, tieIdx) ?? -1) > (val(w, tieIdx) ?? -1));
  };
  const steps: string[] = [];
  while (!wins()) {
    let pick = -1, gain = -Infinity, pickTop = 0;
    for (let i = 0; i < crits.length; i++) {
      if (ov.has(i)) continue;
      const others = xs.filter((t) => t !== x).map((t) => crits[i].val(t)).filter((v): v is number => v != null);
      if (!others.length) continue;
      const top = Math.max(...others);
      const cur = crits[i].val(x);
      if (cur != null && cur > top) continue;
      if (crits[i].max != null && top >= crits[i].max!) continue;
      ov.set(i, top + 1e-6);
      const tot = totalOf(xs, crits, val);
      const g = tot(x) - tot(w);
      ov.delete(i);
      if (g > gain) { gain = g; pick = i; pickTop = top; }
    }
    if (pick < 0) return null;
    ov.set(pick, pickTop + 1e-6);
    steps.push(crits[pick].goal(x, pickTop));
  }
  return steps;
}

export function computeAwards(branches: AwardBranch[], people: AwardPerson[]): Award[] {
  const out: Award[] = [];
  const bName = (code: string) => branches.find((b) => b.code === code)?.name ?? code;
  const S = scoring(branches, people);

  // أحسن فرع
  const total = S.branchTotal;
  const [bb, b2] = best(branches, total, (b) => rate(b.rec, b.invoices) ?? 0);
  out.push({
    key: "branch", title: "أحسن فرع", icon: "🏆", winner: bb?.name ?? null, branch: bb?.name ?? null, members: bb?.team ?? [],
    runnerUp: b2 ? `${b2.name} (${ptsTxt(total(b2))})` : null,
    close: nearOf(branches, total, bb).map((b) => ({ name: b.name, branch: b.name, award: "أحسن فرع", note: `${ptsTxt(total(b))} والفايز ${ptsTxt(bb ? total(bb) : 0)}` })),
    why: bb ? `${ptsTxt(total(bb))} من ${branches.length * 4}: تطوّر ${sg(growthOf(bb))} على متوسطه، الزبون مسجّل في ${bb.rec} من ${bb.invoices} فاتورة، `
      + `الفواتير في وقتها ${pc(bb.onTime)}، الرد في الواتساب ${bb.waPct == null ? "— (ارفع ملف الواتساب)" : pc(bb.waPct)}.` : "ما فيش أرقام كافية.",
  });

  // أكثر فرع تطوّر
  const [bi, bi2] = best(branches.filter((b) => b !== bb && (rate(b.rec, b.invoices) ?? 0) >= MIN_REC), growthOf);
  out.push({
    key: "improved", title: "أكثر فرع تطوّر", icon: "📈", winner: bi?.name ?? null, branch: bi?.name ?? null, members: bi?.team ?? [],
    runnerUp: bi2 ? `${bi2.name} (${sg(growthOf(bi2))})` : null,
    close: [
      ...nearOf(branches.filter((b) => b !== bb && (rate(b.rec, b.invoices) ?? 0) >= MIN_REC), growthOf, bi)
        .map((b) => ({ name: b.name, branch: b.name, award: "أكثر فرع تطوّر", note: `كبر ${sg(growthOf(b))} والفايز ${sg(bi ? growthOf(bi) : null)}` })),
      // كبر أكثر من الفايز لكن ما يسجّلش الزباين: لو يسجّل الشهر الجاي ياخذها.
      ...branches.filter((b) => b !== bb && b !== bi && (rate(b.rec, b.invoices) ?? 0) < MIN_REC && (growthOf(b) ?? -1e9) > (bi ? growthOf(bi) ?? 0 : 0))
        .map((b) => ({ name: b.name, branch: b.name, award: "أكثر فرع تطوّر",
          note: `كبر ${sg(growthOf(b))} (أكثر من الفايز) لكن سجّل الزبون في ${b.rec} من ${b.invoices} فاتورة بس — لو يسجّل ${Math.round(MIN_REC * 100)}% ياخذها` })),
    ],
    why: bi ? `باع ${Math.round(bi.grams).toLocaleString("en-US")} جم قدام متوسط ${Math.round(bi.prevGrams).toLocaleString("en-US")} جم في الثلاث شهور اللي قبل — ${sg(growthOf(bi))} (بلا بيعات الجملة).` : "—",
  });

  // أحسن مشرف
  const { mgrs, teamRec, teamOn, brGrowth } = S;
  const mtotal = S.managerTotal;
  const [bm, bm2] = best(mgrs, mtotal, (p) => teamRec(p) ?? 0);
  out.push({
    key: "manager", title: "أحسن مشرف", icon: "👔", winner: bm?.name ?? null, branch: bm ? bName(bm.code) : null, members: bm ? [bm.name] : [],
    runnerUp: bm2 ? `${bm2.name} (${ptsTxt(mtotal(bm2))})` : null,
    close: nearOf(mgrs, mtotal, bm, (p) => teamRec(p) ?? 0).map((p) => ({ name: p.name, branch: bName(p.code), award: "أحسن مشرف",
      note: `${ptsTxt(mtotal(p))} والفايز ${ptsTxt(bm ? mtotal(bm) : 0)}${bm && mtotal(p) === mtotal(bm) ? " (تعادل — فريق الفايز يسجّل الزباين أكثر)" : ""}` })),
    why: bm ? `فريقه سجّل الزبون في ${r0((teamRec(bm) ?? 0) * 100)}% من الفواتير، والفواتير في وقتها ${pc(teamOn(bm))}، `
      + `موظفينه قيّموه ${bm.evalFinal == null ? "—" : bm.evalFinal.toFixed(1)} من 5، وفرعه ${sg(brGrowth(bm))} على متوسطه.` : "ما فيش مشرفين مربوطين.",
  });

  // الموظفين: جايزة وحدة لكل واحد — من الأكبر (أحسن موظف) للأصغر (المبيعات).
  const used = new Set<string>();
  const emps = () => S.pool.filter((p) => !used.has(p.id));
  const gTxt = (p: AwardPerson) => `${fmtG(p.grams)} جم`;
  const { empScore, invScore, salesScore } = S;
  const [be, be2] = best(emps(), empScore, (p) => p.invoices);
  if (be) used.add(be.id);
  out.push({
    key: "employee", title: "أحسن موظف", icon: "⭐", winner: be?.name ?? null, branch: be ? bName(be.code) : null, members: be ? [be.name] : [],
    runnerUp: be2 ? `${be2.name} (${r0((empScore(be2) ?? 0) * 100)})` : null,
    close: nearOf(emps(), empScore, be, (p) => p.invoices).map((p) => ({ name: p.name, branch: bName(p.code), award: "أحسن موظف",
      note: `${r0((empScore(p) ?? 0) * 100)} من 100 والفايز ${r0(((be && empScore(be)) ?? 0) * 100)}` })),
    why: be ? `${r0((empScore(be) ?? 0) * 100)} من 100: سجّل الزبون في ${be.rec} من ${be.invoices}، ${be.cards ? `${invTxt(be.cards)} لزباين عندهم بطاقة` : "ولا فاتورة لزبون عنده بطاقة"}، في وقتها ${pc(be.onTime)}، `
      + `تقييم مشرفه ${be.evalFinal == null ? "—" : be.evalFinal.toFixed(1)} من 5، وباع ${gTxt(be)}.` : "—",
  });

  const [bv, bv2] = best(emps(), invScore, (p) => p.rec);
  if (bv) used.add(bv.id);
  out.push({
    key: "invoices", title: "أحسن فواتير", icon: "🧾", winner: bv?.name ?? null, branch: bv ? bName(bv.code) : null, members: bv ? [bv.name] : [],
    runnerUp: bv2 ? `${bv2.name} (${r0((invScore(bv2) ?? 0) * 100)})` : null,
    close: nearOf(emps(), invScore, bv, (p) => p.rec).map((p) => ({ name: p.name, branch: bName(p.code), award: "أحسن فواتير",
      note: `سجّل الزبون في ${p.rec} من ${p.invoices}، في وقتها ${pc(p.onTime)} — ${r0((invScore(p) ?? 0) * 100)} من 100 والفايز ${r0(((bv && invScore(bv)) ?? 0) * 100)}` })),
    why: bv ? `${r0((invScore(bv) ?? 0) * 100)} من 100: سجّل الزبون (اسمه ورقمه) في ${bv.rec} من ${bv.invoices} فاتورة، وفي وقتها ${pc(bv.onTime)}، و${bv.cards ? `${invTxt(bv.cards)} لزباين عندهم بطاقة` : "ولا فاتورة لزبون عنده بطاقة"}.` : "—",
  });

  const [bs, bs2] = best(emps(), salesScore, (p) => p.grams);
  if (bs) used.add(bs.id);
  const invNeeded = (p: AwardPerson) => (bs ? S.invNeeded(p, bs) : null);
  out.push({
    key: "sales", title: "أحسن موظف مبيعات", icon: "💰", winner: bs?.name ?? null, branch: bs ? bName(bs.code) : null, members: bs ? [bs.name] : [],
    runnerUp: bs2 ? `${bs2.name} (${invTxt(bs2.invoices)}، ${gTxt(bs2)})` : null,
    close: nearOf(emps(), salesScore, bs, (p) => p.grams).map((p) => {
      const n = invNeeded(p);
      return { name: p.name, branch: bName(p.code), award: "أحسن موظف مبيعات",
        note: `${invTxt(p.invoices)} و${gTxt(p)} — الفايز ${invTxt(bs?.invoices ?? 0)} و${bs ? gTxt(bs) : "—"}${n ? ` — ناقصه ${invTxt(n)} باش يفوز` : ""}` };
    }),
    why: bs ? `${invTxt(bs.invoices)} (أكثر زباين) و${gTxt(bs)}. الحسبة 85% عدد الفواتير و15% الوزن — جهد البيعات الكبيرة ينحسب، لكن ما يغطّيش على عدد الزباين.` : "—",
  });

  return out;
}

export type Thanks = { name: string; branch: string | null; notes: string[]; /** الجوايز اللي خذاها (فاضي = ما خذاش). */ won: string[] };
/**
 * اللي قربوا من أي جايزة — الاسم مرة وحدة، ومعاه كل الجوايز اللي قرب منها. يتقسموا:
 * thanks = ما خذوش حتى جايزة (يستحقوا الشكر)، و winners = خذوا جايزة (هم ولا فرعهم) وقربوا من ثانية (ملاحظات).
 */
export function thanksList(awards: Award[]): { thanks: Thanks[]; winners: Thanks[] } {
  const wonOf = (name: string) => awards.filter((a) => a.winner === name || a.members.includes(name)).map((a) => a.title);
  const m = new Map<string, Thanks>();
  for (const a of awards) for (const c of a.close) {
    const e = m.get(c.name) ?? { name: c.name, branch: c.branch, notes: [], won: wonOf(c.name) };
    e.notes.push(`${c.award}: ${c.note}`);
    m.set(c.name, e);
  }
  const all = [...m.values()];
  return { thanks: all.filter((t) => !t.won.length), winners: all.filter((t) => t.won.length) };
}

/** فلوس كل جايزة من الميزانية (النسب تتجمع وتتقسم على مجموعها)، وكم ياخذ كل واحد. */
export function awardMoney(awards: Award[], budget: number, shares: Record<AwardKey, number> = AWARD_SHARES) {
  const active = awards.filter((a) => a.winner && a.members.length);
  const sum = active.reduce((a, x) => a + (shares[x.key] ?? 0), 0) || 1;
  return awards.map((a) => {
    const on = active.includes(a);
    const amount = on ? Math.round((budget * (shares[a.key] ?? 0)) / sum) : 0;
    const n = Math.max(a.members.length, 1);
    const pay = a.members.map((name) => ({ name, amount: Math.round(amount / n) }));
    return { ...a, amount, each: pay[0]?.amount ?? 0, pay };
  });
}

// ===== «شن ناقص اللي ما ربحوش» =====
/** حدود الضعف — تحتهم تتكتب ملاحظة. اللي عنده 2 وفوق «يحتاج يتحسّن». */
export const WEAK = { rec: 25, onTime: 30, wa: 40, eval: 3.5, branchRec: 20 };
export type Improve = {
  kind: "branch" | "manager" | "employee"; name: string; branch: string | null;
  /** نقاط ضعف بالأرقام. */
  problems: string[];
  /** باش يربح: الهدف بالأرقام لكل جايزة. */
  toWin: string[];
  /** خذا فلوس من جايزة ثانية (هو ولا فرعه). */
  got: string[];
  weak: boolean;
};

/** لكل فرع ومشرف وموظف ما خذاش جايزته: نقاط الضعف، وشن كان يخلّيه يربح — بنفس حسبة الجوايز بالضبط. */
export function improvements(branches: AwardBranch[], people: AwardPerson[], awards: Award[]): Improve[] {
  const S = scoring(branches, people);
  const byKey = Object.fromEntries(awards.map((a) => [a.key, a])) as Record<AwardKey, Award | undefined>;
  const gotOf = (name: string) => awards.filter((a) => a.winner === name || a.members.includes(name)).map((a) => a.title);
  const bName = (code: string) => branches.find((b) => b.code === code)?.name ?? code;
  const out: Improve[] = [];

  // الفروع
  const bWin = branches.find((b) => b.name === byKey.branch?.winner) ?? null;
  const iWin = branches.find((b) => b.name === byKey.improved?.winner) ?? null;
  for (const b of branches) {
    if (b === bWin) continue;
    const problems: string[] = [];
    const g = growthOf(b), r = pctOf(b.rec, b.invoices);
    if (g != null && g < 0) problems.push(`نزل ${sg(g)} على متوسطه (${fmtG(b.grams)} جم قدام ${fmtG(b.prevGrams)})`);
    if (r != null && r < WEAK.branchRec) problems.push(`سجّل الزبون في ${b.rec} من ${b.invoices} فاتورة بس`);
    if (b.onTime != null && b.onTime < WEAK.onTime) problems.push(`الفواتير في وقتها ${pc(b.onTime)} بس — الباقي يتسجّل بعدين من الورق`);
    if (b.waPct != null && b.waPct < WEAK.wa) problems.push(`رد على ${pc(b.waPct)} بس من طلبات القروب`);
    const toWin: string[] = [];
    if (bWin) {
      const path = pathToWin(branches, S.branchCrits, b, bWin, 1);
      toWin.push(`«أحسن فرع»: ${path ? path.join("، و") : "صعب الشهر هذا — حتى لو ولّى الأول في كل حاجة"}`);
    }
    if (b !== iWin) {
      const need: string[] = [];
      if ((r ?? 0) < MIN_REC * 100) need.push(`يسجّل الزبون في ${Math.ceil(MIN_REC * b.invoices)} من ${b.invoices} فاتورة على الأقل (شرط الجايزة)`);
      const wg = iWin ? growthOf(iWin) : null;
      if (wg != null && (g ?? -Infinity) <= wg) need.push(`يبيع أكثر من ${fmtG(b.prevGrams * (1 + wg / 100))} جم (${sg(wg)} على متوسطه زي الفايز)`);
      if (need.length) toWin.push(`«أكثر فرع تطوّر»: ${need.join("، و")}`);
    }
    out.push({ kind: "branch", name: b.name, branch: null, problems, toWin, got: gotOf(b.name), weak: problems.length >= 2 });
  }

  // المشرفين
  const mWin = S.mgrs.find((p) => p.name === byKey.manager?.winner) ?? null;
  for (const p of S.mgrs) {
    if (p === mWin) continue;
    const problems: string[] = [];
    const tr = S.teamRec(p), to = S.teamOn(p), bg = S.brGrowth(p);
    if (tr != null && tr * 100 < WEAK.rec) problems.push(`فريقه سجّل الزبون في ${pc(tr * 100)} بس من الفواتير`);
    if (to != null && to < WEAK.onTime) problems.push(`فواتير فرعه في وقتها ${pc(to)} بس`);
    if (p.evalFinal == null) problems.push("موظفينه ما قيّموهش لين توا (التقييم ناقص)");
    else if (p.evalFinal < WEAK.eval) problems.push(`موظفينه قيّموه ${p.evalFinal.toFixed(1)} من 5`);
    if (bg != null && bg < 0) problems.push(`فرعه نزل ${sg(bg)} على متوسطه`);
    const toWin: string[] = [];
    if (mWin) {
      const path = pathToWin(S.mgrs, S.managerCrits, p, mWin, 0);
      toWin.push(`«أحسن مشرف»: ${path ? path.join("، و") : "صعب الشهر هذا"}`);
    }
    out.push({ kind: "manager", name: p.name, branch: bName(p.code), problems, toWin, got: gotOf(p.name), weak: problems.length >= 2 });
  }

  // الموظفين
  const indiv = new Set([byKey.employee?.winner, byKey.invoices?.winner, byKey.sales?.winner].filter(Boolean));
  const winnerOf = (k: AwardKey) => S.pool.find((x) => x.name === byKey[k]?.winner) ?? null;
  /** أقل تحسين (تسجيل الزبون، ولا الوقت، ولا الاثنين مع بعض) يخلّي score يعدّي الفايز. */
  const howTo = (p: AwardPerson, score: (x: AwardPerson) => number | null, w: AwardPerson | null) => {
    if (!w) return null;
    const W = score(w) ?? 0;
    const beats = (x: AwardPerson) => (score(x) ?? -1) > W;
    for (let c = p.rec + 1; c <= p.invoices; c++) if (beats({ ...p, rec: c })) return `يسجّل الزبون في ${c} من ${p.invoices} فاتورة (بدل ${p.rec})`;
    if (p.onTime != null) for (let o = Math.floor(p.onTime) + 1; o <= 100; o++) if (beats({ ...p, onTime: o })) return `${o}% من فواتيره تتسجّل في وقتها (بدل ${pc(p.onTime)})`;
    for (let s = 1; s <= 100; s++) {
      const rec = Math.min(p.invoices, Math.max(p.rec, Math.ceil(((pctOf(p.rec, p.invoices) ?? 0) + s) / 100 * p.invoices)));
      const on = p.onTime == null ? null : Math.min(100, p.onTime + s);
      if (beats({ ...p, rec, onTime: on })) return `يسجّل الزبون في ${rec} من ${p.invoices}${on != null ? ` و${Math.round(on)}% من فواتيره في وقتها` : ""}`;
    }
    return "صعب الشهر هذا — يحتاج يرفع كل حاجة";
  };
  for (const p of people.filter((x) => !x.manager)) {
    if (indiv.has(p.name)) continue;
    const problems: string[] = [];
    const toWin: string[] = [];
    if (p.invoices < MIN_INV) {
      problems.push(`فواتيره قليلة (${invTxt(p.invoices)}) — لازم ${MIN_INV} على الأقل باش يدخل الجوايز`);
    } else {
      const r = pctOf(p.rec, p.invoices);
      if (r != null && r < WEAK.rec) problems.push(`سجّل الزبون في ${p.rec} من ${p.invoices} فاتورة بس`);
      if (p.onTime != null && p.onTime < WEAK.onTime) problems.push(`فواتيره في وقتها ${pc(p.onTime)} بس`);
      if (!p.cards) problems.push("ولا فاتورة لزبون عنده بطاقة ولاء");
      if (p.evalFinal != null && p.evalFinal < WEAK.eval) problems.push(`تقييم مشرفه ${p.evalFinal.toFixed(1)} من 5`);
      const e = howTo(p, S.empScore, winnerOf("employee"));
      if (e) toWin.push(`«أحسن موظف»: ${e}`);
      const v = howTo(p, S.invScore, winnerOf("invoices"));
      if (v) toWin.push(`«أحسن فواتير»: ${v}`);
      const sw = winnerOf("sales");
      if (sw) { const n = S.invNeeded(p, sw); toWin.push(`«أحسن موظف مبيعات»: ${n ? `${invTxt(n)} زيادة (يوصل ${p.invoices + n})` : "صعب الشهر هذا"}`); }
    }
    out.push({ kind: "employee", name: p.name, branch: bName(p.code), problems, toWin, got: gotOf(p.name), weak: problems.length >= 2 });
  }
  // الضعاف أول، وداخل كل نوع الأكثر ملاحظات.
  const order = { branch: 0, manager: 1, employee: 2 };
  return out.sort((a, b) => order[a.kind] - order[b.kind] || Number(b.weak) - Number(a.weak) || b.problems.length - a.problems.length);
}

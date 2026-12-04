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

export function computeAwards(branches: AwardBranch[], people: AwardPerson[]): Award[] {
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
    runnerUp: bm2 ? `${bm2.name} (${ptsTxt(mtotal(bm2))})` : null,
    close: nearOf(mgrs, mtotal, bm, (p) => teamRec(p) ?? 0).map((p) => ({ name: p.name, branch: bName(p.code), award: "أحسن مشرف",
      note: `${ptsTxt(mtotal(p))} والفايز ${ptsTxt(bm ? mtotal(bm) : 0)}${bm && mtotal(p) === mtotal(bm) ? " (تعادل — فريق الفايز يسجّل الزباين أكثر)" : ""}` })),
    why: bm ? `فريقه سجّل الزبون في ${r0((teamRec(bm) ?? 0) * 100)}% من الفواتير، والفواتير في وقتها ${pc(teamOn(bm))}، `
      + `موظفينه قيّموه ${bm.evalFinal == null ? "—" : bm.evalFinal.toFixed(1)} من 5، وفرعه ${sg(brGrowth(bm))} على متوسطه.` : "ما فيش مشرفين مربوطين.",
  });

  // الموظفين: جايزة وحدة لكل واحد — من الأكبر (أحسن موظف) للأصغر (المبيعات).
  const used = new Set<string>();
  const pool = people.filter((p) => !p.manager && p.invoices >= MIN_INV);
  const emps = () => pool.filter((p) => !used.has(p.id));
  // الأكبر بين كل الموظفين (ثابت في كل الجوايز).
  const maxG = Math.max(0, ...pool.map((p) => p.grams)) || 1;
  const maxI = Math.max(0, ...pool.map((p) => p.invoices)) || 1;
  const gShare = (p: AwardPerson) => p.grams / maxG;
  const gTxt = (p: AwardPerson) => `${Math.round(p.grams).toLocaleString("en-US")} جم`;

  const empBase = (p: AwardPerson) => avg([
    rate(p.rec, p.invoices), rate(p.cards, p.invoices), p.customers >= MIN_INV ? rate(p.returners, p.customers) : null,
    p.onTime == null ? null : p.onTime / 100, p.evalFinal == null ? null : p.evalFinal / 5,
  ]);
  const empScore = (p: AwardPerson) => { const b = empBase(p); return b == null ? null : (1 - EMP_WEIGHT_SHARE) * b + EMP_WEIGHT_SHARE * gShare(p); };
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

  const invScore = (p: AwardPerson) => avg([rate(p.rec, p.invoices), p.onTime == null ? null : p.onTime / 100, rate(p.cards, p.invoices)]);
  const [bv, bv2] = best(emps(), invScore, (p) => p.rec);
  if (bv) used.add(bv.id);
  out.push({
    key: "invoices", title: "أحسن فواتير", icon: "🧾", winner: bv?.name ?? null, branch: bv ? bName(bv.code) : null, members: bv ? [bv.name] : [],
    runnerUp: bv2 ? `${bv2.name} (${r0((invScore(bv2) ?? 0) * 100)})` : null,
    close: nearOf(emps(), invScore, bv, (p) => p.rec).map((p) => ({ name: p.name, branch: bName(p.code), award: "أحسن فواتير",
      note: `سجّل الزبون في ${p.rec} من ${p.invoices}، في وقتها ${pc(p.onTime)} — ${r0((invScore(p) ?? 0) * 100)} من 100 والفايز ${r0(((bv && invScore(bv)) ?? 0) * 100)}` })),
    why: bv ? `${r0((invScore(bv) ?? 0) * 100)} من 100: سجّل الزبون (اسمه ورقمه) في ${bv.rec} من ${bv.invoices} فاتورة، وفي وقتها ${pc(bv.onTime)}، و${bv.cards ? `${invTxt(bv.cards)} لزباين عندهم بطاقة` : "ولا فاتورة لزبون عنده بطاقة"}.` : "—",
  });

  const salesScoreWith = (inv: number, grams: number, mi: number) => (1 - SALES_WEIGHT_SHARE) * (inv / mi) + SALES_WEIGHT_SHARE * (grams / maxG);
  const salesScore = (p: AwardPerson) => salesScoreWith(p.invoices, p.grams, maxI);
  const [bs, bs2] = best(emps(), salesScore, (p) => p.grams);
  if (bs) used.add(bs.id);
  /** كم فاتورة زيادة يحتاج باش يعدّي الفايز (بنفس وزنه). */
  const invNeeded = (p: AwardPerson) => {
    if (!bs) return null;
    for (let n = 1; n <= 300; n++) {
      const mi = Math.max(maxI, p.invoices + n);
      if (salesScoreWith(p.invoices + n, p.grams, mi) > salesScoreWith(bs.invoices, bs.grams, mi)) return n;
    }
    return null;
  };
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

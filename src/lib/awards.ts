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
//  * الفلوس: ميزانية وحدة تتقسم على الجوايز بنسب ثابتة؛ جايزة الفرع تتقسم بالتساوي على فريقه.

export type AwardBranch = {
  code: string; name: string; grams: number; prevGrams: number; invoices: number;
  rec: number; onTime: number | null; waPct: number | null; team: string[];
};
export type AwardPerson = {
  id: string; name: string; code: string; manager: boolean; invoices: number; grams: number;
  rec: number; cards: number; customers: number; returners: number; onTime: number | null; evalFinal: number | null;
};
export type AwardKey = "branch" | "improved" | "manager" | "sales" | "invoices" | "employee";
export type Award = {
  key: AwardKey; title: string; icon: string; winner: string | null; branch: string | null; why: string; runnerUp: string | null;
  /** اللي ياخذوا الفلوس (للفرع: كل فريقه). */
  members: string[];
};

export const AWARD_SHARES: Record<AwardKey, number> = { branch: 30, improved: 15, manager: 15, employee: 15, invoices: 12.5, sales: 12.5 };
export const MIN_INV = 5;
/** أقل نسبة تسجيل للزبون باش الفرع يدخل «أكثر فرع تطوّر». */
export const MIN_REC = 0.2;

const growthOf = (b: AwardBranch) => (b.prevGrams > 0 ? (b.grams / b.prevGrams - 1) * 100 : null);
const rate = (a: number, b: number) => (b > 0 ? a / b : null);
const avg = (xs: (number | null)[]) => { const v = xs.filter((x): x is number => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
const r0 = (v: number | null) => (v == null ? "—" : Math.round(v));
/** «45%» ولا «—» لو الرقم مش موجود. */
const pc = (v: number | null) => (v == null ? "—" : `${Math.round(v)}%`);

/** نقاط بالترتيب: الأول ياخذ n، الثاني n−1 … — اللي ما عندهش رقم صفر. */
function rankPoints<T>(xs: T[], val: (x: T) => number | null): Map<T, number> {
  const withV = xs.filter((x) => val(x) != null).sort((a, b) => val(b)! - val(a)!);
  const m = new Map<T, number>(xs.map((x) => [x, 0]));
  withV.forEach((x, i) => m.set(x, xs.length - i));
  return m;
}
function best<T>(xs: T[], score: (x: T) => number | null, tie?: (x: T) => number): [T | null, T | null] {
  const s = xs.filter((x) => score(x) != null).sort((a, b) => score(b)! - score(a)! || (tie ? tie(b) - tie(a) : 0));
  return [s[0] ?? null, s[1] ?? null];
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
    runnerUp: b2 ? `${b2.name} (${total(b2)} نقطة)` : null,
    why: bb ? `${total(bb)} نقطة من ${branches.length * 4}: تطوّر ${pc(growthOf(bb))} على متوسطه، الزبون مسجّل في ${bb.rec} من ${bb.invoices} فاتورة، `
      + `الفواتير في وقتها ${pc(bb.onTime)}، الرد في الواتساب ${bb.waPct == null ? "— (ارفع ملف الواتساب)" : pc(bb.waPct)}.` : "ما فيش أرقام كافية.",
  });

  // أكثر فرع تطوّر
  const [bi, bi2] = best(branches.filter((b) => b !== bb && (rate(b.rec, b.invoices) ?? 0) >= MIN_REC), growthOf);
  out.push({
    key: "improved", title: "أكثر فرع تطوّر", icon: "📈", winner: bi?.name ?? null, branch: bi?.name ?? null, members: bi?.team ?? [],
    runnerUp: bi2 ? `${bi2.name} (${pc(growthOf(bi2))})` : null,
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
    why: bs ? `أكثر فواتير بين الموظفين: ${bs.invoices} فاتورة${bs.grams ? ` (${Math.round(bs.grams).toLocaleString("en-US")} جم)` : ""}. بالفواتير مش بالوزن، لأن البيعات الكبيرة ياخذها المشرف.` : "—",
  });

  const invScore = (p: AwardPerson) => avg([rate(p.rec, p.invoices), p.onTime == null ? null : p.onTime / 100, rate(p.cards, p.invoices)]);
  const [bv, bv2] = best(emps(), invScore, (p) => p.rec);
  if (bv) used.add(bv.id);
  out.push({
    key: "invoices", title: "أحسن فواتير", icon: "🧾", winner: bv?.name ?? null, branch: bv ? bName(bv.code) : null, members: bv ? [bv.name] : [],
    runnerUp: bv2 ? bv2.name : null,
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
    why: be ? `${r0((empScore(be) ?? 0) * 100)} من 100: سجّل الزبون في ${be.rec} من ${be.invoices}، في وقتها ${pc(be.onTime)}، `
      + `تقييم مشرفه ${be.evalFinal == null ? "—" : be.evalFinal.toFixed(1)} من 5.` : "—",
  });
  return out;
}

/** فلوس كل جايزة من الميزانية، وكم ياخذ كل واحد (جايزة الفرع بالتساوي على فريقه). */
export function awardMoney(awards: Award[], budget: number, shares: Record<AwardKey, number> = AWARD_SHARES) {
  const sum = Object.values(shares).reduce((a, b) => a + b, 0) || 1;
  return awards.map((a) => {
    const amount = Math.round((budget * shares[a.key]) / sum);
    const n = Math.max(a.members.length, 1);
    return { ...a, amount, each: Math.round(amount / n) };
  });
}

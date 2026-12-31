// نقاط «المتصدرون» = نقاط «أحسن موظف» في الجوايز (employeeScorer — نفس الحسبة بالضبط): 65% الجودة (سجّل الزبون،
// بطاقة الولاء، الفاتورة في وقتها — 60% + نصيب تقييم المشرف لأنه ما يدخلش هنا) + 10% عدد الفواتير + 10% الوزن + 5% كم
// زبون رجع + 5% كم زبون جديد + 5% قطع قديمة — كل بند قدام الأحسن بين الموظفين. تقييم المشرف (5%) يبان في الاجتماع بس.
// المشرفين لحالهم (بيناتهم) زي الجوايز. لكل بند كم نقطة ضاعت عليه («ضعفه»).
// الوزن للموظفين بالكلام بس، بلا جرامات: «أكثر واحد في الوزن» ولا «أقل من فلان في الوزن».
import {
  MIN_INV, computeAwards, employeeRaces, employeeScorer, everyone, improvements, oldTxt, thanksList,
  type Award, type AwardBranch, type AwardPerson, type EmpPart, type EmpPartKey, type RaceKey, type RiseMap,
  recTxt,
} from "@/lib/awards";

export type QualityRow = {
  branch_code: string; sman: string; salesman_name: string | null; is_manager: boolean;
  invoices: number; rec: number; cards: number; customers: number; returners: number; on_time: number; entry_known: number;
  grams: number; old_pieces: number;
  /** فواتير فيها اسم الزبون بس / رقمه بس (rec = اسم ورقم) — تنحسب بنسبة. */
  rec_name?: number; rec_phone?: number;
  /** كم قطعة باع، ونسبة القديم (أكثر من سنة) في مخزون فرعه أول الشهر (0–1) — القديم «على قد المخزون». */
  pieces: number; stock_old_share: number | null;
};
/** بند للعرض: شن هو، العدد بالكلام، كم يسوى من 100 (max)، وكم نقطة ضاعت عليه (أرقام كاملة، مجموعهم = 100 − النقاط)،
 *  و tip: شن ناقصه بالكلام وشن يدير (للموظف — بدل «−7» اللي ما يفهمش معناها). */
export type ShowPart = { key: EmpPartKey; label: string; text: string; lost: number; max: number; tip: string };
export type BoardItem = QualityRow & { id: string; score: number | null; parts: ShowPart[]; weakest: ShowPart[] };

export const PART_LABEL: Record<EmpPartKey, string> = {
  rec: "📝 سجّل الزبون (اسم ورقم)", cards: "💳 بطاقة الولاء", onTime: "⏱️ الفاتورة في وقتها",
  eval: "⭐ تقييم المشرف", invoices: "🧾 عدد الفواتير", grams: "⚖️ الوزن", returners: "👥 زباين رجعوله", new: "🆕 زباين جدد",
  old: "📦 القديم على قد مخزون فرعه",
};

const idOf = (r: { branch_code: string; sman: string }) => `${r.branch_code}|${r.sman}`;
const defaultName = (r: QualityRow) => r.salesman_name || r.sman;

/** الأرقام من القاعدة توصل نصوص أحياناً (bigint/numeric). */
export function toQualityRow(x: Record<string, unknown>): QualityRow {
  const n = (k: string) => Number(x[k] ?? 0);
  return {
    branch_code: String(x.branch_code), sman: String(x.sman), salesman_name: (x.salesman_name as string | null) ?? null,
    is_manager: x.is_manager === true, invoices: n("invoices"), rec: n("rec"), rec_name: n("rec_name"), rec_phone: n("rec_phone"), cards: n("cards"), customers: n("customers"),
    returners: n("returners"), on_time: n("on_time"), entry_known: n("entry_known"), grams: n("grams"), old_pieces: n("old_pieces"),
    pieces: n("pieces"), stock_old_share: x.stock_old_share == null ? null : Number(x.stock_old_share),
  };
}

const personOf = (r: QualityRow): AwardPerson => ({
  id: idOf(r), name: r.salesman_name ?? r.sman, code: r.branch_code, manager: r.is_manager,
  invoices: r.invoices, grams: r.grams, rec: r.rec, recName: r.rec_name ?? 0, recPhone: r.rec_phone ?? 0, cards: r.cards, customers: r.customers, returners: r.returners,
  // «في وقتها» نسبة مقرّبة — نفس اللي يوصل للجوايز من «أرقام البائعين».
  onTime: r.entry_known > 0 ? Math.round((r.on_time / r.entry_known) * 100) : null,
  evalFinal: null, old: r.old_pieces, pieces: r.pieces || undefined, oldShare: r.stock_old_share,
});

/** أرقام كاملة مجموعها total (أكبر الكسور تاخذ الواحد) — باش «ضاع» يتجمّع صح. */
function wholeParts(xs: number[], total: number): number[] {
  const fl = xs.map((x) => Math.floor(x));
  let left = total - fl.reduce((a, b) => a + b, 0);
  const order = xs.map((x, i) => [x - Math.floor(x), i] as const).sort((a, b) => b[0] - a[0]);
  for (const [, i] of order) { if (left <= 0) break; fl[i]++; left--; }
  return fl;
}

/** ترتيب الوزن في المجموعة (اللي باعوا بس) — للوصف بلا جرامات. */
function weightOrder(rs: QualityRow[]) {
  return rs.filter((r) => r.invoices > 0).sort((a, b) => b.grams - a.grams);
}
/** «أكثر واحد في الوزن» ولا «أقل من فلان في الوزن» (اللي فوقه مباشرة). */
function weightWords(rs: QualityRow[], nameOf: (r: QualityRow) => string): Map<string, string> {
  const xs = weightOrder(rs);
  return new Map(xs.map((r, i) => [idOf(r), i === 0 ? "أكثر واحد في الوزن" : `أقل من ${nameOf(xs[i - 1])} في الوزن`]));
}

function textOf(key: EmpPartKey, r: QualityRow, sc: ReturnType<typeof employeeScorer>, weight: string): string {
  const newC = Math.max(0, r.customers - r.returners);
  switch (key) {
    case "rec": return `${recTxt({ ...r, recName: r.rec_name, recPhone: r.rec_phone })} فاتورة`;
    case "cards": return `${r.cards} من ${r.invoices} فاتورة`;
    case "onTime": return `${r.on_time} من ${r.entry_known} فاتورة`;
    case "invoices": return `${r.invoices} فاتورة — الأكثر ${sc.maxI}`;
    case "grams": return weight;
    case "returners": return `${r.returners} زبون — الأكثر ${sc.maxRet}`;
    case "new": return `${newC} زبون — الأكثر ${sc.maxNew}`;
    case "old": return sc.byIdx ? oldTxt(r.old_pieces, r.pieces, r.stock_old_share) : `${r.old_pieces} قطعة قديمة — الأكثر ${sc.maxOld}`;
    default: return "";
  }
}

/** «نقطة وحدة / نقطتين / 3 نقاط / 11 نقطة». */
export function ptsWord(n: number): string {
  if (n === 1) return "نقطة وحدة";
  if (n === 2) return "نقطتين";
  return n >= 3 && n <= 10 ? `${n} نقاط` : `${n} نقطة`;
}

/** شن ناقصه في البند بالكلام، وشن يدير باش يرجّع النقاط. */
function tipOf(key: EmpPartKey, r: QualityRow, sc: ReturnType<typeof employeeScorer>, weight: string): string {
  const newC = Math.max(0, r.customers - r.returners);
  const miss = (a: number, b: number) => Math.max(0, b - a);
  switch (key) {
    case "rec": {
      // الفرق بين «اسم بس» (نص) و«ولا حاجة» (صفر): كل واحد يعرف شن ناقصه بالضبط.
      const nm = r.rec_name ?? 0, ph = r.rec_phone ?? 0, none = miss(r.rec + nm + ph, r.invoices);
      const bits = [
        nm ? `${nm} فيها الاسم بس (تنحسب نص) — جيب الرقم` : "",
        ph ? `${ph} فيها الرقم بس (تنحسب ربع) — زيد الاسم` : "",
        none ? `${none} بلا اسم ولا رقم (صفر)` : "",
      ].filter(Boolean);
      return `${bits.join("، و")} — الاسم والرقم مع بعض = الفاتورة كاملة`;
    }
    case "cards": return `${miss(r.cards, r.invoices)} فاتورة لزبون ما عندهش بطاقة الولاء — اعرض البطاقة على كل زبون`;
    case "onTime": return `${miss(r.on_time, r.entry_known)} فاتورة ما دخلتش في المنظومة وقت البيع — دخّل الفاتورة على طول`;
    case "invoices": return `${r.invoices} فاتورة والأكثر ${sc.maxI} — كل بيعة زيادة تقرّب`;
    case "grams": return `${weight} — القطع الأثقل تزيد النقاط`;
    case "returners": return `${r.returners} زبون رجع والأكثر ${sc.maxRet} — خدمة الزبون وتسجيل رقمه يرجّعوه`;
    case "new": return `${newC} زبون جديد والأكثر ${sc.maxNew} — سجّل كل زبون جديد باسمه ورقمه`;
    case "old": return "بيع من القطع القديمة (أكثر من سنة) اللي في المحل";
    default: return "";
  }
}

/**
 * اللوحة: الموظفين بيناتهم والمشرفين بيناتهم (زي الجوايز)، كل واحد بنقاطه (0–100، null = أقل من 5 فواتير)،
 * وبنوده بكم نقطة ضاعت على كل واحد، و«ضعفه» = أكثر بندين ضاع عليهم (لو فيه). nameOf: الاسم اللي يبان.
 */
export function buildBoard(rows: QualityRow[], nameOf: (r: QualityRow) => string = defaultName): { employees: BoardItem[]; managers: BoardItem[] } {
  const group = (rs: QualityRow[]) => {
    const pool = rs.filter((r) => r.invoices >= MIN_INV).map(personOf);
    const sc = employeeScorer(pool);
    const words = weightWords(rs, nameOf);
    const items: BoardItem[] = rs.map((r) => {
      const p = personOf(r);
      const raw = r.invoices >= MIN_INV ? sc.score(p) : null;
      const ps: EmpPart[] = raw == null ? [] : sc.parts(p) ?? [];
      const score = raw == null ? null : Math.round(raw * 100);
      const lostWhole = score == null ? [] : wholeParts(ps.map((x) => (1 - x.v) * x.share * 100), 100 - score);
      const maxWhole = score == null ? [] : wholeParts(ps.map((x) => x.share * 100), 100);
      const parts: ShowPart[] = ps.map((x, i) => {
        const lost = lostWhole[i] ?? 0;
        const weight = words.get(p.id) ?? "";
        return {
          key: x.key, label: PART_LABEL[x.key], text: textOf(x.key, r, sc, weight), lost,
          max: Math.max(maxWhole[i] ?? 0, lost), tip: lost > 0 ? tipOf(x.key, r, sc, weight) : "",
        };
      });
      const weakest = [...parts].filter((x) => x.lost > 0).sort((a, b) => b.lost - a.lost).slice(0, 2);
      return { ...r, id: p.id, score, parts, weakest };
    });
    // الأعلى نقاط فوق؛ اللي ما عندهش نقاط (أقل من 5 فواتير) تحت. المتعادلين: الأكثر فواتير قدام.
    return items.sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || b.invoices - a.invoices);
  };
  return { employees: group(rows.filter((r) => !r.is_manager)), managers: group(rows.filter((r) => r.is_manager)) };
}

export const RACES: { key: RaceKey; icon: string; title: string }[] = [
  { key: "employee", icon: "⭐", title: "أحسن موظف" }, { key: "sales", icon: "💰", title: "أحسن موظف مبيعات" }, { key: "rising", icon: "📈", title: "أكثر واحد تحسّن" },
];

/**
 * 📈 «أكثر واحد تحسّن»: نقاط «أحسن موظف» (بلا تقييم المشرف) الشهر اللي فات والشهر هذا لكل موظف — من نفس المصدر
 * (leaderboard_quality) للشهرين. يدخل اللي عنده نقاط في الاثنين (5 فواتير وفوق).
 */
export function riseFrom(prevRows: QualityRow[] | undefined, rows: QualityRow[]): RiseMap {
  const m: RiseMap = new Map();
  if (!prevRows?.length) return m;
  const before = new Map(buildBoard(prevRows).employees.filter((x) => x.score != null).map((x) => [x.id, x.score!]));
  for (const x of buildBoard(rows).employees) if (x.score != null && before.has(x.id)) m.set(x.id, { before: before.get(x.id)!, now: x.score });
  return m;
}

/** موظف في سباق الجوايز: نقاطه ومركزه في كل جايزة، نقاط قوته (ميداليات)، ضعفه (بنود ضاعت فيها نقاط)، وشن ناقصه باش يربح. */
export type RaceView = BoardItem & {
  name: string;
  races: Record<RaceKey, { score: number | null; rank: number | null }>;
  /** 🥇🥈🥉 في كل حاجة كان فيها من الأوائل — نقاط قوته بالأرقام (الوزن بالكلام). */
  medals: string[];
  /** نقاط ضعفه بالكلام (اللي ما هوش ماشي ياخذ جايزة). */
  problems: string[];
  /** باش يربح كل جايزة: الهدف بالأرقام. */
  toWin: string[];
  /** الجايزة اللي ماشي ياخذها لو الشهر يقفل توا. */
  leads: string | null;
  /** لو ماشي ياخذ جايزة: قريب من جايزة ثانية. */
  notes: string[];
};
/** جايزة في «لو الشهر يقفل توا»: الأول والثاني بنقاطهم (كل واحد جايزة وحدة — زي الجوايز). */
export type RaceAward = { key: RaceKey; icon: string; title: string; winner: string | null; score: number | null; second: string | null; secondScore: number | null };

const ORD = ["الأول", "الثاني", "الثالث"];

/**
 * سباق جوايز الموظفين لشهر، بحسبة الجوايز نفسها (computeAwards، improvements، everyone): مين ماشي ياخذ كل جايزة
 * (كل واحد جايزة وحدة)، والثاني، ولكل موظف مركزه في كل جايزة وقوته وضعفه وشن ناقصه. بلا تقييم المشرف (ما يبانش
 * للموظفين) — «أحسن موظف» في الاجتماع ممكن يتبدّل شوية بيه. name: الاسم اللي يبان (من التطبيق ولا أمارسوفت).
 * الوزن في كل الكلام بالوصف بس (بلا جرامات).
 */
export function raceBoard(rows: QualityRow[], name: (r: QualityRow) => string, branchName: (code: string) => string, prevRows?: QualityRow[]) {
  // نفس الاسم في فرعين: نزيدوا الفرع باش الجوايز ما تتلخبطش (زي الاجتماع).
  const raw = new Map(rows.map((r) => [idOf(r), name(r)]));
  const nm = (r: QualityRow) => {
    const n = raw.get(idOf(r))!;
    return rows.some((o) => o !== r && raw.get(idOf(o)) === n) ? `${n} (${branchName(r.branch_code)})` : n;
  };
  const base = buildBoard(rows, nm);
  const people: AwardPerson[] = rows.map((r) => ({ ...personOf(r), name: nm(r) }));
  const codes = [...new Set(rows.map((r) => r.branch_code))];
  const branches: AwardBranch[] = codes.map((code) => ({
    code, name: branchName(code), grams: 0, prevGrams: 0, invoices: 0, rec: 0, onTime: null, waPct: null, team: [], cards: 0, customers: 0, returners: 0,
  }));
  const rise = riseFrom(prevRows, rows);
  const awards = computeAwards(branches, people, { rise });
  const empAwards: Award[] = RACES.map((r) => awards.find((a) => a.key === r.key)).filter((a): a is Award => !!a);
  const imp = improvements(branches, people, awards, { rise }).filter((x) => x.kind === "employee");
  const all = everyone(branches, people, awards).filter((x) => x.kind === "employee");
  const { winners } = thanksList(empAwards, { people, branches, imp });
  const races = employeeRaces(people, rise);

  // الوزن بالكلام: ميدالية «الوزن» = «الأول/الثاني/الثالث في الوزن (بعد فلان)»، و«🏋️ أكثر وزن» بلا جرامات.
  const wOrder = weightOrder(rows.filter((r) => !r.is_manager));
  const wMedal = (id: string) => {
    const i = wOrder.findIndex((r) => idOf(r) === id);
    return i === 0 ? "أكثر واحد في الوزن" : `${ORD[i] ?? ""} في الوزن (بعد ${nm(wOrder[i - 1])})`;
  };
  const medalWords = (id: string, m: string) => (/^\S+ الوزن: /.test(m) ? `${m.split(" ")[0]} ${wMedal(id)}` : m);
  const noteWords = (t: string) => (t.startsWith("🏋️")
    ? `🏋️ أكثر واحد في الوزن الشهر هذا${wOrder[1] ? ` (بعده ${nm(wOrder[1])})` : ""}` : t);

  const view = (it: BoardItem): RaceView => {
    const p = people.find((x) => x.id === it.id)!;
    const lead = empAwards.find((a) => a.winner === p.name);
    return {
      ...it, name: p.name,
      races: races.get(it.id) ?? { employee: { score: null, rank: null }, sales: { score: null, rank: null }, rising: { score: null, rank: null } },
      medals: (all.find((x) => x.name === p.name)?.medals ?? []).map((m) => medalWords(it.id, m)),
      problems: imp.find((x) => x.name === p.name)?.problems ?? [],
      toWin: imp.find((x) => x.name === p.name)?.toWin ?? [],
      leads: lead ? `${lead.icon} ${lead.title}` : null,
      notes: (winners.find((w) => w.name === p.name)?.notes ?? []).map(noteWords),
    };
  };
  const employees = base.employees.map(view);

  // الأول والثاني في كل جايزة: اللي خذا جايزة قبلها (أحسن موظف، بعدها المبيعات، بعدها التحسّن) ما يدخلش.
  // «أكثر واحد تحسّن» للي زادت نقاطه بس.
  const used = new Set<string>();
  const summary: RaceAward[] = RACES.map((r) => {
    const a = empAwards.find((x) => x.key === r.key);
    const eligible = employees.filter((e) => e.races[r.key].rank != null && !used.has(e.name)
      && (r.key !== "rising" || (e.races.rising.score ?? 0) > 0))
      .sort((x, y) => x.races[r.key].rank! - y.races[r.key].rank!);
    const w = eligible.find((e) => e.name === a?.winner) ?? null;
    const second = eligible.find((e) => e !== w) ?? null;
    if (w) used.add(w.name);
    return { key: r.key, icon: r.icon, title: r.title, winner: w?.name ?? null, score: w?.races[r.key].score ?? null,
      second: second?.name ?? null, secondScore: second?.races[r.key].score ?? null };
  });
  return { awards: summary, employees, managers: base.managers, hasPrev: rise.size > 0 };
}

/** «أحسن مشرف»: نقاط أضعف موظف في فريقه في «أحسن موظف» (5 فواتير وفوق، بلا المشرفين). */
export function teamFloor(rows: QualityRow[], code: string, skip: (id: string) => boolean): number | null {
  const scores = buildBoard(rows).employees.filter((x) => x.branch_code === code && !skip(x.id) && x.score != null).map((x) => x.score!);
  return scores.length ? Math.min(...scores) : null;
}

/**
 * الفروع في المتصدرين (للإدارة بس): نفس حسبة «أحسن فرع» من أرقام الشهر هذا — الوزن والتطوّر من meeting_branch_trend
 * (كل بيع الفرع)، والتسجيل والولاء والوقت والزباين من فواتير الفرع كلها. الواتساب ما يدخلش هنا (ملفه في الاجتماع).
 */
export type BranchTrend = { branch_code: string; grams: number; prev_grams: number; invoices: number; prev_invoices?: number };
/** growthMix: «التطوّر» نصه وزن ونصه فواتير (الشهر من GROWTH_MIX_FROM) — زي الاجتماع. */
export function branchBoard(rows: QualityRow[], trend: BranchTrend[], branchName: (code: string) => string, growthMix = false) {
  const codes = [...new Set([...rows.map((r) => r.branch_code), ...trend.map((t) => t.branch_code)])];
  const branches: AwardBranch[] = codes.map((code) => {
    const rs = rows.filter((r) => r.branch_code === code);
    const t = trend.find((x) => x.branch_code === code);
    const sum = (f: (r: QualityRow) => number) => rs.reduce((a, r) => a + (f(r) || 0), 0);
    const known = sum((r) => r.entry_known);
    return {
      code, name: branchName(code), grams: Number(t?.grams ?? sum((r) => r.grams)), prevGrams: Number(t?.prev_grams ?? 0),
      prevInvoices: Number(t?.prev_invoices ?? 0), growthMix,
      invoices: Number(t?.invoices ?? sum((r) => r.invoices)), rec: sum((r) => r.rec), recName: sum((r) => r.rec_name ?? 0), recPhone: sum((r) => r.rec_phone ?? 0),
      onTime: known > 0 ? Math.round((sum((r) => r.on_time) / known) * 100) : null, waPct: null, team: rs.filter((r) => !r.is_manager).map((r) => r.salesman_name ?? r.sman),
      cards: sum((r) => r.cards), customers: sum((r) => r.customers), returners: sum((r) => r.returners), old: sum((r) => r.old_pieces),
    };
  });
  const people: AwardPerson[] = rows.map(personOf);
  const awards = computeAwards(branches, people);
  return everyone(branches, people, awards).filter((x) => x.kind === "branch")
    .sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99));
}

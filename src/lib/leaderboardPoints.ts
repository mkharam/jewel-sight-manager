// نقاط «المتصدرون» = نقاط «أحسن موظف» في الجوايز (employeeScorer — نفس الحسبة بالضبط): 65% الجودة (سجّل الزبون،
// بطاقة الولاء، نسبة الزباين اللي رجعوا، الفاتورة في وقتها) + 10% عدد الفواتير + 10% الوزن + 5% كم زبون رجع
// + 5% كم زبون جديد + 5% قطع قديمة — كل بند قدام الأحسن بين الموظفين. الفرق الوحيد: تقييم المشرف ما يدخلش هنا
// (يبان في الاجتماع بس). المشرفين لحالهم (بيناتهم) زي الجوايز. لكل بند كم نقطة ضاعت عليه («اللي منزّله»).
import {
  MIN_INV, computeAwards, employeeRaces, employeeScorer, everyone, improvements, thanksList,
  type Award, type AwardBranch, type AwardPerson, type EmpPart, type EmpPartKey, type RaceKey,
} from "@/lib/awards";

export type QualityRow = {
  branch_code: string; sman: string; salesman_name: string | null; is_manager: boolean;
  invoices: number; rec: number; cards: number; customers: number; returners: number; on_time: number; entry_known: number;
  grams: number; old_pieces: number;
};
/** بند للعرض: شن هو، العدد بالكلام، وكم نقطة ضاعت عليه (أرقام كاملة، مجموعهم = 100 − النقاط). */
export type ShowPart = { key: EmpPartKey; label: string; text: string; lost: number };
export type BoardItem = QualityRow & { id: string; score: number | null; parts: ShowPart[]; weakest: ShowPart[] };

export const PART_LABEL: Record<EmpPartKey, string> = {
  rec: "📝 سجّل الزبون (اسم ورقم)", cards: "💳 بطاقة الولاء", retRate: "🔁 نسبة الزباين اللي رجعوا", onTime: "⏱️ الفاتورة في وقتها",
  eval: "⭐ تقييم المشرف", invoices: "🧾 عدد الفواتير", grams: "⚖️ الوزن", returners: "👥 كم زبون رجعله", new: "🆕 زباين جدد",
  old: "📦 قطع قديمة (أكثر من سنة)",
};

/** الأرقام من القاعدة توصل نصوص أحياناً (bigint/numeric). */
export function toQualityRow(x: Record<string, unknown>): QualityRow {
  const n = (k: string) => Number(x[k] ?? 0);
  return {
    branch_code: String(x.branch_code), sman: String(x.sman), salesman_name: (x.salesman_name as string | null) ?? null,
    is_manager: x.is_manager === true, invoices: n("invoices"), rec: n("rec"), cards: n("cards"), customers: n("customers"),
    returners: n("returners"), on_time: n("on_time"), entry_known: n("entry_known"), grams: n("grams"), old_pieces: n("old_pieces"),
  };
}

const personOf = (r: QualityRow): AwardPerson => ({
  id: `${r.branch_code}|${r.sman}`, name: r.salesman_name ?? r.sman, code: r.branch_code, manager: r.is_manager,
  invoices: r.invoices, grams: r.grams, rec: r.rec, cards: r.cards, customers: r.customers, returners: r.returners,
  // «في وقتها» نسبة مقرّبة — نفس اللي يوصل للجوايز من «أرقام البائعين».
  onTime: r.entry_known > 0 ? Math.round((r.on_time / r.entry_known) * 100) : null,
  evalFinal: null, old: r.old_pieces,
});

/** أرقام كاملة مجموعها total (أكبر الكسور تاخذ الواحد) — باش «ضاع» يتجمّع صح. */
function wholeParts(xs: number[], total: number): number[] {
  const fl = xs.map((x) => Math.floor(x));
  let left = total - fl.reduce((a, b) => a + b, 0);
  const order = xs.map((x, i) => [x - Math.floor(x), i] as const).sort((a, b) => b[0] - a[0]);
  for (const [, i] of order) { if (left <= 0) break; fl[i]++; left--; }
  return fl;
}

function textOf(key: EmpPartKey, r: QualityRow, sc: ReturnType<typeof employeeScorer>): string {
  const newC = Math.max(0, r.customers - r.returners);
  switch (key) {
    case "rec": return `${r.rec} من ${r.invoices} فاتورة`;
    case "cards": return `${r.cards} من ${r.invoices} فاتورة`;
    case "retRate": return `${r.returners} من ${r.customers} زبون`;
    case "onTime": return `${r.on_time} من ${r.entry_known} فاتورة`;
    case "invoices": return `${r.invoices} فاتورة — الأكثر ${sc.maxI}`;
    case "grams": return `${Math.round(Math.min(1, r.grams / sc.maxG) * 100)}% من وزن الأكثر`;
    case "returners": return `${r.returners} زبون — الأكثر ${sc.maxRet}`;
    case "new": return `${newC} زبون — الأكثر ${sc.maxNew}`;
    case "old": return `${r.old_pieces} قطعة — الأكثر ${sc.maxOld}`;
    default: return "";
  }
}

/**
 * اللوحة: الموظفين بيناتهم والمشرفين بيناتهم (زي الجوايز)، كل واحد بنقاطه (0–100، null = أقل من 5 فواتير)،
 * وبنوده بكم نقطة ضاعت على كل واحد، و«اللي منزّله» = أكثر بندين ضاع عليهم (لو فيه).
 */
export function buildBoard(rows: QualityRow[]): { employees: BoardItem[]; managers: BoardItem[] } {
  const group = (rs: QualityRow[]) => {
    const pool = rs.filter((r) => r.invoices >= MIN_INV).map(personOf);
    const sc = employeeScorer(pool);
    const items: BoardItem[] = rs.map((r) => {
      const p = personOf(r);
      const raw = r.invoices >= MIN_INV ? sc.score(p) : null;
      const ps: EmpPart[] = raw == null ? [] : sc.parts(p) ?? [];
      const score = raw == null ? null : Math.round(raw * 100);
      const lostWhole = score == null ? [] : wholeParts(ps.map((x) => (1 - x.v) * x.share * 100), 100 - score);
      const parts: ShowPart[] = ps.map((x, i) => ({ key: x.key, label: PART_LABEL[x.key], text: textOf(x.key, r, sc), lost: lostWhole[i] ?? 0 }));
      const weakest = [...parts].filter((x) => x.lost > 0).sort((a, b) => b.lost - a.lost).slice(0, 2);
      return { ...r, id: p.id, score, parts, weakest };
    });
    // الأعلى نقاط فوق؛ اللي ما عندهش نقاط (أقل من 5 فواتير) تحت. المتعادلين: الأكثر فواتير قدام.
    return items.sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || b.invoices - a.invoices);
  };
  return { employees: group(rows.filter((r) => !r.is_manager)), managers: group(rows.filter((r) => r.is_manager)) };
}

export const RACES: { key: RaceKey; icon: string; title: string }[] = [
  { key: "employee", icon: "⭐", title: "أحسن موظف" }, { key: "invoices", icon: "🧾", title: "أحسن فواتير" }, { key: "sales", icon: "💰", title: "أحسن موظف مبيعات" },
];

/** موظف في سباق الجوايز: نقاطه ومركزه في كل جايزة، نقاط قوته (ميداليات)، ضعفه (بنود ضاعت فيها نقاط)، وشن ناقصه باش يربح. */
export type RaceView = BoardItem & {
  name: string;
  races: Record<RaceKey, { score: number | null; rank: number | null }>;
  /** 🥇🥈🥉 في كل حاجة كان فيها من الأوائل — نقاط قوته بالأرقام. */
  medals: string[];
  /** نقاط ضعفه بالكلام (اللي ما هوش ماشي الأول). */
  problems: string[];
  /** باش يربح كل جايزة: الهدف بالأرقام. */
  toWin: string[];
  /** الجايزة اللي ماشي ياخذها لو الشهر يقفل توا. */
  leads: string | null;
  /** لو ماشي ياخذ جايزة: قريب من جايزة ثانية. */
  notes: string[];
};

/**
 * سباق جوايز الموظفين لشهر، بحسبة الجوايز نفسها (computeAwards، improvements، everyone): مين ماشي ياخذ كل جايزة
 * (كل واحد جايزة وحدة)، والثاني، ولكل موظف مركزه في كل جايزة وقوته وضعفه وشن ناقصه. بلا تقييم المشرف (ما يبانش
 * للموظفين) — «أحسن موظف» في الاجتماع ممكن يتبدّل شوية بيه. name: الاسم اللي يبان (من التطبيق ولا أمارسوفت).
 */
export function raceBoard(rows: QualityRow[], name: (r: QualityRow) => string, branchName: (code: string) => string) {
  const base = buildBoard(rows);
  // نفس الاسم في فرعين: نزيدوا الفرع باش الجوايز ما تتلخبطش (زي الاجتماع).
  const raw = new Map(rows.map((r) => [`${r.branch_code}|${r.sman}`, name(r)]));
  const nm = (r: QualityRow) => {
    const n = raw.get(`${r.branch_code}|${r.sman}`)!;
    return rows.some((o) => o !== r && raw.get(`${o.branch_code}|${o.sman}`) === n) ? `${n} (${branchName(r.branch_code)})` : n;
  };
  const people: AwardPerson[] = rows.map((r) => ({ ...personOf(r), name: nm(r) }));
  const codes = [...new Set(rows.map((r) => r.branch_code))];
  const branches: AwardBranch[] = codes.map((code) => ({
    code, name: branchName(code), grams: 0, prevGrams: 0, invoices: 0, rec: 0, onTime: null, waPct: null, team: [], cards: 0, customers: 0, returners: 0,
  }));
  const awards = computeAwards(branches, people);
  const empAwards: Award[] = RACES.map((r) => awards.find((a) => a.key === r.key)).filter((a): a is Award => !!a);
  const imp = improvements(branches, people, awards).filter((x) => x.kind === "employee");
  const all = everyone(branches, people, awards).filter((x) => x.kind === "employee");
  const { winners } = thanksList(empAwards, { people, branches, imp });
  const races = employeeRaces(people);
  const view = (it: BoardItem): RaceView => {
    const p = people.find((x) => x.id === it.id)!;
    const lead = empAwards.find((a) => a.winner === p.name);
    return {
      ...it, name: p.name,
      races: races.get(it.id) ?? { employee: { score: null, rank: null }, invoices: { score: null, rank: null }, sales: { score: null, rank: null } },
      medals: all.find((x) => x.name === p.name)?.medals ?? [],
      problems: imp.find((x) => x.name === p.name)?.problems ?? [],
      toWin: imp.find((x) => x.name === p.name)?.toWin ?? [],
      leads: lead ? `${lead.icon} ${lead.title}` : null,
      notes: winners.find((w) => w.name === p.name)?.notes ?? [],
    };
  };
  return { awards: empAwards, employees: base.employees.map(view), managers: base.managers };
}

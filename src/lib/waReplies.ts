// سرعة الرد في قروب الواتساب — قراءة ملف «تصدير الدردشة» وحسبة الردود، بلا واجهة (تنجرّب لوحدها).
// القروب ماشي هكي: حد يبعت صورة قطعة ولا يسأل («وين موجود؟»، «مني عنده هكي؟»)، وكل فرع يرد
// («حي الاندلس لا»، «قادسيه لايوجد»، الوزن، «تم البيع»). لكل طلب في وقت الدوام نشوفوا كل فرع:
// رد في خلال المهلة (3 ساعات افتراضياً) ولا لا، وبعد كم دقيقة — وأول واحد رد من الفرع ينحسبله.

export type WaKind = "txt" | "img" | "vid" | "aud" | "stk" | "doc" | "call" | "sys";
/** at: «YYYY-MM-DDTHH:MM:SS» بتوقيت التليفون (طرابلس). */
export type WaMsg = { at: string; sender: string; kind: WaKind; body: string };
export type WaRole = "staff" | "asker" | "ignore";
/**
 * mgmt: طلباته طلبات إدارة (يوصلوه طلبات الزباين: عمي محمد، بوي، عمي احمد) — تنحسب لوحدها.
 * موظف فرع وعليه mgmt (عمي احمد في الجرابة): من الإدارة — ردوده ما تنحسبش لفرعه ولا تاخذ من الموظفين.
 */
export type WaPerson = { wa_name: string; branch_code: string | null; role: WaRole; mgmt?: boolean; eval_staff_id?: string | null };
/** إدارة قاعد في فرع (عمي احمد في الجرابة): مش موظف — ارقامه ما تأثرش على الفرع ولا الموظفين. */
export const isBoss = (p?: WaPerson | null) => p?.role === "staff" && !!p.mgmt;
/** موظف فرع (ردوده تنحسب لفرعه). */
const isStaff = (p?: WaPerson | null) => p?.role === "staff" && !p.mgmt;
/** الفروع اللي فيها موظفين. */
const branchCodes = (people: WaPerson[]) => [...new Set(people.filter((p) => isStaff(p) && p.branch_code).map((p) => p.branch_code!))].sort();
export type WaSettings = { day_start: number; day_end: number; window_min: number };
export const WA_DEFAULTS: WaSettings = { day_start: 10, day_end: 22, window_min: 180 };

/** الفروع وكيف تتكتب في القروب. */
export const WA_BRANCHES: { code: string; name: string; re: RegExp }[] = [
  { code: "01", name: "حي الأندلس", re: /حي ?الا?ندلس|اندلس|أندلس/ },
  { code: "02", name: "القادسية", re: /قادسي/ },
  { code: "03", name: "الجرابة", re: /جراب/ },
  { code: "05", name: "النوفليين", re: /نوفل/ },
];
export const waBranchName = (code: string | null | undefined) => WA_BRANCHES.find((b) => b.code === code)?.name ?? "—";
const branchesIn = (t: string) => WA_BRANCHES.filter((b) => b.re.test(t)).map((b) => b.code);

/** رد «لقيناها»: وزن (155.56)، «موجود»، «عندي» — والطلب ينقضى. */
const FOUND = /\d+[.,]\d+|\d+ ?(جرام|غرام|g\b)|موجود|عندي|يوجد/;
/** اللي سأل قفّل الطلب: «تم»، «خلاص»، «شكراً»، «لقيتها»… — الفروع اللي ما ردتش تمام. */
const CLOSED = /^(تم|تمام|خلاص|شكر|مشكور|بارك الله|لقيتها|لقيناها|انتهى|وصلت|ok|اوكي|👍)/i;
/** «لا» لوحدها — مش جوّا كلمة («الاندلس»، «الابيض»، «السلام» فيهم «لا» وما يعنوش مش موجود). */
const LA = /(?:^|[^\u0621-\u064A])لا(?:$|[^\u0621-\u064A])/;
const NOT_FOUND = /لا ?يوجد|مفيش|ما ?فيش|عنديش|مش (موجود|في|عند)|غير موجود|مباع|مبيوع|انباع|تم البيع|لأ|لاء/;
const notFound = (t: string) => LA.test(t) || NOT_FOUND.test(t);
/** سؤال/طلب: «وين»، «موجود؟»، «مني عنده»، «في هكي»، علامة استفهام… */
const QUESTION = /وين|موجود[؟?]|هاد[اي] موجود|مني عنده|منو عنده|حد عنده|عنده حاجه|في هكي[؟?]|في زيها|مفيش زيها|شبيه|[؟?]/;

// ===== القراءة =====
/** يشيل علامات الاتجاه المخفية والمسافات الخاصة اللي يحطها الواتساب. */
const clean = (s: string) => s.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, "").replace(/[\u202f\u00a0]/g, " ");
// آيفون: «[30/7/2020, 11:38:54 PM] الاسم: النص»؛ أندرويد: «30/07/2020, 23:38 - الاسم: النص».
const IOS = /^\[(\d{1,2})[/.](\d{1,2})[/.](\d{2,4}),? (\d{1,2}):(\d{2})(?::(\d{2}))? ?([AaPp]\.?[Mm]\.?|ص|م)?\] ([^:]+?): ?(.*)$/;
const ANDROID = /^(\d{1,2})[/.](\d{1,2})[/.](\d{2,4}),? (\d{1,2}):(\d{2})(?::(\d{2}))? ?([AaPp]\.?[Mm]\.?|ص|م)? [-–] ([^:]+?): ?(.*)$/;

function kindOf(body: string): WaKind {
  if (/^(This message was deleted|You deleted this message|تم حذف هذه الرسالة|حذفت هذه الرسالة)\.?$/i.test(body)) return "sys";
  if (/image omitted|صورة محذوفة|<Media omitted>|الوسائط محذوفة|<الوسائط محذوفة>/i.test(body)) return "img";
  if (/video omitted|فيديو محذوف/i.test(body)) return "vid";
  if (/audio omitted|صوت محذوف|مقطع صوتي/i.test(body)) return "aud";
  if (/sticker omitted|ملصق/i.test(body)) return "stk";
  if (/document omitted|\.pdf|مستند/i.test(body)) return "doc";
  if (/missed (voice|video) call|مكالمة/i.test(body)) return "call";
  if (/added|removed|left|joined|changed|end-to-end|created group|created this group|أضاف|غادر|انضم/i.test(body) && body.length < 120) return "sys";
  return "txt";
}

/** يقرا ملف التصدير كامل. ترتيب اليوم/الشهر يتعرف من الملف نفسه (لو فيه رقم أكبر من 12). */
export function parseChat(raw: string): WaMsg[] {
  const lines = clean(raw).split(/\r?\n/);
  type P = { a: number; b: number; y: number; h: number; mi: number; s: number; ap: string; who: string; text: string };
  const parts: P[] = [];
  for (const line of lines) {
    const m = IOS.exec(line) ?? ANDROID.exec(line);
    if (m) {
      const [, a, b, y, h, mi, s, ap, who, text] = m;
      parts.push({ a: +a, b: +b, y: +y < 100 ? 2000 + +y : +y, h: +h, mi: +mi, s: +(s ?? 0), ap: ap ?? "", who: who.trim(), text });
    } else if (parts.length) parts[parts.length - 1].text += `\n${line}`;
  }
  const monthFirst = parts.some((p) => p.b > 12) && !parts.some((p) => p.a > 12);
  const pad = (n: number) => String(n).padStart(2, "0");
  return parts.map((p) => {
    const pm = /^[Pp]|م/.test(p.ap), am = /^[Aa]|ص/.test(p.ap);
    const h = pm ? (p.h % 12) + 12 : am ? p.h % 12 : p.h;
    const [d, mo] = monthFirst ? [p.b, p.a] : [p.a, p.b];
    const body = p.text.trim();
    return { at: `${p.y}-${pad(mo)}-${pad(d)}T${pad(h)}:${pad(p.mi)}:${pad(p.s)}`, sender: p.who.replace(/^~\s*/, "").trim(), kind: kindOf(body), body };
  }).filter((m) => !Number.isNaN(Date.parse(`${m.at}Z`)));
}

/** مفتاح ثابت للرسالة (باش ما تتكررش لو انرفع تصديرين فيهم أيام مشتركة). */
export const waKey = (m: WaMsg) => `${m.at}|${m.sender}|${m.body.slice(0, 80)}`;

/** تخمين فرع كل واحد: الفرع اللي يذكره أكثر في ردوده القصيرة في آخر 4 شهور (5 مرات على الأقل) — يتعدّل من الصفحة. */
export function guessPeople(msgs: WaMsg[]): WaPerson[] {
  const counts = new Map<string, Map<string, number>>();
  const total = new Map<string, number>();
  // آخر 4 شهور بس: الموظفين يتنقّلوا بين الفروع.
  const last = msgs.reduce((x, m) => (m.at > x ? m.at : x), "");
  const since = last ? new Date(toMs(last) - 120 * 86_400_000).toISOString().slice(0, 19) : "";
  for (const m of msgs) {
    if (m.kind === "sys") continue;
    total.set(m.sender, (total.get(m.sender) ?? 0) + 1);
    if (m.at < since || m.kind !== "txt" || m.body.length > 60 || QUESTION.test(m.body)) continue;
    for (const c of branchesIn(m.body)) {
      const mp = counts.get(m.sender) ?? new Map<string, number>();
      mp.set(c, (mp.get(c) ?? 0) + 1);
      counts.set(m.sender, mp);
    }
  }
  return [...total.keys()].map((name) => {
    const best = [...(counts.get(name) ?? new Map()).entries()].sort((a, b) => b[1] - a[1])[0];
    return best && best[1] >= 5 ? { wa_name: name, branch_code: best[0], role: "staff" as WaRole } : { wa_name: name, branch_code: null, role: "asker" as WaRole };
  });
}

// ===== الحسبة =====
const toMs = (at: string) => Date.parse(`${at}Z`);
const hourOf = (at: string) => Number(at.slice(11, 13));

export type WaRequest = {
  at: string; asker: string; body: string; kind: WaKind;
  /** من الإدارة (اللي يوصلوه طلبات الزباين). */
  mgmt: boolean;
  /** بعد كم دقيقة فرع لقاها («موجود» ولا الوزن) — اللي ما ردوش قبلها ما ينحسبش عليهم. */
  foundMin: number | null;
  /** بعد كم دقيقة اللي سأل قفّله («تم»، «خلاص»، «شكراً»). */
  closedMin: number | null;
  /** الفروع المطلوب منها ترد (كل الفروع إلا فرع اللي سأل). */
  expected: string[];
  /** الفرع ← أول رد من موظفينه: بعد كم دقيقة، مين، شن قال، ونوع الرد. */
  answers: Record<string, WaAnswer>;
  /** الفرع ← رد الإدارة اللي قاعدة فيه (عمي احمد في الجرابة) لو رد هو قبل الموظفين: الطلب ما ينحسبش على الفرع لا له ولا عليه. */
  bossAnswers?: Record<string, WaAnswer>;
  /** الوقت اللي سأل قفّله فيه (لو قفّله). */
  closedBy?: string;
};
/** نوع الرد: موجود (ولا الوزن) / انباع / مش موجود / رد ثاني. */
export type WaVerdict = "found" | "sold" | "no" | "other";
export type WaAnswer = { min: number; by: string; text: string; at: string; verdict: WaVerdict };
export const VERDICT_LABEL: Record<WaVerdict, string> = { found: "موجود", sold: "انباع", no: "مش موجود", other: "رد" };
const SOLD = /انباع|انبا+ع|مباع|مبيوع|تم البيع|بيعت/;
export function verdictOf(t: string): WaVerdict {
  if (SOLD.test(t)) return "sold";
  if (FOUND.test(t) && !notFound(t)) return "found";
  if (notFound(t)) return "no";
  return "other";
}
/** اللي يطلبوا (الإدارة وغيرهم): كم طلب، كم لقوه، كم ما حد رد عليه، ومتوسط أول رد. */
export type WaAskerStat = { name: string; mgmt: boolean; code: string | null; requests: number; found: number; sold: number; none: number; closed: number; firstMedian: number | null; fullPct: number };
export type WaStat = { asked: number; replied: number; pct: number; median: number | null; under10: number; missed: number };
export type WaBranchStat = WaStat & { code: string; mgmt: WaStat };
export type WaPersonStat = { name: string; code: string | null; staffId: string | null; replies: number; median: number | null; under10: number; found: number; no: number; sold: number };
export type WaResult = {
  requests: WaRequest[]; branches: WaBranchStat[]; people: WaPersonStat[]; askers: WaAskerStat[]; outside: number;
  /** ردود الإدارة القاعدة في فرع (عمي احمد) — لوحدها، ما تدخلش في الفروع ولا الموظفين. */
  bosses: WaPersonStat[];
};
/** كل الردود على الطلب: الموظفين والإدارة. */
export const allAnswers = (r: WaRequest) => [...Object.values(r.answers), ...Object.values(r.bossAnswers ?? {})];

const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/**
 * الطلبات (صورة/فيديو قطعة ولا سؤال — اللي يبعتهم ورا بعض في 5 دقايق طلب واحد) في وقت الدوام، ولكل طلب:
 * كل فرع رد ولا لا في المهلة. الرد: رسالة من موظف فرع (مش سؤال) فيها اسم الفرع، ولا رسالة قصيرة من موظف
 * تنحسب لفرعه («لا»، «انباع»، الوزن). ردود الموظف على طلب جاء من فرعه ما تنحسبش.
 */
export function computeReplies(msgs: WaMsg[], people: WaPerson[], s: WaSettings = WA_DEFAULTS, from?: string, to?: string): WaResult {
  const who = new Map(people.map((p) => [p.wa_name, p]));
  const codes = branchCodes(people);
  const all = msgs.filter((m) => m.kind !== "sys" && who.get(m.sender)?.role !== "ignore").sort((a, b) => a.at.localeCompare(b.at));
  const inRange = (at: string) => (!from || at >= from) && (!to || at < `${to}T99`);
  const win = s.window_min * 60_000;

  const reqs: (WaRequest & { last: number; i: number })[] = [];
  let outside = 0;
  all.forEach((m, i) => {
    if (!inRange(m.at)) return;
    const isReq = m.kind === "img" || m.kind === "vid" || (m.kind === "txt" && QUESTION.test(m.body));
    if (!isReq) return;
    const prev = reqs[reqs.length - 1];
    if (prev && prev.asker === m.sender && toMs(m.at) - prev.last < 5 * 60_000) { prev.last = toMs(m.at); prev.i = i; return; }
    const h = hourOf(m.at);
    if (h < s.day_start || h >= s.day_end) { outside++; return; }
    const own = who.get(m.sender)?.branch_code ?? null;
    reqs.push({ at: m.at, asker: m.sender, body: m.body, kind: m.kind, mgmt: !!who.get(m.sender)?.mgmt, foundMin: null, closedMin: null,
      expected: codes.filter((c) => c !== own), answers: {}, last: toMs(m.at), i });
  });

  // كل رد ينحسب لأحدث طلب مفتوح (في المهلة) لسه ما رد عليه الفرع هذا — مش لكل الطلبات اللي قبله.
  const firstReq = reqs.length ? reqs[0].i : all.length;
  for (let j = firstReq + 1; j < all.length; j++) {
    const m = all[j];
    if (m.kind !== "txt") continue;
    // اللي سأل كتب «تم»/«خلاص»/«شكراً»: يقفّل آخر طلب مفتوح ليه.
    if (m.body.length <= 40 && CLOSED.test(m.body.trim())) {
      const t0 = toMs(m.at);
      const r = [...reqs].reverse().find((x) => x.i < j && x.asker === m.sender && t0 - x.last <= win && x.closedMin == null);
      if (r) { r.closedMin = Math.max(0, Math.round((t0 - r.last) / 60_000)); r.closedBy = m.body.trim(); continue; }
    }
    const p = who.get(m.sender);
    if (p?.role !== "staff") continue;
    const named = branchesIn(m.body);
    if (QUESTION.test(m.body) && !named.length) continue;
    // الرد ينحسب لفرع الموظف بس: لو كتب اسم فرع ثاني («النوفليين هادي» = القطعة متاع النوفليين) مش رد منهم.
    if (!p.branch_code || (named.length && !named.includes(p.branch_code)) || (!named.length && m.body.length > 40)) continue;
    const bs = [p.branch_code];
    const t = toMs(m.at);
    const verdict = verdictOf(m.body);
    const found = verdict === "found";
    const boss = isBoss(p);
    for (const code of bs) {
      const r = [...reqs].reverse().find((x) => x.i < j && t - x.last <= win && x.asker !== m.sender && x.expected.includes(code) && !x.answers[code]
        && (!boss || !x.bossAnswers?.[code]));
      if (!r) continue;
      const min = Math.max(0, Math.round((t - r.last) / 60_000));
      const a = { min, by: m.sender, text: m.body, at: m.at, verdict };
      // الإدارة: ردها لوحده (لو لقاها الموضوع تم، لكن ما ينحسبش رد للفرع).
      if (boss) r.bossAnswers = { ...r.bossAnswers, [code]: a };
      else r.answers[code] = a;
      if (found && r.foundMin == null) r.foundMin = min;
    }
  }
  return waStats(reqs.map(({ last: _l, i: _i, ...r }) => r), people, outside);
}

/** الأرقام (الفروع، الموظفين، اللي يطلبوا) من قائمة طلبات — لفترة، ولا لكل الوقت (طلبات كل الشهور مع بعض). */
export function waStats(reqs: WaRequest[], people: WaPerson[], outside = 0): WaResult {
  const who = new Map(people.map((p) => [p.wa_name, p]));
  const codes = branchCodes(people);
  /**
   * الفرع مطلوب منه الرد: إلا لو الموضوع تم — فرع ثاني لقاها، ولا اللي سأل قفّله — ساعتها اللي ما ردش تمام.
   * ولو الإدارة القاعدة فيه ردت (عمي احمد) والموظفين لا: ما ينحسبش عليه لا له ولا عليه.
   */
  const counts = (r: WaRequest, code: string) => r.expected.includes(code)
    && (!!r.answers[code] || (!r.bossAnswers?.[code] && r.foundMin == null && r.closedMin == null));
  const statOf = (rs: WaRequest[], code: string): WaStat => {
    const asked = rs.filter((r) => counts(r, code));
    const mins = asked.map((r) => r.answers[code]?.min).filter((x): x is number => x != null);
    return {
      asked: asked.length, replied: mins.length, missed: asked.length - mins.length,
      pct: asked.length ? Math.round((mins.length / asked.length) * 100) : 0,
      median: median(mins), under10: mins.length ? Math.round((mins.filter((x) => x <= 10).length / mins.length) * 100) : 0,
    };
  };

  const branches: WaBranchStat[] = codes.map((code) => ({ code, ...statOf(reqs, code), mgmt: statOf(reqs.filter((r) => r.mgmt), code) }));
  const per = new Map<string, WaAnswer[]>();
  for (const r of reqs) for (const a of allAnswers(r)) per.set(a.by, [...(per.get(a.by) ?? []), a]);
  const statFor = (p: WaPerson): WaPersonStat => {
    const as = per.get(p.wa_name) ?? [];
    const xs = as.map((a) => a.min);
    return { name: p.wa_name, code: p.branch_code, staffId: p.eval_staff_id ?? null, replies: xs.length, median: median(xs),
      under10: xs.length ? Math.round((xs.filter((x) => x <= 10).length / xs.length) * 100) : 0,
      found: as.filter((a) => a.verdict === "found").length, no: as.filter((a) => a.verdict === "no").length, sold: as.filter((a) => a.verdict === "sold").length };
  };
  const peopleStats = people.filter(isStaff).map(statFor).sort((a, b) => b.replies - a.replies);
  const bosses = people.filter(isBoss).map(statFor);
  const byAsker = new Map<string, WaRequest[]>();
  for (const r of reqs) byAsker.set(r.asker, [...(byAsker.get(r.asker) ?? []), r]);
  const askers: WaAskerStat[] = [...byAsker.entries()].map(([name, rs]) => {
    // من جهة اللي طلب: رد الإدارة (عمي احمد) رد برضو.
    const firsts = rs.map((r) => Math.min(...allAnswers(r).map((a) => a.min))).filter(Number.isFinite);
    const full = rs.filter((r) => r.foundMin != null || r.closedMin != null || r.expected.every((c) => r.answers[c] || r.bossAnswers?.[c])).length;
    return {
      name, mgmt: rs.some((r) => r.mgmt), code: who.get(name)?.branch_code ?? null, requests: rs.length,
      found: rs.filter((r) => allAnswers(r).some((a) => a.verdict === "found")).length,
      sold: rs.filter((r) => allAnswers(r).some((a) => a.verdict === "sold")).length,
      none: rs.filter((r) => !allAnswers(r).length).length,
      closed: rs.filter((r) => r.closedMin != null).length,
      firstMedian: median(firsts), fullPct: Math.round((full / rs.length) * 100),
    };
  }).sort((a, b) => Number(b.mgmt) - Number(a.mgmt) || b.requests - a.requests);
  return { requests: reqs, branches, people: peopleStats, askers, outside, bosses };
}

// ===== كل الوقت: كل شهر لوحده، وكل واحد مقارنة بعادته (باش ما نظلموش حد على شهر واحد) =====
const lastDay = (ym: string) => new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0)).toISOString().slice(0, 10);
const plusDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** أيام فيها طلبات (الشهر الناقص — أول التصدير ولا الشهر الجاري — يتقاس على قد أيامه). */
export const waDays = (r: WaResult) => new Set(r.requests.map((x) => x.at.slice(0, 10))).size;

/** شهر من البيانات: حسبته (نفس حسبة الشهر في الصفحة بالظبط)، كم يوم فيه طلبات، ومين بعت رسايل فيه (كان موجود). */
/**
 * الملف كامل للفترة؟ لازم فيه رسايل في 90% من الأيام اللي فاتت منها (لين أمس) — ملف يومين من الشهر ما ينحسبش على
 * الفرع كأنه الشهر كله (المالك، 30 ديسمبر 2026). day = أيام الرسايل (YYYY-MM-DD).
 */
export const WA_MIN_COVER = 0.9;
export function waCover(msgDays: Iterable<string>, from: string, to: string, today: string): { have: number; need: number; complete: boolean } {
  const day = (s: string) => Date.parse(`${s}T00:00:00Z`) / 86400_000;
  const end = to < today ? day(to) : day(today) - 1;
  const need = Math.max(0, end - day(from) + 1);
  const have = new Set([...msgDays].filter((d) => day(d) >= day(from) && day(d) <= end)).size;
  return { have, need, complete: need > 0 && have / need >= WA_MIN_COVER };
}

export type WaMonth = { mon: string; days: number; result: WaResult; active: Set<string> };

/** كل شهر في الرسايل لوحده — الشهور اللي ما فيهاش طلبات تطيح. */
export function waMonths(msgs: WaMsg[], people: WaPerson[], s: WaSettings = WA_DEFAULTS): WaMonth[] {
  const sorted = [...msgs].sort((a, b) => a.at.localeCompare(b.at));
  return [...new Set(sorted.map((m) => m.at.slice(0, 7)))].map((mon) => {
    const from = `${mon}-01`, to = lastDay(mon), end = plusDays(to, 2);
    // يومين زيادة بعد الشهر: ردود على طلبات آخر يوم (زي الصفحة).
    const slice = sorted.filter((m) => m.at >= from && m.at < end);
    const result = computeReplies(slice, people, s, from, to);
    const active = new Set(slice.filter((m) => m.at.slice(0, 7) === mon && m.kind !== "sys").map((m) => m.sender));
    return { mon, days: waDays(result), result, active };
  }).filter((m) => m.days > 0);
}

/** كل الشهور مع بعض (لجدول «كل الوقت»). */
export const waAllTime = (months: WaMonth[], people: WaPerson[]) =>
  waStats(months.flatMap((m) => m.result.requests), people, months.reduce((a, m) => a + m.result.outside, 0));

/** أرقام واحد في فترة: طلباته وردوده. */
export type WaNums = {
  req: number; reqFound: number; reqNone: number; reqFull: number | null; reqFirst: number | null;
  rep: number; med: number | null; u10: number; found: number; no: number; sold: number;
  /** من ردود فرعه (أول واحد رد من الفرع) كم منها هو — لو الفرع فيه ناس أكثر تنقص طبيعي. */
  share: number | null;
};
/** عادته: من الشهور اللي قبل الفترة اللي كان فيها في القروب — على قد أيام الفترة. */
export type WaUsual = { rep: number; req: number; share: number | null; perMonth: number; perMonthReq: number; months: number };
export type WaMonthNums = { mon: string; active: boolean; days: number } & WaNums;
export type WaRow = {
  name: string; code: string | null; staff: boolean; mgmt: boolean; staffId: string | null;
  /** إدارة قاعد في فرع (عمي احمد): يبان مع الإدارة، وردوده لوحدها. */
  boss: boolean;
  /** بعت حتى رسالة في الفترة؟ (لا = غايب/إجازة غالباً) — null لو ما نعرفوش. */
  here: boolean | null;
  now: WaNums; usual: WaUsual | null; months: WaMonthNums[];
};

function numsOf(r: WaResult, name: string, code: string | null): WaNums {
  const p = r.people.find((x) => x.name === name) ?? r.bosses.find((x) => x.name === name), a = r.askers.find((x) => x.name === name);
  const br = code ? r.branches.find((b) => b.code === code) : undefined;
  return {
    req: a?.requests ?? 0, reqFound: a?.found ?? 0, reqNone: a?.none ?? 0, reqFull: a ? a.fullPct : null, reqFirst: a?.firstMedian ?? null,
    rep: p?.replies ?? 0, med: p?.median ?? null, u10: p?.under10 ?? 0, found: p?.found ?? 0, no: p?.no ?? 0, sold: p?.sold ?? 0,
    share: p && br?.replied ? Math.round((p.replies / br.replied) * 100) : null,
  };
}

/**
 * جدول واحد للكل: موظفين الفروع (ردودهم وطلباتهم) واللي يطلبوا، ولكل واحد «عادته» — كم يرد في العادة على قد أيام
 * الفترة، من الشهور اللي قبلها (اللي كان فيها في القروب بس: الإجازة والشهور قبل ما يجي ما تنحسبش). before: «YYYY-MM».
 */
export function waRows(cur: WaResult, months: WaMonth[], people: WaPerson[], before: string, activeNow?: Set<string>): WaRow[] {
  const curDays = waDays(cur);
  const full = months.map((m) => m.days).filter((d) => d >= 15).sort((a, b) => a - b);
  const typical = full.length ? full[Math.floor(full.length / 2)] : 26;
  const who = new Map(people.map((p) => [p.wa_name, p]));
  const names = [...new Set([...people.filter((p) => p.role === "staff").map((p) => p.wa_name), ...cur.askers.map((a) => a.name)])];
  return names.map((name) => {
    const p = who.get(name);
    const boss = isBoss(p);
    // الإدارة: ما عندهاش «حصة من الفرع» (ردودها مش من ردود الفرع).
    const code = isStaff(p) ? p!.branch_code : null;
    const series = months.map((m) => ({ mon: m.mon, active: m.active.has(name), days: m.days, ...numsOf(m.result, name, code) }));
    const prior = series.filter((m) => m.mon < before && m.active);
    const days = prior.reduce((a, m) => a + m.days, 0);
    let usual: WaUsual | null = null;
    if (days >= 15) {
      const rep = prior.reduce((a, m) => a + m.rep, 0), req = prior.reduce((a, m) => a + m.req, 0);
      const br = prior.reduce((a, m) => a + (months.find((x) => x.mon === m.mon)!.result.branches.find((b) => b.code === code)?.replied ?? 0), 0);
      usual = { rep: (rep / days) * curDays, req: (req / days) * curDays, share: code && br ? Math.round((rep / br) * 100) : null,
        perMonth: (rep / days) * typical, perMonthReq: (req / days) * typical, months: prior.length };
    }
    return { name, code: boss ? p!.branch_code : code, staff: isStaff(p), boss, mgmt: !!p?.mgmt || !!cur.askers.find((a) => a.name === name)?.mgmt,
      staffId: p?.eval_staff_id ?? null, here: activeNow ? activeNow.has(name) : null, now: numsOf(cur, name, code), usual, months: series };
  });
}

/** الفرق على عادته بالنسبة (−69 = أقل بـ 69%) — null لو ما عندهش عادة ولا عادته صغيرة (أقل من 3). */
export const vsUsual = (now: number, usual: number | null | undefined) => (usual == null || usual < 3 ? null : Math.round((now / usual - 1) * 100));

/** «13 د» / «1.5 س». */
export const fmtMin = (m: number | null | undefined) => (m == null ? "—" : m < 90 ? `${Math.round(m)} د` : `${(m / 60).toFixed(1)} س`);
/** مستوى الفرع: نسبة الرد ومتوسط الوقت. */
export const waLevel = (b: { pct: number; median: number | null; asked: number }) =>
  b.asked < 5 ? "none" : b.pct >= 70 && (b.median ?? 99) <= 15 ? "ok" : b.pct >= 50 ? "amber" : "red";

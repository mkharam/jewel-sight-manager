// الحضور والغياب من أجهزة البصمة: كل فرع يصدّر «إجمالي بطاقة الوقت» (Excel) من جهازه، والإدارة ترفعه هنا.
// كل جهاز يصدّر بشكل شوية مختلف (أعمدة زايدة ولا ناقصة، والحالة بالإنجليزي ولا بالعربي، وبعضهم «زمني مرن»
// بلا دوام)، فما ناخذوش حالة الجهاز: ناخذوا البصمات نفسها («سجل الحضور») ونحسبوا الدوام بقواعدنا.
// والأهم: موظفين واجد ما يبصموش، فاليوم اللي ما فيهش بصمة لكن فيه فواتير باسم الموظف في أمارسوفت
// = «حضر بلا بصمة» مش غياب.
import { unzipSync } from "fflate";
import { normalizeAr } from "@/lib/arabic-search";

// ───────────── قراءة ملف Excel (xlsx) بلا مكتبة: zip فيه XML ─────────────

const colIndex = (ref: string) => {
  const letters = ref.replace(/\d+/g, "");
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
};

/** رقم Excel (أيام من 1899-12-30) ← YYYY-MM-DD. */
const serialDate = (v: number) => new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000).toISOString().slice(0, 10);

/** أول ورقة في ملف xlsx كصفوف نصوص (الخلية الفاضية ""). */
export function readXlsx(bytes: Uint8Array): string[][] {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, { filter: (f) => f.name === "xl/sharedStrings.xml" || /^xl\/worksheets\/sheet\d+\.xml$/.test(f.name) });
  } catch {
    throw new Error("الملف مش Excel (xlsx) — صدّره من الجهاز «إجمالي بطاقة الوقت» بصيغة Excel");
  }
  const sheetName = Object.keys(files).filter((n) => n.startsWith("xl/worksheets/")).sort()[0];
  if (!sheetName) throw new Error("ما لقيتش ورقة جوّا ملف الـ Excel");
  const dec = new TextDecoder();
  const parse = (s: string) => new DOMParser().parseFromString(s, "application/xml");
  const shared: string[] = [];
  if (files["xl/sharedStrings.xml"]) {
    const doc = parse(dec.decode(files["xl/sharedStrings.xml"]));
    for (const si of Array.from(doc.getElementsByTagName("si"))) {
      shared.push(Array.from(si.getElementsByTagName("t")).map((t) => t.textContent ?? "").join(""));
    }
  }
  const doc = parse(dec.decode(files[sheetName]));
  const rows: string[][] = [];
  for (const row of Array.from(doc.getElementsByTagName("row"))) {
    const out: string[] = [];
    for (const c of Array.from(row.getElementsByTagName("c"))) {
      const i = colIndex(c.getAttribute("r") ?? "A");
      const t = c.getAttribute("t");
      const v = c.getElementsByTagName("v")[0]?.textContent ?? "";
      let val: string;
      if (t === "s") val = shared[Number(v)] ?? "";
      else if (t === "inlineStr") val = Array.from(c.getElementsByTagName("t")).map((x) => x.textContent ?? "").join("");
      else val = v;
      while (out.length < i) out.push("");
      out[i] = val;
    }
    rows.push(out);
  }
  return rows;
}

// ───────────── «إجمالي بطاقة الوقت» ← موظفين وأيام ─────────────

export type CardDay = { day: string; punches: string[]; status: string };
export type CardPerson = { deviceName: string; deviceId: string | null; dept: string; days: CardDay[] };
export type Timecard = { exportedAt: string | null; from: string | null; to: string | null; people: CardPerson[] };

const hhmm = (t: string) => { const [h, m] = t.split(":"); return `${h.padStart(2, "0")}:${m}`; };
export const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
export const fromMin = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** البصمات من «سجل الحضور»: «12:16-21:36»، «12:16-لا شيء»، «-». بصمتين ورا بعض في دقيقتين = وحدة. */
export function punchesOf(rec: string): string[] {
  const ts = (rec.match(/\b\d{1,2}:\d{2}\b/g) ?? []).map(hhmm).sort();
  return ts.filter((t, i) => i === 0 || toMin(t) - toMin(ts[i - 1]) > 2);
}

/** «الاسم الأول:أمحمد / اسم العائلة:نشوان/ بطاقة الهوية:3 القسم:مخرم النوفليين». */
export function parsePersonLine(line: string): Omit<CardPerson, "days"> {
  const s = line.replace(/\s+/g, " ");
  const part = (key: string, next: string[]) => {
    const i = s.indexOf(key);
    if (i < 0) return "";
    const rest = s.slice(i + key.length);
    const ends = next.map((n) => rest.indexOf(n)).filter((x) => x >= 0);
    return (ends.length ? rest.slice(0, Math.min(...ends)) : rest).replace(/^[\s:]+|[\s/:]+$/g, "").trim();
  };
  const first = part("الاسم الأول", ["اسم العائلة", "بطاقة الهوية", "القسم"]);
  const last = part("اسم العائلة", ["بطاقة الهوية", "القسم"]);
  const id = part("بطاقة الهوية", ["القسم"]).match(/\d+/)?.[0] ?? null;
  const dept = part("القسم", []).replace(/^All Departments\//i, "");
  return { deviceName: `${first} ${last}`.replace(/\s+/g, " ").trim(), deviceId: id, dept };
}

export function parseTimecard(rows: string[][]): Timecard {
  const card: Timecard = { exportedAt: null, from: null, to: null, people: [] };
  let cur: CardPerson | null = null;
  let iRec = -1, iStatus = -1;
  for (const r of rows) {
    const a = (r[0] ?? "").trim();
    if (!a) continue;
    const exp = a.match(/وقت التصدير:\s*(\d{4}-\d{2}-\d{2})\s+(\d{1,2}:\d{2})/);
    if (exp) { card.exportedAt = `${exp[1]}T${hhmm(exp[2])}`; continue; }
    const per = a.match(/الفترة الزمنية:\s*(\d{4}-\d{2}-\d{2})\s*-\s*(\d{4}-\d{2}-\d{2})/);
    if (per) { card.from = per[1]; card.to = per[2]; continue; }
    if (a.startsWith("الاسم الأول")) { cur = { ...parsePersonLine(a), days: [] }; card.people.push(cur); iRec = -1; continue; }
    if (a === "التاريخ") { iRec = r.indexOf("سجل الحضور"); iStatus = r.indexOf("حالة الحضور"); continue; }
    if (!cur || iRec < 0) continue;
    const day = /^\d{4}-\d{2}-\d{2}$/.test(a) ? a : /^\d{5}(\.\d+)?$/.test(a) ? serialDate(Number(a)) : null;
    if (!day) continue;
    cur.days.push({ day, punches: punchesOf(r[iRec] ?? ""), status: iStatus >= 0 ? (r[iStatus] ?? "").trim() : "" });
  }
  if (!card.people.length) throw new Error("ما لقيتش موظفين في الملف — لازم يكون «إجمالي بطاقة الوقت - الحساب حسب الشخص»");
  return card;
}

// ───────────── الفرع والبائع في أمارسوفت ─────────────

export type BranchRef = { code: string; name: string };
/** أسماء أقسام في الأجهزة تختلف عن اسم الفرع. */
const DEPT_ALIASES: [RegExp, string][] = [[/بن عاشور/, "القادسيه"]];

/** الفرع من «القسم» في الجهاز، وإلا من اسم الملف. */
export function guessBranch(dept: string, fileName: string, branches: BranchRef[]): string | null {
  const find = (text: string) => {
    let t = normalizeAr(text);
    for (const [re, to] of DEPT_ALIASES) if (re.test(text)) t += ` ${to}`;
    const hits = branches.filter((b) => {
      const short = normalizeAr((b.name.split(" - ")[1] ?? b.name).replace(/^حي\s+/, ""));
      return short && t.includes(short);
    });
    return hits.length === 1 ? hits[0].code : null;
  };
  return find(dept) ?? find(fileName.replace(/[_-]+/g, " "));
}

const LAT: Record<string, string> = {
  ب: "B", ت: "T", ث: "T", ج: "G", ح: "H", خ: "K", د: "D", ذ: "D", ر: "R", ز: "Z", س: "S", ش: "S", ص: "S", ض: "D",
  ط: "T", ظ: "Z", غ: "G", ف: "F", ق: "G", ك: "K", ل: "L", م: "M", ن: "N", ه: "H", ة: "H",
};
const squeeze = (s: string) => s.replace(/(.)\1+/g, "$1");
/** هيكل الاسم بالحروف الساكنة باش «عبد المهيمن» يلقى «MOHAIMEN» و«سراج» يلقى «SIRAG». */
export function skeleton(name: string): string {
  if (/[a-z]/i.test(name)) {
    return squeeze(name.toUpperCase().replace(/[^A-Z]/g, "").replace(/KH/g, "K").replace(/SH/g, "S").replace(/TH/g, "T")
      .replace(/DH/g, "D").replace(/[JQ]/g, "G").replace(/C/g, "K").replace(/[AEIOUWY]/g, ""));
  }
  return squeeze([...normalizeAr(name)].map((c) => LAT[c] ?? "").join(""));
}

export type SellerRef = { branch_code: string; sman: string; name: string; shared?: boolean };

/** بائع أمارسوفت اللي يطابق اسم البصمة في نفس الفرع — لو واحد بس يطابق. */
export function guessSeller(deviceName: string, branch: string | null, sellers: SellerRef[]): string | null {
  if (!branch) return null;
  const cands = sellers.filter((s) => s.branch_code === branch && !s.shared);
  const n = normalizeAr(deviceName);
  const first = n.split(" ")[0];
  // عربي: نفس الاسم كامل، ولا الاسم الأول نفسه.
  let hits = cands.filter((s) => !/[a-z]/i.test(s.name) && (normalizeAr(s.name) === n || n.startsWith(`${normalizeAr(s.name)} `) || normalizeAr(s.name).split(" ")[0] === first));
  if (hits.length !== 1) {
    // إنجليزي: هيكل الحروف (MOHAIMEN ↔ عبد المهيمن).
    const sk = skeleton(deviceName);
    hits = cands.filter((s) => /[a-z]/i.test(s.name) && skeleton(s.name).length >= 2 && sk.includes(skeleton(s.name)));
  }
  return hits.length === 1 ? `${hits[0].branch_code}|${hits[0].sman}` : null;
}

// ───────────── الحسبة ─────────────

export type AttSettings = {
  shift_start: string; shift_end: string; grace_min: number;
  /** يوم الراحة: 0 الأحد … 5 الجمعة. */
  off_dow: number;
  /** الخصم بالدينار: كل مرة تأخير، خروج بدري، بصمة ناقصة (ولا ما بصمش)، وغياب (0 = يوم من المرتب لو المرتب محطوط). */
  late_fee: number; early_fee: number; miss_fee: number; absent_fee: number;
  /** أيام الشغل في الشهر (لحسبة اليوم من المرتب). */
  work_days: number;
};
export const DEFAULT_SETTINGS: AttSettings = {
  shift_start: "11:30", shift_end: "22:00", grace_min: 15, off_dow: 5, late_fee: 0, early_fee: 0, miss_fee: 0, absent_fee: 0, work_days: 26,
};

export type AdjKind = "excused" | "leave" | "sick" | "off" | "deduct" | "note";
export const ADJ_LABEL: Record<AdjKind, string> = {
  excused: "بعذر", leave: "إجازة", sick: "مرضية", off: "عطلة", deduct: "خصم", note: "ملاحظة",
};
export type Adjust = { id?: number; person_id: string; day: string; kind: AdjKind; amount: number | null; note: string | null };

export type AttPerson = {
  id: string; branch_code: string; device_name: string; name: string; seller: string | null;
  salary: number | null; shift_start: string | null; shift_end: string | null; active: boolean;
};
export type AttDay = { person_id: string; day: string; punches: string[]; partial: boolean };

export type DayKind = "ok" | "nopunch" | "absent" | "off" | "leave" | "open";
export const DAY_LABEL: Record<DayKind, string> = {
  ok: "حضر", nopunch: "حضر بلا بصمة", absent: "غياب", off: "راحة", leave: "إجازة", open: "اليوم لسه",
};
export type DayResult = {
  day: string; dow: number; kind: DayKind; punches: string[];
  inT: string | null; outT: string | null;
  /** دقايق التأخير والخروج البدري (من أول الدوام/آخره). */
  late: number; early: number;
  /** بصمة ناقصة: الدخول ولا الخروج. */
  missing: "in" | "out" | null;
  /** دقايق الشغل لو فيه دخول وخروج. */
  worked: number | null;
  sales: number; adj: Adjust[]; excused: boolean;
  /** خدم في يوم الراحة (بصم ولا باع). */
  workedOff: boolean;
  /** الخصم الأوتوماتيكي لليوم + الخصم اليدوي. */
  fee: number; manual: number;
};

const dowOf = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay();

export function dayResult(p: Pick<AttPerson, "salary" | "shift_start" | "shift_end">, d: AttDay | { day: string; punches: string[]; partial: boolean },
  s: AttSettings, sales: number, adj: Adjust[]): DayResult {
  const start = toMin(p.shift_start ?? s.shift_start), end = toMin(p.shift_end ?? s.shift_end);
  const dow = dowOf(d.day);
  const has = (k: AdjKind) => adj.some((a) => a.kind === k);
  const manual = adj.filter((a) => a.kind === "deduct").reduce((x, a) => x + Number(a.amount ?? 0), 0);
  const r: DayResult = {
    day: d.day, dow, kind: "ok", punches: d.punches, inT: null, outT: null, late: 0, early: 0, missing: null, worked: null,
    sales, adj, excused: has("excused"), fee: 0, manual, workedOff: false,
  };
  if (has("leave") || has("sick") || has("off")) { r.kind = "leave"; return r; }
  if (dow === s.off_dow) {
    r.kind = "off";
    r.workedOff = d.punches.length > 0 || sales > 0;
    if (d.punches.length >= 2) { r.inT = d.punches[0]; r.outT = d.punches[d.punches.length - 1]; r.worked = toMin(r.outT) - toMin(r.inT); }
    return r;
  }
  if (!d.punches.length) {
    r.kind = sales > 0 ? "nopunch" : d.partial ? "open" : "absent";
  } else if (d.punches.length === 1) {
    const t = d.punches[0];
    // بصمة وحدة: قبل نص الدوام = دخول، بعده = خروج.
    if (toMin(t) < (start + end) / 2) { r.inT = t; if (!d.partial) r.missing = "out"; } else { r.outT = t; r.missing = "in"; }
  } else {
    r.inT = d.punches[0]; r.outT = d.punches[d.punches.length - 1];
    r.worked = toMin(r.outT) - toMin(r.inT);
  }
  if (r.inT && toMin(r.inT) - start > s.grace_min) r.late = toMin(r.inT) - start;
  if (r.outT && !d.partial && end - toMin(r.outT) > s.grace_min) r.early = end - toMin(r.outT);
  if (!r.excused) {
    const dayPay = s.absent_fee > 0 ? s.absent_fee : p.salary ? p.salary / Math.max(1, s.work_days) : 0;
    r.fee = (r.late ? s.late_fee : 0) + (r.early ? s.early_fee : 0) + (r.missing || r.kind === "nopunch" ? s.miss_fee : 0) + (r.kind === "absent" ? dayPay : 0);
  }
  return r;
}

export type PersonMonth = {
  person: AttPerson; days: DayResult[];
  /** أيام الشغل (بلا الراحة والإجازات واليوم اللي لسه). */
  work: number; present: number; nopunch: number; absent: number; leave: number; excused: number;
  late: number; lateMin: number; early: number; missing: number;
  /** أيام خدم فيها في يوم الراحة. */
  offWorked: number;
  /** ساعات الشغل من الأيام اللي فيها دخول وخروج. */
  hours: number;
  /** نسبة الأيام اللي بصم فيها من أيام الشغل. */
  punchPct: number | null;
  fee: number; manual: number; total: number;
};

export function personMonth(person: AttPerson, days: AttDay[], s: AttSettings, salesByDay: Map<string, number>, adjs: Adjust[]): PersonMonth {
  const byDay = new Map<string, Adjust[]>();
  for (const a of adjs) byDay.set(a.day, [...(byDay.get(a.day) ?? []), a]);
  // أيام فيها تعديل (إجازة، خصم) حتى لو الجهاز ما صدّرهاش.
  const all = new Map(days.map((d) => [d.day, d]));
  for (const day of byDay.keys()) if (!all.has(day)) all.set(day, { person_id: person.id, day, punches: [], partial: true });
  const res = [...all.values()].sort((a, b) => a.day.localeCompare(b.day))
    .map((d) => dayResult(person, d, s, salesByDay.get(d.day) ?? 0, byDay.get(d.day) ?? []));
  const count = (f: (r: DayResult) => boolean) => res.filter(f).length;
  const work = count((r) => r.kind === "ok" || r.kind === "nopunch" || r.kind === "absent");
  const punched = count((r) => r.kind === "ok");
  const fee = res.reduce((a, r) => a + r.fee, 0), manual = res.reduce((a, r) => a + r.manual, 0);
  return {
    person, days: res, work, present: punched, nopunch: count((r) => r.kind === "nopunch"), absent: count((r) => r.kind === "absent" && !r.excused),
    leave: count((r) => r.kind === "leave"), excused: count((r) => r.excused && (r.kind === "absent" || !!r.late || !!r.early || !!r.missing)),
    late: count((r) => !!r.late && !r.excused), lateMin: res.reduce((a, r) => a + (r.excused ? 0 : r.late), 0),
    early: count((r) => !!r.early && !r.excused), missing: count((r) => !!r.missing && !r.excused), offWorked: count((r) => r.workedOff),
    hours: res.reduce((a, r) => a + (r.worked ?? 0), 0) / 60,
    punchPct: work ? Math.round((punched / work) * 100) : null,
    fee: Math.round(fee * 100) / 100, manual, total: Math.round((fee + manual) * 100) / 100,
  };
}

/** ما يبصمش: أقل من نص أيام الشغل فيها بصمة. */
export const notPunching = (m: PersonMonth) => m.work >= 5 && (m.punchPct ?? 0) < 50;

// ───────────── كشف المرتبات (زي ملف «اجور ومرتبات الموظفين») ─────────────
// الصافي = المرتب − خصم الغياب − خصم التأخير − باقي الخصم (خروج بدري، بصمة ناقصة، يدوي) + الإضافي − الاستقطاعات − السلفة.
// اللي ما يبصمش (notPunching): غيابه مش مأكد، فما ينخصمش آلي — الإدارة تحط خصم يدوي لو تبي.

export type PayEntry = { extra: number; deduct: number; advance: number; note: string | null };
export type PayRow = {
  salary: number; absentDays: number; absentDed: number; absentSure: boolean;
  lateDays: number; lateDed: number; other: number; extra: number; deduct: number; advance: number; net: number;
};

export function payrollRow(m: PersonMonth, s: AttSettings, e: PayEntry | undefined): PayRow {
  const salary = m.person.salary ?? 0;
  const dayPay = s.absent_fee > 0 ? s.absent_fee : salary / Math.max(1, s.work_days);
  const absentFee = m.absent * dayPay;
  const lateDed = m.late * s.late_fee;
  const sure = !notPunching(m);
  const absentDed = sure ? absentFee : 0;
  const other = Math.max(0, Math.round((m.total - absentFee - lateDed) * 100) / 100);
  const extra = e?.extra ?? 0, deduct = e?.deduct ?? 0, advance = e?.advance ?? 0;
  const net = Math.round((salary - absentDed - lateDed - other + extra - deduct - advance) * 100) / 100;
  return { salary, absentDays: m.absent, absentDed, absentSure: sure, lateDays: m.late, lateDed, other, extra, deduct, advance, net };
}

// ورق الاجتماع (ينطبع من صفحة «للاجتماع»): شرح كل نقطة بمثال من أرقام الشهر نفسه — الأمثلة تتحسب من الأرقام
// (مش مكتوبة باليد)، فدايماً صحيحة: الأحسن والأقل في كل نقطة بالاسم والعدد. وقائمة «قبل الاجتماع — تصليحات».
// بلا واجهة، تنجرّب لوحدها.
import { growthMixed, MIN_INV, type AwardBranch, type AwardPerson } from "@/lib/awards";

export type WaBranchLite = { code: string; asked: number; replied: number; pct: number; median: number | null };
export type HowItem = { title: string; what: string; examples: string[] };

const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);
const g0 = (v: number) => Math.round(v).toLocaleString("en-US");
const nInv = (n: number) => (n === 1 ? "فاتورة وحدة" : n === 2 ? "فاتورتين" : n <= 10 ? `${n} فواتير` : `${n} فاتورة`);
const nCust = (n: number) => (n === 1 ? "زبون واحد" : n === 2 ? "زبونين" : n <= 10 ? `${n} زباين` : `${n} زبون`);
const nPcs = (n: number) => (n === 1 ? "قطعة وحدة" : n === 2 ? "قطعتين" : n <= 10 ? `${n} قطع` : `${n} قطعة`);
const nMin = (n: number) => (n === 1 ? "دقيقة" : n === 2 ? "دقيقتين" : n <= 10 ? `${n} دقايق` : `${n} دقيقة`);
const sg = (v: number) => `${v > 0 ? "+" : ""}${v}%`;
const waWindowTxt = (m: number) => (m % 60 === 0 ? (m === 60 ? "ساعة" : m === 120 ? "ساعتين" : `${m / 60} ساعات`) : `${m} دقيقة`);

/** الجودة من 100 (جداول الاجتماع): متوسط 3 — سجّل الزبون، بطاقة الولاء، سجّل الفاتورة في وقتها. «زباين رجعوله»
 *  طلعت منها (ديسمبر 2026): كانت تدخل على اللي سجّل 5 زباين وفوق بس، فتعاقب اللي يسجّل — تبان في الجداول بالعدد.
 *  الأجزاء ترجع مع النتيجة باش المثال يبيّن الحسبة. */
export function quality(p: { invoices: number; rec: number; cards: number; customers: number; returners: number; onTime: number | null }) {
  const parts: { label: string; v: number }[] = [];
  if (p.invoices > 0) {
    parts.push({ label: "سجّل الزبون", v: p.rec / p.invoices }, { label: "بطاقة الولاء", v: p.cards / p.invoices });
  }
  if (p.onTime != null) parts.push({ label: "في وقتها", v: p.onTime / 100 });
  const score = p.invoices >= MIN_INV && parts.length ? Math.round((parts.reduce((a, x) => a + x.v, 0) / parts.length) * 100) : null;
  return { score, parts };
}

/** الأعلى والأقل (بلا تكرار نفس الواحد) — المتعادلين: صاحب الأكثر فواتير قدام. */
function topBottom<T>(xs: T[], val: (x: T) => number, size: (x: T) => number) {
  const s = [...xs].sort((a, b) => val(b) - val(a) || size(b) - size(a));
  const top = s[0];
  const low = [...xs].sort((a, b) => val(a) - val(b) || size(b) - size(a))[0];
  return { top, low: low && low !== top && val(low) !== val(top) ? low : undefined };
}

/** «كيف تنحسب» — كل نقطة: شنو تعني بالضبط، ومثالين من الشهر (الأحسن والأقل). */
export function howCounted(branches: AwardBranch[], people: AwardPerson[], wa?: WaBranchLite[] | null, waWindowMin = 180): HowItem[] {
  const bName = (code: string) => branches.find((b) => b.code === code)?.name ?? code;
  const who = (p: AwardPerson) => `${p.name} (${bName(p.code)})`;
  const ps = people.filter((p) => p.invoices >= MIN_INV);
  const bs = branches.filter((b) => b.invoices > 0);
  const out: HowItem[] = [];

  // تسجيل الزبون
  {
    const ex: string[] = [];
    const { top, low } = topBottom(ps, (p) => p.rec / p.invoices, (p) => p.invoices);
    if (top) ex.push(`الأعلى: ${who(top)} — الاسم والرقم في ${top.rec} من ${nInv(top.invoices)} (${pct(top.rec, top.invoices)}%).`);
    if (low) ex.push(`الأقل: ${who(low)} — ${low.rec} من ${nInv(low.invoices)} (${pct(low.rec, low.invoices)}%)${low.rec === 0 ? "، يعني ولا زبون واحد ينعرف مين هو" : ""}.`);
    const fb = topBottom(bs, (b) => b.rec / b.invoices, (b) => b.invoices);
    if (fb.top) ex.push(`في الفروع: ${fb.top.name} ${fb.top.rec} من ${fb.top.invoices} (${pct(fb.top.rec, fb.top.invoices)}%)`
      + (fb.low ? `، و${fb.low.name} ${fb.low.rec} من ${fb.low.invoices} (${pct(fb.low.rec, fb.low.invoices)}%).` : "."));
    out.push({ title: "سجّل الزبون", what: "الفاتورة تنحسب «مسجّلة» لو فيها اسم الزبون ورقم تليفونه الاثنين. الاسم بروحه ولا الرقم بروحه ما يكفيش — بلا الرقم ما نقدروش نرجّعوا الزبون ولا نعرفوا إنه رجع.", examples: ex });
  }

  // بطاقة الولاء
  {
    const ex: string[] = [];
    const { top } = topBottom(ps, (p) => p.cards / p.invoices, (p) => p.invoices);
    if (top && top.cards > 0) ex.push(`الأعلى: ${who(top)} — ${top.cards} من ${nInv(top.invoices)} لزباين عندهم بطاقة (${pct(top.cards, top.invoices)}%).`);
    const zero = ps.filter((p) => p.cards === 0);
    if (zero.length) ex.push(`ولا فاتورة لزبون عنده بطاقة: ${zero.map((p) => `${who(p)} من ${nInv(p.invoices)}`).join("، ")}.`);
    const fb = topBottom(bs, (b) => b.cards / b.invoices, (b) => b.invoices);
    if (fb.top) ex.push(`في الفروع: ${fb.top.name} ${fb.top.cards} من ${fb.top.invoices}` + (fb.low ? `، و${fb.low.name} ${fb.low.cards} من ${fb.low.invoices}.` : "."));
    out.push({ title: "بطاقة الولاء", what: "الفاتورة تنحسب لو الزبون (برقم تليفونه في الفاتورة) عنده بطاقة المستويات ولا بطاقة الخمس شريات — حتى لو خذاها بعد الشرية. يعني الزبون اللي تعطيه البطاقة اليوم، فواتيره اللي فاتت تنحسب زادة. اللي عنده البطاقتين فاتورته تنحسب مرة وحدة، والفاتورة بلا رقم ما تنحسبش.", examples: ex });
  }

  // الفواتير في وقتها
  {
    const ex: string[] = [];
    const fb = topBottom(bs.filter((b) => b.onTime != null), (b) => b.onTime ?? 0, (b) => b.invoices);
    if (fb.top) ex.push(`في الفروع: ${fb.top.name} ${Math.round(fb.top.onTime ?? 0)}% في وقتها` + (fb.low ? `، و${fb.low.name} ${Math.round(fb.low.onTime ?? 0)}% بس — الباقي تسجّل في يوم بعده.` : "."));
    const pp = topBottom(ps.filter((p) => p.onTime != null), (p) => p.onTime ?? 0, (p) => p.invoices);
    if (pp.top) ex.push(`في الموظفين: ${who(pp.top)} ${Math.round(pp.top.onTime ?? 0)}%` + (pp.low ? `، و${who(pp.low)} ${Math.round(pp.low.onTime ?? 0)}%.` : "."));
    out.push({ title: "الفواتير في وقتها", what: "الفاتورة «في وقتها» لو تسجّلت في أمارسوفت نفس يوم البيع (من ديسمبر 2026 الطباعة مش شرط — الطابعة توقف مرات في الفروع). اللي تتكتب في الورق وتدخل تاني يوم ما تنحسبش — مبيعات اليوم تبان ناقصة والقطع تقعد «في المخزون».", examples: ex });
  }

  // الرد في الواتساب
  {
    const ex: string[] = [];
    const ws = (wa ?? []).filter((w) => w.asked > 0 && branches.some((b) => b.code === w.code));
    const fb = topBottom(ws, (w) => w.pct, (w) => w.asked);
    const line = (w: WaBranchLite) => `${bName(w.code)} رد على ${w.replied} من ${w.asked} طلب (${w.pct}%)${w.median != null ? `، ونص ردوده في خلال ${nMin(w.median)}` : ""}`;
    if (fb.top) ex.push(`${line(fb.top)}${fb.low ? `، و${line(fb.low)}` : ""}.`);
    out.push({ title: "الرد في قروب الواتساب", what: `لما حد يبعت صورة قطعة ولا يسأل في القروب («وين موجودة؟»)، كل فرع لازم يرد في خلال ${waWindowTxt(waWindowMin)} من وقت الدوام — حتى لو الرد «مش موجودة». لو فرع ثاني لقاها ولا اللي سأل قال «تم»، اللي ما ردش ما ينحسبش عليه.`,
      examples: ex.length ? ex : ["ما فيش ملف واتساب للشهر هذا — النقطة هذي ما انحسبتش."] });
  }

  // الزباين اللي رجعوا والجدد
  {
    const ex: string[] = [];
    const ret = topBottom(ps, (p) => p.returners, (p) => p.customers).top;
    if (ret && ret.returners > 0) ex.push(`أكثر واحد رجعوله زباين: ${who(ret)} — ${nCust(ret.returners)} من ${nCust(ret.customers)} مسجّلين (اشروا منه قبل).`);
    const nw = topBottom(ps, (p) => p.customers - p.returners, (p) => p.customers).top;
    if (nw && nw.customers - nw.returners > 0) ex.push(`أكثر واحد جاب زباين جدد: ${who(nw)} — ${nCust(nw.customers - nw.returners)}.`);
    const br = topBottom(bs, (b) => b.returners, (b) => b.customers).top;
    if (br) ex.push(`في الفروع: ${br.name} رجعوله ${nCust(br.returners)} من ${nCust(br.customers)}.`);
    out.push({ title: "الزباين اللي رجعوا والجدد", what: "الزبون ينعرف برقم تليفونه في الفاتورة. «رجع» = نفس الرقم اشرى من قبل الفاتورة هذي (في أي وقت، حتى في نفس الشهر)؛ «جديد» = أول شرية ليه. الزبون ينحسب مرة وحدة مهما اشرى. الفاتورة بلا رقم ما تدخلش هنا خالص — يعني التسجيل هو اللي يبيّن الزباين.", examples: ex });
  }

  // البضاعة القديمة
  {
    const ex: string[] = [];
    const withOld = ps.filter((p) => p.old != null);
    const top = topBottom(withOld, (p) => p.old ?? 0, (p) => p.pieces ?? 0).top;
    if (top && (top.old ?? 0) > 0) ex.push(`الأكثر: ${who(top)} — ${nPcs(top.old ?? 0)} قعدت في المحل أكثر من سنة${top.pieces ? ` من ${nPcs(top.pieces)} باعهم` : ""}.`);
    const br = topBottom(bs.filter((b) => b.old != null), (b) => b.old ?? 0, (b) => b.invoices).top;
    if (br) ex.push(`في الفروع: ${br.name} ${nPcs(br.old ?? 0)}.`);
    out.push({ title: "البضاعة القديمة", what: "القطعة «قديمة» لو من أول يوم دخلت المخزون (تاريخ استلامها) لين يوم ما انباعت فات أكثر من سنة. القطعة بلا تاق ما تنحسبش. بيع القديم يفرّغ الرفوف للجديد — فيه نصيب صغير في الجوايز.", examples: ex });
  }

  // التطوّر
  {
    const pct = (r: number) => sg(Math.round((r - 1) * 100));
    const ex = bs.filter((b) => b.prevGrams > 0).sort((a, b) => (growthMixed(b) ?? 0) - (growthMixed(a) ?? 0))
      .map((b) => (b.growthMix && b.prevInvoices
        ? `${b.name}: الوزن ${g0(b.grams)} جم قدام ${g0(b.prevGrams)} (${pct(b.grams / b.prevGrams)})، والفواتير ${b.invoices} قدام ${Math.round(b.prevInvoices)} (${pct(b.invoices / b.prevInvoices)}) = ${pct(growthMixed(b)!)}`
        : `${b.name}: ${g0(b.grams)} جم قدام ${g0(b.prevGrams)} جم على قد عادته = ${pct(b.grams / b.prevGrams)}`));
    out.push({ title: "التطوّر (للفروع)", what: "كل فرع ينقارن بعادته: نصيبه من بيع الفروع الشهر هذا قدام نصيبه المعتاد في السنة اللي فاتت (الوزن اللي كان يبيعه على قد عادته) — الفرع الصغير والكبير يتقارنوا بالعدل، والموسم (رمضان، الأعياد) ونص الشهر يجوا على الكل فما يظلموش حد. من ديسمبر 2026 نصه وزن ونصه عدد فواتير، باش بيعة وحدة كبيرة ما تعملش التطوّر لحالها. كل بيع الفرع حتى المشترك؛ المسبوك والكسر بس ما ينحسبوش.", examples: ex });
  }

  // الوزن وعدد الفواتير (أحسن فرع)
  {
    const byG = [...bs].sort((a, b) => b.grams - a.grams).map((b) => `${b.name} ${g0(b.grams)} جم`);
    const byI = [...bs].sort((a, b) => b.invoices - a.invoices).map((b) => `${b.name} ${nInv(b.invoices)}`);
    out.push({
      title: "الوزن وعدد الفواتير (للفروع)",
      what: "في «أحسن فرع» الوزن 10 نقاط وعدد الفواتير 10 نقاط زي باقي البنود: الأكثر ياخذ 10، والباقي على قد رقمه منه (أرقام كاملة). نفس الأرقام اللي في التطوّر: كل بيع الفرع حتى المشترك، بلا المسبوك والكسر.",
      examples: bs.length ? [`الوزن: ${byG.join(" · ")}`, `الفواتير: ${byI.join(" · ")}`] : [],
    });
  }

  // الجودة
  {
    const scored = ps.map((p) => ({ p, q: quality(p) })).filter((x) => x.q.score != null);
    const top = scored.sort((a, b) => (b.q.score ?? 0) - (a.q.score ?? 0) || b.p.invoices - a.p.invoices)[0];
    const ex = top ? [`${who(top.p)} جودته ${top.q.score}: ${top.q.parts.map((x) => `${x.label} ${Math.round(x.v * 100)}%`).join(" + ")} — متوسطهم ${top.q.score}.`] : [];
    out.push({ title: "«الجودة» من 100 (في الجداول)", what: `متوسط 3 حاجات من شغل الموظف نفسه: سجّل الزبون، بطاقة الولاء، والفواتير في وقتها. ما فيهاش وزن ولا فلوس — الفاتورة الكبيرة ما تزيدش ولا تنقّص. اللي عنده أقل من ${MIN_INV} فواتير ما عندهش جودة.`, examples: ex });
  }
  return out;
}

export type MeetingChecks = {
  internal: { branch_code: string; invoice_no: string; date: string; customer: string | null; grams: number }[];
  suspect: { branch_code: string; invoice_no: string; date: string; seller: string | null; grams: number; lines: number; rate: number; usual: number }[];
  no_seller: { branch_code: string; invoices: number; grams: number }[];
};
export type FixItem = { tone: "red" | "amber" | "info"; title: string; lines: string[] };

const dm = (d: string) => `${Number(d.slice(8, 10))}/${Number(d.slice(5, 7))}`;

/** «قبل الاجتماع — تصليحات»: حاجات تتصلّح قبل ما تنعلن الأرقام، وحاجات للعلم — كل وحدة بتفاصيلها. */
export function fixList(o: {
  branches: AwardBranch[]; people: AwardPerson[]; open: boolean; noWa: boolean; waPart?: string | null; checks?: MeetingChecks | null;
  extras?: { name: string }[];
}): FixItem[] {
  const bName = (code: string) => o.branches.find((b) => b.code === code)?.name ?? code;
  const out: FixItem[] = [];
  if (o.open) out.push({ tone: "red", title: "الشهر لسه ما كملش", lines: ["الأرقام والفايزين يتبدّلوا لين آخر يوم — اطبع الورق وأعلن الجوايز بعد ما يكمل الشهر."] });
  const noEvalM = o.people.filter((p) => p.manager && p.evalFinal == null);
  const noEvalE = o.people.filter((p) => !p.manager && p.invoices >= MIN_INV && p.evalFinal == null);
  if (noEvalM.length || noEvalE.length) out.push({ tone: "red", title: "ناقصهم تقييم الشهر", lines: [
    ...(noEvalM.length ? [`المشرفين: ${noEvalM.map((p) => `${p.name} (${bName(p.code)})`).join("، ")} — موظفينهم ما قيّموهمش، فياخذوا صفر في نقطة التقييم في «أحسن مشرف».`] : []),
    ...(noEvalE.length ? [`الموظفين: ${noEvalE.map((p) => `${p.name} (${bName(p.code)})`).join("، ")} — مشرفهم ما قيّمهمش، فالتقييم مش داخل في «أحسن موظف».`] : []),
    "كمّلوهم من لوحة التقييم ← «مين اتقيّم ومين لا»، والجوايز تتحسب من جديد وحدها.",
  ] });
  if (o.noWa) out.push({ tone: "red", title: o.waPart ? `ملف الواتساب ناقص — فيه ${o.waPart} بس` : "ما فيش ملف واتساب للشهر", lines: ["«أحسن فرع» انحسب بلا سرعة الرد. ارفع ملف القروب من «الموظفين ← الحضور ← سرعة الرد في الواتساب» قبل ما تطبع."] });
  for (const s of o.checks?.suspect ?? []) out.push({ tone: "amber", title: `فاتورة تبي مراجعة: ${bName(s.branch_code)} رقم ${s.invoice_no} (${dm(s.date)})`, lines: [
    `${s.lines > 1 ? `${s.lines} قطع` : "قطعة"} وزنها ${s.grams} جم، بلا اسم زبون، والجرام بـ ${g0(s.rate)} د.ل والمعتاد في الفرع ${g0(s.usual)} — غالباً بيعة جملة ولا مسبوك ما تكتبش اسمه.`,
    `توا محسوبة${s.seller ? ` على ${s.seller} و` : " "}على الفرع. لو هي جملة ولا مسبوك: اكتبوا في اسم الزبون في أمارسوفت «ذهب مسبوك» ولا «كسر» وتطلع من الحسبة وحدها.`,
  ] });
  const ns = (o.checks?.no_seller ?? []).filter((x) => x.invoices > 0);
  if (ns.length) out.push({ tone: "amber", title: "فواتير بلا اسم بائع", lines: [
    ns.map((x) => `${bName(x.branch_code)} ${nInv(x.invoices)} (${x.grams} جم)`).join("، ") + " — ما تنحسب لحتى حد في الجوايز.",
    "البائع يختار اسمه في كل فاتورة في أمارسوفت؛ لو نسي، المشرف يصلّحها نفس اليوم.",
  ] });
  const placeholder = (o.extras ?? []).filter((x) => /^(عامل \d+|اسم جديد)$/.test(x.name.trim()));
  if (placeholder.length) out.push({ tone: "amber", title: "«برا الجوايز» ناقصها أسماء", lines: [`${placeholder.map((x) => `«${x.name}»`).join("، ")} — اكتب أسماهم الصحيحة في صفحة الاجتماع (افتح «الميزانية وبرا الجوايز» تحت الجوايز) باش يطلعوا صح في كشف الصرف.`] });
  const few = o.people.filter((p) => p.invoices > 0 && p.invoices < MIN_INV);
  if (few.length) out.push({ tone: "info", title: `أقل من ${MIN_INV} فواتير — ما دخلوش ترتيب الموظفين`, lines: [
    `${few.map((p) => `${p.name} (${bName(p.code)}) ${nInv(p.invoices)}`).join("، ")}. لو باعوا أكثر ومكتوب على اسم غيرهم ولا بلا اسم، صلّحوها في أمارسوفت.`,
  ] });
  const internal = o.checks?.internal ?? [];
  if (internal.length) out.push({ tone: "info", title: "مسبوك وكسر — طالعين من الحسبة", lines: internal.map((x) =>
    `${bName(x.branch_code)} فاتورة ${x.invoice_no} (${dm(x.date)}) «${x.customer ?? ""}» ${x.grams} جم — مش بيع لزبون، فما تنحسبش للفرع ولا لحد.`) });
  return out;
}

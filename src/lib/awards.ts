// جوايز الشهر — قواعد عادلة، تتحسب وحدها من الأرقام (بلا واجهة، تنجرّب لوحدها):
//  * الفرع ينقارن بعادته (ديسمبر 2026، المالك): نصيبه من بيع الفروع الشهر هذا قدام نصيبه المعتاد في الـ12 شهر اللي قبل —
//    الموسم ونص الشهر يجوا على الكل فما يظلموش حد (prevGrams = الوزن اللي كان يبيعه على قد عادته). وزن الفرع وفواتيره = كل بيعه حتى المشترك (بلا المسبوك والكسر).
//  * عيار 21 برا كل وزن هنا (حي الأندلس والجرابة بس عندهم منه): ينطرح قبل ما يوصل (is_karat21 في القاعدة، M.fair).
//  * بطاقة الولاء (المستويات ولا الخمس شريات) داخلة في كل الجوايز — باش الكل يشوف إنها مهمة للجايزة.
//  * الزباين اللي رجعوا والزباين الجدد (أعداد) داخلين بنسبة صغيرة: 5 نقاط (بدل 10) لكل واحد في الفرع والمشرف، و5% لكل واحد
//    في «أحسن موظف» و«أحسن موظف مبيعات» (قدام الأكبر بين الموظفين).
//  * البضاعة القديمة (قعدت في المحل أكثر من سنة) «على قد مخزون الفرع» (ديسمبر 2026): نسبة القديم في بيعه ÷ نسبة
//    القديم في مخزون فرعه أول الشهر (oldIndex) — كل فرع بمخزونه، لأن القديم 59–82% من مخزون الفروع، وقطع السنة ونص
//    في حي الأندلس والنوفليين بس. بلا نسبة المخزون: بالعدد زي قبل. بنسبة صغيرة زي الزباين: 5 نقاط في
//    الفرع والمشرف، و5% في «أحسن موظف».
//  * البيعة المشتركة («اشرف و محمد») لحالها: مش داخلة في وزن حد (لو تدخل تكبّر أعلى وزن وتنقّص نصيب الوزن للكل) —
//    تبان مع أصحابها في «كل واحد وشن دار» بس.
//  * النقاط دايماً أرقام كاملة (بلا نص نقطة)، وبالنسبة للأحسن: في كل بند الأحسن ياخذ 10، والباقي على قد رقمه من رقم
//    الأحسن (مقرّب) — الفرق الصغير ياخذ نقاط قليلة، والكبير كثيرة (مش 4-3-2-1 اللي يعطي فرق 5% نقطة كاملة).
//  * أحسن فرع (من 100، أرقام مدوّرة — 17 ديسمبر 2026): تسجيل الزبون 15، الفواتير في وقتها 15، الوزن 15، عدد الفواتير 15،
//    التطوّر 10، الولاء 10، الزباين اللي رجعوا 5، الجدد 5، القديم 5، الواتساب 5. (قبل: 10 لكل وحدة من: التطوّر، تسجيل الزبون،
//    الفواتير في وقتها، الوزن (كم جرام باع الفرع) وعدد الفواتير، و7 لبطاقة الولاء (17 ديسمبر 2026: كانت 10) — و5 للزباين اللي رجعوا
//    و5 للجدد و5 للقطع القديمة و4 للرد في الواتساب (4 من 76 = 5% — ديسمبر 2026: كانت 10 من 85).) الرد بالفرع: أول واحد يرد من الفرع
//    ينحسب للفرع خلاص، واللي ما ردش من زملاءه ما ينقصش عليه شي (الواتساب مش في نقاط الموظفين).
//    «التطوّر» هنا من ديسمبر 2026 (المالك، 30 ديسمبر): نصه الوزن قدام عادته ونصه عدد الفواتير قدام عادتها (growthMixed).
//  * أكثر فرع تطوّر (المالك، 16 ديسمبر 2026 — مش الوزن بس، الشهر اللي ما فيهش خدمة ما يظلمش): من 100، الفرع قدام نفسه:
//    30 الوزن قدام عادته، 20 عدد الفواتير قدام عادته (نصيبه من الفروع قدام نصيبه المعتاد في الـ12 شهر)، و«كم سكّر من
//    اللي كان ناقصه» قدام الثلاث شهور اللي قبل (الفرع كامل، بنفس القاعدة): تسجيل الزبون 25، بطاقة الولاء 10، في وقتها 15 (17 ديسمبر 2026: كانت 20/15/15).
//    الأحسن في كل بند ياخذه كامل، والباقي على قده. غير اللي خذا أحسن فرع، وبشرط يسجّل الزبون في 20% من فواتيره على الأقل
//    (البيع بلا تسجيل الزباين ما يتكافأش).
//  * أحسن مشرف (من 100، ديسمبر 2026 — المالك: ما يمشيش ديما مع «أحسن فرع»): 80 لفريقه و20 لبيعه هو.
//    «فريقه» = موظفينه بلا المشرف نفسه (فواتيره ما تدخلش في نسب فريقه — تنحسب في الـ20 متاعه بس).
//    45 تحسّن فريقه على نفسه (الشهر قدام الثلاث شهور اللي قبل، بنفس قاعدة «في وقتها» للزوز: كم سكّر من اللي كان
//    ناقصه في تسجيل الزبون 20، بطاقة الولاء 10، الفواتير في وقتها 15 — 17 ديسمبر 2026: كانت 15/15/15)، 10 موظفينه تحسّنوا (متوسط زيادة نقاطهم في
//    «أحسن موظف» على الشهر اللي فات)، 15 أضعف موظف عنده (يرفع الكل)، 5 القديم على قد مخزون فرعه، 5 تقييم موظفينه ليه،
//    و20 بيعه هو (المالك: باش المشرف اللي يبيع يحس إن بيعه محسوب): وزنه 5 وفواتيره 5 (قدام أحسن مشرف)، يسجّل الزبون 5
//    والبطاقة 5 (أقل من 5 فواتير تنحسب على 5). اللي ما باعش ياخذ صفر فيها.
//    البند اللي ما عندهش رقم (ما اتقيّمش، ما فيش أرقام قبل، ما عندهش موظفين يتقارنوا) ما ينحسبش عليه: الباقي يتكبّر للـ100.
//    التطوّر والزباين والقديم في «أحسن فرع» بس.
//  * الموظفين (بلا المشرفين، 5 فواتير على الأقل)، وكل واحد جايزة وحدة بس — والتوزيع من الجايزة الأكبر للأصغر
//    (أحسن موظف، بعدها المبيعات، بعدها أكثر واحد تحسّن)، باش الأعلى نتيجة ياخذ الأكبر (ديسمبر 2026):
//    أحسن موظف (كل شي) = 60% جودة (سجّل الزبون 25، في وقتها 20، بطاقة الولاء 15 — 17 ديسمبر 2026، كانت بالتساوي) + 5% تقييم مشرفه (اللي ما اتقيّمش: نصيبه
//      يرجع للمتوسط، والاجتماع ينبّه عليه) + 10% عدد الفواتير + 10% الوزن + 5% كم زبون رجعله + 5% كم زبون جديد
//      + 5% قطع قديمة (قدام الأكبر بين الموظفين) — الجودة هي الأساس، والبيعات الكبيرة غالباً ياخذها المشرف.
//    أحسن موظف مبيعات = 55% عدد الفواتير + 20% الوزن + 5% بطاقة الولاء + 10% تسجيل الزبون + 5% زباين رجعوا + 5% جدد
//      (المالك، ديسمبر 2026: الفواتير أول، بعدها الوزن — ما يربحش بالوزن العالي بس).
//      (كلهم قدام الأحسن بين الموظفين).
//      البطاقة والزباين يقعدوا فيها (قرار المالك، ديسمبر 2026): باش يحس إنهم ضروريات حتى في جايزة المبيعات.
//    أكثر واحد تحسّن = أكثر واحد زادت نقاطه في «أحسن موظف» على الشهر اللي فات (بلا تقييم المشرف في الشهرين،
//      من نفس المصدر) — كل واحد ينقارن بروحه، وتدخل لو عنده 5 فواتير وفوق في الشهرين والزيادة فوق الصفر.
//      «أحسن فواتير» طلعت (ديسمبر 2026): كانت جزء من «أحسن موظف»، ودايماً تمشي لنفس الفرع.
//  * مكافأة الجمعة مش هنا: خاصة وبرّا الميزانية (الصفحة تحسبها لحالها — مبلغ واحد لكل اللي خدموا).
//  * «يستحقوا الشكر»: اللي قربوا من الجايزة (70% من رقم الفايز على الأقل)، وصاحب أكثر وزن، وما خذوش حتى جايزة —
//    باش يتحفّزوا الشهر الجاي، ومع كل واحد ملاحظاته (نقاط الضعف وشن كان يخلّيه يربح).
//    واللي خذوا جايزة وقربوا من جايزة ثانية يطلعوا لحالهم («ملاحظات») — يعرفوا شن ناقصهم.
//  * الفلوس: ميزانية وحدة تتقسم على الجوايز بنسب (تتبدّل)؛ جايزة الفرع تتقسم بالتساوي على فريقه (البياعين بس).
//  * «برا الجوايز» (المحاسب، العمال، ولا مشرف مريض زي غازي في ديسمبر 2026): من برا الميزانية وما يدخلوش في تقسيم
//    الفرع — extrasPay تحت. لو عنده حساب بيع (sman) بيعه يقعد للفرع، لكن هو برا الجوايز الشخصية.
//    المشرف اللي مش مريض (غازي من 31 ديسمبر 2026): نصيبه من جايزة الفرع بس برا الميزانية، وينافس على «أحسن مشرف» عادي (personalOutIds).
//    المشرف المريض (manager): لو اللي مكانه ربح «أحسن مشرف» بأرقام فرعه، ياخذ نفس مبلغه من برا الميزانية.

export type AwardBranch = {
  code: string; name: string; grams: number; prevGrams: number; invoices: number;
  rec: number; onTime: number | null; waPct: number | null; team: string[];
  /** فواتير فيها اسم الزبون بس (بلا رقم) / رقمه بس (بلا اسم) — تنحسب بنسبة (recPts). rec = اسم ورقم. */
  recName?: number; recPhone?: number;
  /** فواتير لزباين عندهم بطاقة الولاء (المستويات ولا الخمس شريات). */
  cards: number;
  /** زباين (برقم) اشروا في الفترة، ومنهم كم رجع (اشرى قبل) — الباقي جدد. */
  customers: number; returners: number;
  /** قطع قديمة باعها الفريق (قعدت في المحل أكثر من سنة)، من كم قطعة باعها. */
  old?: number; pieces?: number;
  /** نسبة القديم (أكثر من سنة) في مخزون الفرع أول الشهر (0–1) — القديم يتقاس «على قد المخزون». */
  oldShare?: number | null;
  /** فواتيره على قد عادته (نصيبه المعتاد من فواتير الفروع في الـ12 شهر) — «أكثر فرع تطوّر». */
  prevInvoices?: number;
  /** «التطوّر» في «أحسن فرع» نصه وزن ونصه فواتير (GROWTH_MIX_FROM). بلاها: بالوزن بس، زي نوفمبر. */
  growthMix?: boolean;
  /** نسب الفرع كامل الشهر هذا والثلاث شهور اللي قبل (بنفس قاعدة «في وقتها») — «أكثر فرع تطوّر». */
  ratesNow?: TeamRates | null; ratesBase?: TeamRates | null;
};
/** تسجيل الزبون بنسبة (المالك، 16 ديسمبر 2026): اسم ورقم = فاتورة كاملة، الاسم بس = نص، الرقم بس = ربع —
 *  باش ما يتظلمش اللي الزبون رفض يعطيه رقمه (قبل كان الرقم بس نص والاسم بس ربع). */
export const REC_NAME_SHARE = 0.5, REC_PHONE_SHARE = 0.25;
/**
 * بطاقة الولاء (المالك، 17 ديسمبر 2026 — لحالها، ما تفرّقش بين اللي يشتغلوا، وما تعاقبش على التسجيل مرتين):
 * من الفواتير اللي فيها رقم الزبون بس (البطاقة ما تنعرفش بلا رقم؛ «اسم بس» ما يدخلش لا ليه ولا عليه)،
 * أقل من 5 فواتير برقم تنحسب على 5، واللي يوصل 20% ببطاقة ياخذ الولاء كامل (100). ما عندهش ولا فاتورة برقم = null
 * (البند ما ينحسبش عليه — الباقي يتكبّر).
 */
export const LOYALTY_TARGET = 20;
export const phoneInv = (x: { rec: number; recPhone?: number }) => x.rec + (x.recPhone ?? 0);
export const loyaltyScore = (cards: number, phones: number): number | null =>
  phones <= 0 ? null : Math.min(100, ((cards / Math.max(phones, MIN_INV)) * 100 * 100) / LOYALTY_TARGET);
export const recPts = (x: { rec: number; recName?: number; recPhone?: number }) => x.rec + REC_NAME_SHARE * (x.recName ?? 0) + REC_PHONE_SHARE * (x.recPhone ?? 0);
/** «37 من 57 (و9 اسم بس)». */
export const recTxt = (x: { rec: number; invoices: number; recName?: number; recPhone?: number }) =>
  `${x.rec} من ${x.invoices}${x.recName ? ` (و${x.recName} اسم بس)` : ""}${x.recPhone ? ` (و${x.recPhone} رقم بس)` : ""}`;
export type TeamRates = { rec: number | null; cards: number | null; onTime: number | null };
/** نسب فريق من أعداد manager_team_rates (0–100؛ أقل من 5 فواتير = null). */
export function ratesOf(r: { invoices: number; rec: number; cards: number; on_time: number; entry_known: number; rec_name?: number; rec_phone?: number } | null | undefined): TeamRates | null {
  if (!r) return null;
  const pct = (n: number, d: number) => (d >= MIN_INV ? (n / d) * 100 : null);
  return { rec: pct(recPts({ rec: r.rec, recName: r.rec_name, recPhone: r.rec_phone }), r.invoices), cards: loyaltyScore(r.cards, r.rec + (r.rec_phone ?? 0)), onTime: pct(r.on_time, r.entry_known) };
}
export type AwardPerson = {
  id: string; name: string; code: string; manager: boolean; invoices: number; grams: number;
  rec: number; cards: number; customers: number; returners: number; onTime: number | null; evalFinal: number | null;
  /** اسم بس / رقم بس (rec = اسم ورقم). */
  recName?: number; recPhone?: number;
  /** نصيبه من بيعة مشتركة باسمه («اشرف و محمد») — لحاله: مش في grams ولا في الجوايز، يبان في «كل واحد وشن دار». */
  joint?: number;
  /** قطع قديمة باعها (أكثر من سنة في المحل)، من كم قطعة. */
  old?: number; pieces?: number;
  /** نسبة القديم في مخزون فرعه أول الشهر (0–1). */
  oldShare?: number | null;
  /** قطع فرع ثاني باعها (جت لفرعه للبيعة): وزنها طلع منه (lentOut). ونصيبه من قطع فرعه اللي انباعت في فرع ثاني (lentIn). */
  lentOut?: number; lentIn?: number;
  /** المشرف: فريقه في الثلاث شهور اللي قبل (نسب 0–100) — «تحسّن فريقه على نفسه». null = ما فيش أرقام قبل. */
  teamBase?: TeamRates | null;
  /** المشرف: نفس النسب الشهر هذا من نفس المصدر (باش المقارنة عادلة) — لو ناقصة تنحسب من أرقام فريقه هنا. */
  teamNow?: TeamRates | null;
  /** المشرف: نقاط أضعف موظف في فريقه في «أحسن موظف» (من 100، 5 فواتير وفوق). */
  teamFloor?: number | null;
};

/**
 * قطعة فرع ثاني انباعت عندك (جت لفرعك للبيعة — meeting_lent_pieces): الوزن يقعد للفرع اللي كانت عنده، ويتقسم بالتساوي
 * على موظفينه (اللي باعوا الشهر هذا، بلا الحساب المشترك)، والبياع اللي باعها ما ياخذش وزنها (الفاتورة نفسها تقعد له).
 * لو الفرع اللي عنده القطعة ما عندهش حد الشهر هذا، الوزن يقعد للفرع بس (في التطوّر والوزن) بلا ما يمشي لحد.
 */
export function lentShares(lent: { branch_code: string; sman: string; grams: number; lender: string }[], people: { id: string; code: string }[]) {
  const out = new Map<string, { lentOut: number; lentIn: number }>();
  const at = (id: string) => out.get(id) ?? out.set(id, { lentOut: 0, lentIn: 0 }).get(id)!;
  for (const l of lent) {
    const g = Number(l.grams) || 0;
    if (g <= 0 || l.lender === l.branch_code) continue;
    const seller = `${l.branch_code}|${l.sman}`;
    if (people.some((p) => p.id === seller)) at(seller).lentOut += g;
    const team = people.filter((p) => p.code === l.lender);
    for (const p of team) at(p.id).lentIn += g / team.length;
  }
  return out;
}

/**
 * البيعة المشتركة اللي فيها أسماء («اشرف و محمد»): وزنها يتقسم بالتساوي على الأسماء اللي فيها، لكل واحد اسمه
 * بالضبط في نفس الفرع (مش «امحمد» بدل «محمد»). اسم ما لقيناهوش نصيبه ما يمشيش لحد. «بيعة مشتركة» بلا أسماء تبقى للفرع.
 */
export function jointShares(joint: { code: string; name: string; grams: number }[], people: { id: string; code: string; name: string }[]) {
  const out = new Map<string, { grams: number; from: string[] }>();
  for (const j of joint) {
    const names = j.name.split(/\s+و\s*|\s*[،,+&]\s*/).map((s) => s.trim()).filter(Boolean);
    if (names.length < 2 || j.grams <= 0) continue;
    for (const n of names) {
      const p = people.find((x) => x.code === j.code && x.name.trim() === n);
      if (!p) continue;
      const e = out.get(p.id) ?? { grams: 0, from: [] };
      e.grams += j.grams / names.length; e.from.push(j.name);
      out.set(p.id, e);
    }
  }
  return out;
}
export type AwardKey = "branch" | "improved" | "manager" | "sales" | "rising" | "employee";
/** قريب من الجايزة: مين، وفرعه، وقداش قرب. */
export type Close = { name: string; branch: string | null; award: string; note: string };
export type Award = {
  key: AwardKey; title: string; icon: string; winner: string | null; branch: string | null; why: string; runnerUp: string | null;
  /** اللي ياخذوا الفلوس (للفرع: كل فريقه). */
  members: string[];
  close: Close[];
  /** رقم الفرع الفايز (جوايز الفروع بس) — لـ «برا الجوايز». */
  code?: string | null;
};
/** النسب الافتراضية (من 100) — تتبدّل من الصفحة. */
export const AWARD_SHARES: Record<AwardKey, number> = { branch: 30, improved: 15, manager: 15, employee: 15, sales: 12.5, rising: 12.5 };
export const AWARD_KEYS: AwardKey[] = ["branch", "improved", "manager", "employee", "sales", "rising"];
/** «قريب من الجايزة»: رقمه 70% من رقم الفايز على الأقل. */
export const CLOSE_RATIO = 0.7;
export const MIN_INV = 5;
/** نصيب الوزن في «أحسن موظف» و«أحسن موظف مبيعات» — صغير، باش البيعة الكبيرة تنحسب بلا ما تغطّي على الباقي. */
export const EMP_WEIGHT_SHARE = 0.1;
/** نصيب عدد الفواتير في «أحسن موظف» (قدام الأكثر فواتير بين الموظفين) — اللي يبيع أكثر ينحسبله. */
export const EMP_INV_SHARE = 0.1;
/** نصيب تقييم المشرف في «أحسن موظف» — صغير. اللي ما اتقيّمش: نصيبه يرجع لمتوسط الجودة (ما يخسرش بسبب غيره). */
export const EMP_EVAL_SHARE = 0.05;
/** «أحسن موظف مبيعات» (المالك، ديسمبر 2026): الفواتير أول (50%)، بعدها الوزن (20%) — ما يربحش بالوزن العالي بس. */
export const SALES_WEIGHT_SHARE = 0.2;
/** نصيب بطاقة الولاء في «أحسن موظف مبيعات». */
export const SALES_LOYALTY_SHARE = 0.05;
/** نصيب تسجيل الزبون (بنسبة — recPts) في «أحسن موظف مبيعات»: نسبته قدام أحسن نسبة بين الموظفين. */
export const SALES_REC_SHARE = 0.1;
/** نقاط «تقييم موظفينه ليه» في «أحسن مشرف»: نص البند (5) — التقييم بنسبة صغيرة. */
export const EVAL_POINTS = 5;
/** نصيب الزباين اللي رجعوا، ونصيب الزباين الجدد (كل واحد لحاله) في «أحسن موظف» و«أحسن موظف مبيعات» — صغير. */
export const CUSTOMER_SHARE = 0.05;
/** أقصى نقاط البند العادي في «أحسن فرع» و«أحسن مشرف»: الأحسن ياخذ 10، والباقي على قد رقمه منه — أرقام كاملة دايماً. */
export const CRIT_POINTS = 10;
/** نقاط الزباين اللي رجعوا والجدد (كل واحد) في «أحسن فرع» و«أحسن مشرف»: نص البند العادي (5). */
export const CUSTOMER_POINTS = 5;
/** نقاط الرد في قروب الواتساب في «أحسن فرع»: 4 من 79 = 5% (بالفرع — يكفي حد من الفرع يرد). */
export const WA_POINTS = 5;
/** «أحسن مشرف» من 100: 80 لفريقه (تحسّنه، موظفينه، أضعف موظف، القديم، التقييم) و20 لبيعه هو (الوزن، الفواتير، التسجيل، البطاقة). */
export const MGR_POINTS = { rec: 20, cards: 10, onTime: 15, rise: 10, floor: 15, old: 5, eval: 5, ownGrams: 5, ownInv: 5, ownRec: 5, ownCards: 5 } as const;
/**
 * كم سكّر من اللي كان ناقصه (0–1، والسالب = نزل): (الشهر − قبل) ÷ (100 − قبل). باش الفريق اللي كان 90% ويطلع 95%
 * (سكّر النص) يتحاسب زي اللي كان 40% وطلع 70% — مش اللي تحت ديما يربح لأن عنده وين يطلع. أقل مساحة 5 نقاط.
 * اللي واصل الـ100 ما عنده ما يسكّر: ياخذها كاملة (المالك، 27 ديسمبر 2026) — بطاقة الولاء كاملة من 20%، فالفريق اللي بدا
 * بيها بكري (اشرف: 32% قبل و63% توا) كان ياخذ صفر على التحسّن، واللي بدا متأخر ياخذها كاملة.
 */
export function gapClosed(now: number | null, base: number | null): number | null {
  if (now == null || base == null) return null;
  if (now >= 100) return 1;
  return Math.min(1, (now - base) / Math.max(5, 100 - base));
}
/** نصيب البضاعة القديمة (كم قطعة قدام الأكثر بين الموظفين) في «أحسن موظف» و«أحسن موظف مبيعات» — صغير. */
export const OLD_SHARE = 0.05;
/** نقاط البضاعة القديمة في «أحسن فرع» و«أحسن مشرف»: 5. */
export const OLD_POINTS = 5;
/** نقاط الوزن ونقاط عدد الفواتير (كل واحد) في «أحسن فرع»: بند كامل (10) — الفرع اللي يبيع أكثر ينحسبله. */
export const VOLUME_POINTS = 15;
/** بنود الكمية في «أحسن فرع» (الوزن وعدد الفواتير) — تبان في «أكثر وزن»/«أكثر فواتير»، فما تتعاودش في الميداليات. */
const VOLUME_LABELS = ["الوزن", "عدد الفواتير"];
/** نصيب عدد الفواتير في «أحسن موظف مبيعات» (الباقي: الوزن، بطاقة الولاء، التسجيل، الزباين) = 50%. */
export const SALES_INV_SHARE = 1 - SALES_WEIGHT_SHARE - SALES_LOYALTY_SHARE - SALES_REC_SHARE - 2 * CUSTOMER_SHARE;
/** «أكثر فرع تطوّر» من 100: الفرع قدام نفسه — الوزن والفواتير قدام عادته، والجودة قدام الثلاث شهور اللي قبل. */
export const IMP_POINTS = { grams: 30, invoices: 20, rec: 25, cards: 10, onTime: 15 } as const;
/** أقل نسبة تسجيل للزبون باش الفرع يدخل «أكثر فرع تطوّر». */
export const MIN_REC = 0.2;

const growthOf = (b: AwardBranch) => (b.prevGrams > 0 ? (b.grams / b.prevGrams - 1) * 100 : null);
const growthRatio = (b: AwardBranch) => (b.prevGrams > 0 ? b.grams / b.prevGrams : null);
/** أول شهر «التطوّر» في «أحسن فرع» ينحسب فيه بالوزن والفواتير (المالك، 30 ديسمبر 2026) — نوفمبر جوايزه انعطت بالوزن بس. */
export const GROWTH_MIX_FROM = "2026-12-01";
/**
 * «التطوّر» في «أحسن فرع»: متوسط الوزن قدام عادته والفواتير قدام عادتها — باش بيعة وحدة كبيرة ما تعملش التطوّر
 * لحالها، واللي خدم زباين أكثر من عادته ينحسبله.
 */
export const growthMixed = (b: AwardBranch): number | null => {
  const g = growthRatio(b);
  return b.growthMix && g != null && b.prevInvoices ? (g + b.invoices / b.prevInvoices) / 2 : g;
};
const rate = (a: number, b: number) => (b > 0 ? a / b : null);
const avg = (xs: (number | null)[]) => { const v = xs.filter((x): x is number => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
const r0 = (v: number | null) => (v == null ? "—" : Math.round(v));
/** «فاتورة وحدة» / «فاتورتين» / «5 فواتير» / «38 فاتورة». */
export const invTxt = (n: number) => (n === 1 ? "فاتورة وحدة" : n === 2 ? "فاتورتين" : n >= 3 && n <= 10 ? `${n} فواتير` : `${n} فاتورة`);
/** «3 نقاط» / «13 نقطة». */
const ptsTxt = (n: number) => (!Number.isInteger(n) ? `${n} نقطة` : n >= 3 && n <= 10 ? `${n} نقاط` : n === 2 ? "نقطتين" : n === 1 ? "نقطة وحدة" : `${n} نقطة`);
/** «قطعة وحدة» / «قطعتين» / «5 قطع» / «18 قطعة». */
export const pcsTxt = (n: number) => (n === 1 ? "قطعة وحدة" : n === 2 ? "قطعتين" : n >= 3 && n <= 10 ? `${n} قطع` : `${n} قطعة`);
/** «زبون واحد» / «زبونين» / «5 زباين» / «21 زبون». */
export const custTxt = (n: number) => (n === 1 ? "زبون واحد" : n === 2 ? "زبونين" : n >= 3 && n <= 10 ? `${n} زباين` : `${n} زبون`);
const newOf = (x: { customers: number; returners: number }) => Math.max(0, x.customers - x.returners);
/** «+19%» / «−53%» للتطوّر. */
/** «+12» / «−3» نقاط. */
const sgN = (v: number | null) => (v == null ? "—" : `${v >= 0 ? "+" : "−"}${Math.abs(Math.round(v))}`);
const sg = (v: number | null) => (v == null ? "—" : `${v >= 0 ? "+" : "−"}${Math.abs(Math.round(v))}%`);
/** «45%» ولا «—» لو الرقم مش موجود. */
const pc = (v: number | null) => (v == null ? "—" : `${Math.round(v)}%`);
/** «أكثر من 88%» — ولو الأحسن واصل للآخر: «100%» (يساويه ياخذ النقاط كاملة). */
const moreThan = (top: number, max: number, f: (v: number) => string) => (top >= max ? f(max) : `أكثر من ${f(top)}`);
/** نسبة التطوّر (1.5) تنكتب «+50%». */
const sgR = (v: number | null) => (v == null ? "—" : sg((v - 1) * 100));

/** القديم «على قد المخزون»: نسبة القديم في البيع ÷ نسبة القديم في مخزون الفرع — 1 = يبيع القديم على قد ما هو موجود،
 *  أكثر = يدفّع القديم. null لو ما فيش قطع ولا ما فيش نسبة مخزون. */
export function oldIndex(old: number | null | undefined, pieces: number | null | undefined, share: number | null | undefined): number | null {
  if (old == null || !pieces || !share) return null;
  return old / pieces / share;
}
/** «القديم 41% من بيعه (و59% من مخزون فرعه)». */
export const oldTxt = (old: number | null | undefined, pieces: number | null | undefined, share: number | null | undefined) =>
  (old == null || !pieces ? "—" : `القديم ${Math.round((old / pieces) * 100)}% من بيعه${share ? ` (و${Math.round(share * 100)}% من مخزون فرعه)` : ""}`);

export type EmpPartKey = "rec" | "cards" | "onTime" | "eval" | "invoices" | "grams" | "returners" | "new" | "old";
/** بند من «أحسن موظف»: share = نصيبه من 1 (من 100 نقطة)، v = قداش واخذ منه (0–1). */
export type EmpPart = { key: EmpPartKey; share: number; v: number };

/**
 * «أحسن موظف» — الحسبة الوحيدة (الجوايز والمتصدرون): 65% متوسط (سجّل الزبون، بطاقة الولاء،
 * في وقتها، تقييم مشرفه) + 10% عدد الفواتير + 10% الوزن + 5% كم زبون رجع + 5% كم زبون جديد + 5% قطع قديمة.
 * pool: اللي ينقارنوا ببعض (الموظفين بلا المشرفين، 5 فواتير وفوق) — الأكبر فيهم ياخذ البند كامل.
 * score: النتيجة من 1 (null = ما عندهش ولا بند جودة). parts: نفس الحسبة بند ببند (للعرض: شن اللي منزّله).
 */
export function employeeScorer(pool: AwardPerson[]) {
  // الأكبر بين كل الموظفين (ثابت في كل الجوايز).
  const maxG = Math.max(0, ...pool.map((p) => p.grams)) || 1;
  const maxI = Math.max(0, ...pool.map((p) => p.invoices)) || 1;
  const maxRet = Math.max(0, ...pool.map((p) => p.returners)) || 1;
  const maxNew = Math.max(0, ...pool.map(newOf)) || 1;
  const maxOld = Math.max(0, ...pool.map((p) => p.old ?? 0)) || 1;
  // القديم «على قد مخزون فرعه» لو فيه نسبة المخزون، ولا بالعدد زي قبل.
  const oIdx = (p: AwardPerson) => oldIndex(p.old, p.pieces, p.oldShare);
  const byIdx = pool.some((p) => oIdx(p) != null);
  const maxOldIdx = Math.max(0, ...pool.map((p) => oIdx(p) ?? 0)) || 1;
  const oldV = (p: AwardPerson) => (byIdx ? Math.min(1, (oIdx(p) ?? 0) / maxOldIdx) : Math.min(1, (p.old ?? 0) / maxOld));
  const QUALITY = 1 - EMP_INV_SHARE - EMP_WEIGHT_SHARE - 2 * CUSTOMER_SHARE - OLD_SHARE - EMP_EVAL_SHARE;
  const quality = (p: AwardPerson): [EmpPartKey, number | null][] => [
    // «نسبة الزباين الراجعين» طلعت من هنا (ديسمبر 2026): واطية عند الكل (زبون الذهب ما يرجعش كل شهر)، وكانت تدخل
    // على اللي سجّل 5 زباين وفوق بس — يعني تعاقب اللي يسجّل الزباين. الراجعين يقعدوا بالعدد (5%) تحت.
    ["rec", rate(recPts(p), p.invoices)], ["cards", (() => { const v = loyaltyScore(p.cards, phoneInv(p)); return v == null ? null : v / 100; })()],
    ["onTime", p.onTime == null ? null : p.onTime / 100],
  ];
  const evalOf = (p: AwardPerson) => (p.evalFinal == null ? null : p.evalFinal / 5);
  // اللي ما اتقيّمش: نصيب التقييم يرجع للجودة (ما يخسرش بسبب مشرفه — والاجتماع ينبّه عليه).
  const qShare = (p: AwardPerson) => QUALITY + (evalOf(p) == null ? EMP_EVAL_SHARE : 0);
  const custPart = (ret: number, nw: number) => CUSTOMER_SHARE * Math.min(1, ret / maxRet) + CUSTOMER_SHARE * Math.min(1, nw / maxNew);
  const oldPart = (p: AwardPerson) => OLD_SHARE * oldV(p);
  // الجودة موزونة (17 ديسمبر 2026): التسجيل 25، في وقتها 20، الولاء 15 (من 60) — البند الناقص يتوزع على الباقي.
  const QW: Record<string, number> = { rec: 25, onTime: 20, cards: 15 };
  const wavg = (xs: [EmpPartKey, number | null][]) => {
    const h = xs.filter((x): x is [EmpPartKey, number] => x[1] != null);
    const sw = h.reduce((a, [k]) => a + QW[k], 0);
    return sw ? h.reduce((a, [k, v]) => a + QW[k] * v, 0) / sw : null;
  };
  const score = (p: AwardPerson) => {
    const b = wavg(quality(p));
    const e = evalOf(p);
    return b == null ? null
      : qShare(p) * b + (e == null ? 0 : EMP_EVAL_SHARE * e)
        + EMP_INV_SHARE * (p.invoices / maxI) + EMP_WEIGHT_SHARE * (p.grams / maxG) + custPart(p.returners, newOf(p)) + oldPart(p);
  };
  const parts = (p: AwardPerson): EmpPart[] | null => {
    const have = quality(p).filter((x): x is [EmpPartKey, number] => x[1] != null);
    if (!have.length) return null;
    const e = evalOf(p);
    const sw = have.reduce((a, [k]) => a + QW[k], 0);
    return [
      ...have.map(([key, v]): EmpPart => ({ key, share: (qShare(p) * QW[key]) / sw, v })),
      ...(e == null ? [] : [{ key: "eval" as const, share: EMP_EVAL_SHARE, v: e }]),
      { key: "invoices", share: EMP_INV_SHARE, v: p.invoices / maxI },
      { key: "grams", share: EMP_WEIGHT_SHARE, v: p.grams / maxG },
      { key: "returners", share: CUSTOMER_SHARE, v: Math.min(1, p.returners / maxRet) },
      { key: "new", share: CUSTOMER_SHARE, v: Math.min(1, newOf(p) / maxNew) },
      { key: "old", share: OLD_SHARE, v: oldV(p) },
    ];
  };
  return { score, parts, maxG, maxI, maxRet, maxNew, maxOld, maxOldIdx, byIdx, oIdx };
}

/**
 * نقاط بالنسبة للأحسن، أرقام كاملة: الأحسن ياخذ max، والباقي على قد رقمه من رقم الأحسن (مقرّب) — 57% قدام 52% ياخذوا
 * 10 و9، مش 4 و3. المتعادلين نفس النقاط، واللي ما عندهش رقم صفر.
 */
function propPoints<T>(xs: T[], val: (x: T) => number | null, max: number): Map<T, number> {
  const top = Math.max(0, ...xs.map((x) => val(x) ?? 0));
  return new Map(xs.map((x) => {
    const v = val(x);
    return [x, v == null || top <= 0 ? 0 : Math.round((max * Math.max(0, v)) / top)];
  }));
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
type Crit<T> = {
  label: string; val: (x: T) => number | null; max?: number; fmt: (v: number | null) => string; goal: (x: T, top: number) => string;
  /** أقصى نقاط البند (CRIT_POINTS = عادي، CUSTOMER_POINTS = نص). */
  w?: number;
  /** أقل رقم ياخذ ميدالية (التطوّر: لازم يكبر). */
  medalMin?: number;
};
/** أقصى نقاط: مجموع أقصى كل بند. */
const maxPts = <T,>(crits: Crit<T>[]) => crits.reduce((a, c) => a + (c.w ?? CRIT_POINTS), 0);
const fmtG = (g: number) => Math.round(g).toLocaleString("en-US");
/** وزن صغير بفاصلة (نصيب قطعة: «2.2»). */
const fmtG1 = (g: number) => (g >= 100 ? fmtG(g) : (Math.round(g * 10) / 10).toLocaleString("en-US"));
const pctOf = (a: number, b: number) => (b > 0 ? (a / b) * 100 : null);
const totalOf = <T,>(xs: T[], crits: Crit<T>[], val: (x: T, i: number) => number | null = (x, i) => crits[i].val(x)) => {
  const pts = crits.map((c, i) => propPoints(xs, (x) => val(x, i), c.w ?? CRIT_POINTS));
  return (x: T) => pts.reduce((a, m) => a + (m.get(x) ?? 0), 0);
};

/** كل حسبات النقاط في مكان واحد — الجوايز و«شن ناقصه» يستعملوا نفسها. */
/** نقاط «أحسن موظف» (من 100، بلا تقييم المشرف) الشهر اللي فات والشهر هذا لكل موظف — من نفس المصدر للشهرين. */
export type RiseMap = Map<string, { before: number; now: number }>;
function scoring(branches: AwardBranch[], people: AwardPerson[], riseMap?: RiseMap) {
  const brOldIdx = branches.some((b) => oldIndex(b.old, b.pieces, b.oldShare) != null);
  const branchCrits: Crit<AwardBranch>[] = [
    // التطوّر بالنسبة (وزن الشهر ÷ اللي كان يبيعه على قد عادته): 1.5 = +50% — باش النقاط تنحسب بالنسبة للأحسن حتى لو فرع نزل.
    { label: "التطوّر", val: growthMixed, w: 10, fmt: sgR, medalMin: 1 + 1e-9,
      goal: (b, top) => b.growthMix && b.prevInvoices
        ? `يتطوّر على عادته أكثر من ${sgR(top)} (نصه وزن ونصه فواتير — توا الوزن ${sgR(growthRatio(b))} والفواتير ${sgR(b.invoices / b.prevInvoices)}): بنفس فواتيره يبيع أكثر من ${fmtG(Math.max(b.grams, b.prevGrams * (2 * top - b.invoices / b.prevInvoices)))} جم`
        : `يبيع أكثر من ${fmtG(b.prevGrams * top)} جم (على قد عادته كان يبيع ${fmtG(b.prevGrams)}، يعني ${sgR(top)})` },
    { label: "تسجيل الزبون", val: (b) => pctOf(recPts(b), b.invoices), max: 100, w: 15, fmt: pc,
      goal: (b, top) => `يسجّل الزبون في ${Math.min(b.invoices, Math.floor((top / 100) * b.invoices) + 1)} من ${b.invoices} فاتورة (بدل ${b.rec})` },
    { label: "الفواتير في وقتها", val: (b) => b.onTime, max: 100, w: 15, fmt: pc, goal: (b, top) => `${moreThan(top, 100, (v) => `${Math.round(v)}%`)} من فواتيره تتسجّل وقت البيع (بدل ${pc(b.onTime)})` },
    { label: "الرد في الواتساب", val: (b) => b.waPct, max: 100, w: WA_POINTS, fmt: pc, goal: (b, top) => `يرد على ${moreThan(top, 100, (v) => `${Math.round(v)}%`)} من طلبات القروب (بدل ${pc(b.waPct)})` },
    { label: "بطاقة الولاء", val: (b) => loyaltyScore(b.cards, phoneInv(b)), max: 100, w: 10, fmt: (v) => (v == null ? "—" : `${Math.round(v)} من 100`),
      goal: (b) => `يبيع لزباين عندهم بطاقة الولاء في ${LOYALTY_TARGET}% من فواتيره اللي فيها رقم (بدل ${b.cards} من ${phoneInv(b)})` },
    { label: "زباين رجعوا", val: (b) => b.returners, w: CUSTOMER_POINTS, fmt: (v) => String(v ?? "—"),
      goal: (b, top) => `يرجعله ${custTxt(Math.floor(top) + 1)} على الأقل (بدل ${b.returners})` },
    { label: "زباين جدد", val: newOf, w: CUSTOMER_POINTS, fmt: (v) => String(v ?? "—"),
      goal: (b, top) => `ياخذ ${custTxt(Math.floor(top) + 1)} جدد على الأقل (بدل ${newOf(b)})` },
    // القديم «على قد مخزون الفرع» لو فيه النسبة (كل الفروع بنفس الطريقة)، ولا بالعدد زي قبل.
    brOldIdx
      ? { label: "القديم على قد المخزون", val: (b) => oldIndex(b.old, b.pieces, b.oldShare), w: OLD_POINTS, fmt: (v) => (v == null ? "—" : `${Math.round(v * 100)}%`),
          goal: (b, top) => `القديم يولّي ${Math.min(100, Math.floor(top * (b.oldShare ?? 0) * 100) + 1)}% من بيعه على الأقل (توا ${oldTxt(b.old, b.pieces, b.oldShare)})` }
      : { label: "قطع قديمة", val: (b) => b.old ?? null, w: OLD_POINTS, fmt: (v) => String(v ?? "—"),
          goal: (b, top) => `يبيع ${pcsTxt(Math.floor(top) + 1)} من البضاعة القديمة على الأقل (بدل ${b.old ?? 0})` },
    // آخر القائمة: ترتيب البنود اللي قبل يقعد زي ما هو (pathToWin يكسر التعادل بالبند رقم 1 = تسجيل الزبون).
    { label: "الوزن", val: (b) => b.grams, w: VOLUME_POINTS, fmt: (v) => (v == null ? "—" : `${fmtG(v)} جم`),
      goal: (b, top) => `يبيع أكثر من ${fmtG(top)} جم (بدل ${fmtG(b.grams)})` },
    { label: "عدد الفواتير", val: (b) => b.invoices, w: VOLUME_POINTS, fmt: (v) => String(v ?? "—"),
      goal: (b, top) => `يبيع ${invTxt(Math.floor(top) + 1)} على الأقل (بدل ${b.invoices})` },
  ];
  const branchTotal = totalOf(branches, branchCrits);

  const mgrs = people.filter((p) => p.manager);
  // فريق المشرف = موظفينه بس (المالك، ديسمبر 2026: ينحسب على فريقه، مش على بيعه هو).
  const team = (p: AwardPerson) => people.filter((x) => x.code === p.code && !x.manager);
  const teamInv = (p: AwardPerson) => team(p).reduce((a, x) => a + x.invoices, 0);
  const teamRecN = (p: AwardPerson) => team(p).reduce((a, x) => a + recPts(x), 0);
  const teamRec = (p: AwardPerson) => rate(teamRecN(p), teamInv(p));
  const teamCardsN = (p: AwardPerson) => team(p).reduce((a, x) => a + x.cards, 0);
  const teamRetN = (p: AwardPerson) => team(p).reduce((a, x) => a + x.returners, 0);
  const teamNewN = (p: AwardPerson) => team(p).reduce((a, x) => a + newOf(x), 0);
  const teamOldN = (p: AwardPerson) => (team(p).some((x) => x.old != null) ? team(p).reduce((a, x) => a + (x.old ?? 0), 0) : null);
  const teamPcs = (p: AwardPerson) => team(p).reduce((a, x) => a + (x.pieces ?? 0), 0);
  const teamOldIdx = (p: AwardPerson) => oldIndex(teamOldN(p), teamPcs(p), p.oldShare);
  const mOldIdx = people.some((p) => p.manager && teamOldIdx(p) != null);
  const teamOn = (p: AwardPerson) => branches.find((b) => b.code === p.code)?.onTime ?? null;
  const brOf = (p: AwardPerson) => branches.find((x) => x.code === p.code) ?? null;
  const brGrowth = (p: AwardPerson) => { const b = brOf(p); return b ? growthOf(b) : null; };
  const teamRecPct = (p: AwardPerson) => pctOf(teamRecN(p), teamInv(p));
  const teamCardPct = (p: AwardPerson) => loyaltyScore(teamCardsN(p), team(p).reduce((a, x) => a + phoneInv(x), 0));
  const closedTxt = (v: number | null) => (v == null ? "—" : v >= 0 ? `سكّر ${Math.round(v * 100)}% من الناقص` : `نزل ${Math.round(-v * 100)}%`);
  /** الهدف: النسبة اللي يوصلها فريقه باش يسكّر top من الناقص. */
  const reach = (base: number | null | undefined, top: number) => (base == null ? "—" : `${Math.min(100, Math.ceil(base + top * Math.max(5, 100 - base)))}%`);
  const improveCrit = (label: string, w: number, now: (p: AwardPerson) => number | null, key: "rec" | "cards" | "onTime", what: string): Crit<AwardPerson> => ({
    label, w, val: (p) => (teamInv(p) >= MIN_INV ? gapClosed(now(p), p.teamBase?.[key] ?? null) : null), fmt: closedTxt,
    goal: (p, top) => `فريقه ${what} ${reach(p.teamBase?.[key], top)} (كان ${pc(p.teamBase?.[key] ?? null)} قبل، وتوا ${pc(now(p))})`,
  });
  // بيعه هو (20 من 100): أقل من 5 فواتير تنحسب على 5 (فاتورة وحدة مسجّلة = 20% مش 100%)، واللي ما باعش صفر.
  // وزنه هو مع نصيبه من البيعة المشتركة («اشرف و محمد») — المشرف يبيع فيها، وهي برا جوايز الموظفين بس.
  const ownG = (p: AwardPerson) => p.grams + (p.joint ?? 0);
  const ownPct = (n: number, p: AwardPerson) => (n / Math.max(p.invoices, MIN_INV)) * 100;
  // 📈 كم زادت نقاط موظف في «أحسن موظف» على الشهر اللي فات (null = ما عندهش نقاط في واحد منهم).
  const rise = (p: AwardPerson) => { const r = riseMap?.get(p.id); return r ? r.now - r.before : null; };
  const teamRise = (p: AwardPerson) => avg(team(p).map(rise));
  const teamOldMgr = (p: AwardPerson) => oldIndex(teamOldN(p), teamPcs(p), p.oldShare ?? brOf(p)?.oldShare ?? null);
  const managerCrits: Crit<AwardPerson>[] = [
    improveCrit("فريقه تحسّن في تسجيل الزبون", MGR_POINTS.rec, (p) => (p.teamNow ? p.teamNow.rec : teamRecPct(p)), "rec", "يسجّل الزبون في"),
    improveCrit("فريقه تحسّن في بطاقة الولاء", MGR_POINTS.cards, (p) => (p.teamNow ? p.teamNow.cards : teamCardPct(p)), "cards", "يبيع ببطاقة الولاء في"),
    improveCrit("فريقه تحسّن في الفواتير في وقتها", MGR_POINTS.onTime, (p) => (p.teamNow ? p.teamNow.onTime : teamOn(p)), "onTime", "يسجّل فواتيره في وقتها في"),
    { label: "موظفينه تحسّنوا", val: teamRise, w: MGR_POINTS.rise, fmt: (v) => (v == null ? "—" : `${v >= 0 ? "+" : "−"}${Math.abs(Math.round(v))} نقطة`),
      goal: (p, top) => `موظفينه يزيدوا ${Math.floor(top) + 1} نقطة على الشهر اللي فات في المتوسط (توا ${r0(teamRise(p))})` },
    { label: "القديم على قد مخزون فرعه", val: teamOldMgr, w: MGR_POINTS.old, fmt: (v) => (v == null ? "—" : `${Math.round(v * 100)}%`),
      goal: (p, top) => `فريقه يبيع القديم أكثر: ${Math.min(100, Math.floor(top * (p.oldShare ?? brOf(p)?.oldShare ?? 0) * 100) + 1)}% من بيعه على الأقل (توا ${oldTxt(teamOldN(p), teamPcs(p), p.oldShare ?? brOf(p)?.oldShare)})` },
    { label: "أضعف موظف في فريقه", val: (p) => p.teamFloor ?? null, w: MGR_POINTS.floor, max: 100, fmt: (v) => (v == null ? "—" : `${Math.round(v)} من 100`),
      goal: (p, top) => `أضعف موظف عنده يوصل ${Math.min(100, Math.floor(top) + 1)} نقطة في «أحسن موظف» (توا ${p.teamFloor == null ? "—" : Math.round(p.teamFloor)})` },
    { label: "تقييم موظفينه ليه", val: (p) => p.evalFinal, max: 5, w: MGR_POINTS.eval, fmt: (v) => (v == null ? "ما اتقيّمش" : v.toFixed(1)),
      goal: (p, top) => `موظفينه يقيّموه ${moreThan(top, 5, (v) => v.toFixed(1))} من 5 (${p.evalFinal == null ? "ما قيّموهش لين توا" : `بدل ${p.evalFinal.toFixed(1)}`})` },
    { label: "وزن بيعه هو", val: ownG, w: MGR_POINTS.ownGrams, fmt: (v) => (v == null ? "—" : `${fmtG(v)} جم`),
      goal: (p, top) => `يبيع هو أكثر من ${fmtG(top)} جم (بدل ${fmtG(ownG(p))})` },
    { label: "فواتيره هو", val: (p) => p.invoices, w: MGR_POINTS.ownInv, fmt: (v) => String(v ?? "—"),
      goal: (p, top) => `يبيع هو ${invTxt(Math.floor(top) + 1)} على الأقل (بدل ${p.invoices})` },
    { label: "يسجّل الزبون في فواتيره هو", val: (p) => ownPct(recPts(p), p), max: 100, w: MGR_POINTS.ownRec, fmt: pc,
      goal: (p, top) => `يسجّل الزبون في ${Math.min(p.invoices, Math.floor((top / 100) * p.invoices) + 1)} من فواتيره (${p.invoices})` },
    { label: "يبيع ببطاقة الولاء هو", val: (p) => loyaltyScore(p.cards, phoneInv(p)), max: 100, w: MGR_POINTS.ownCards, fmt: (v) => (v == null ? "—" : `${Math.round(v)} من 100`),
      goal: () => `يبيع لزباين عندهم البطاقة في ${LOYALTY_TARGET}% من فواتيره اللي فيها رقم` },
  ];
  const mRaw = totalOf(mgrs, managerCrits);
  const mMax = maxPts(managerCrits);
  // البند اللي ما عندهش رقم (المشرف اللي ما يبيعش، اللي موظفينه ما قيّموهش لين توا، ولا ما فيش أرقام قبل) ما ينحسبش
  // عليه — الباقي يتكبّر للـ100، زي تقييم الموظف اللي ما اتقيّمش.
  const mHave = (p: AwardPerson) => managerCrits.reduce((a, c) => a + (c.val(p) == null ? 0 : (c.w ?? CRIT_POINTS)), 0);
  const managerScale = (p: AwardPerson, raw: number) => { const h = mHave(p); return h >= mMax || h <= 0 ? raw : Math.round((raw * mMax) / h); };
  const managerTotal = (p: AwardPerson) => managerScale(p, mRaw(p));

  // «أكثر فرع تطوّر»: الفرع قدام نفسه في 5 حاجات (IMP_POINTS).
  const invRatio = (b: AwardBranch) => (b.prevInvoices ? b.invoices / b.prevInvoices : null);
  const brImp = (key: "rec" | "cards" | "onTime") => (b: AwardBranch) => gapClosed(b.ratesNow?.[key] ?? null, b.ratesBase?.[key] ?? null);
  const brImpCrit = (label: string, w: number, key: "rec" | "cards" | "onTime", what: string): Crit<AwardBranch> => ({
    label, w, val: brImp(key), fmt: closedTxt,
    goal: (b, top) => `${what} ${reach(b.ratesBase?.[key], top)} (كان ${pc(b.ratesBase?.[key] ?? null)} قبل، وتوا ${pc(b.ratesNow?.[key] ?? null)})`,
  });
  const improvedCrits: Crit<AwardBranch>[] = [
    { label: "الوزن قدام عادته", val: growthRatio, w: IMP_POINTS.grams, fmt: sgR,
      goal: (b, top) => `يبيع أكثر من ${fmtG(b.prevGrams * top)} جم (على قد عادته كان يبيع ${fmtG(b.prevGrams)}، يعني ${sgR(top)})` },
    { label: "الفواتير قدام عادتها", val: invRatio, w: IMP_POINTS.invoices, fmt: sgR,
      goal: (b, top) => `يبيع ${invTxt(Math.floor((b.prevInvoices ?? 0) * top) + 1)} على الأقل (على قد عادته ${Math.round(b.prevInvoices ?? 0)}، وتوا ${b.invoices})` },
    brImpCrit("تحسّن في تسجيل الزبون", IMP_POINTS.rec, "rec", "يسجّل الزبون في"),
    brImpCrit("تحسّن في بطاقة الولاء", IMP_POINTS.cards, "cards", "يبيع ببطاقة الولاء في"),
    brImpCrit("تحسّن في الفواتير في وقتها", IMP_POINTS.onTime, "onTime", "يسجّل فواتيره في وقتها في"),
  ];
  const improvedTotal = totalOf(branches, improvedCrits);

  const pool = people.filter((p) => !p.manager && p.invoices >= MIN_INV);
  // الأكبر بين كل الموظفين (ثابت في كل الجوايز).
  const maxG = Math.max(0, ...pool.map((p) => p.grams)) || 1;
  const maxI = Math.max(0, ...pool.map((p) => p.invoices)) || 1;
  // كم زبون رجع وكم جديد: أعداد قدام الأكبر بين الموظفين (بنسبة صغيرة).
  const maxRet = Math.max(0, ...pool.map((p) => p.returners)) || 1;
  const maxNew = Math.max(0, ...pool.map(newOf)) || 1;
  const custPart = (ret: number, nw: number) => CUSTOMER_SHARE * Math.min(1, ret / maxRet) + CUSTOMER_SHARE * Math.min(1, nw / maxNew);
  // «أحسن موظف»: من مكان واحد (employeeScorer) — المتصدرون يستعملوه زادة.
  const empScore = employeeScorer(pool).score;
  // بطاقة الولاء في المبيعات: نسبة فواتيره لزباين عندهم بطاقة، قدام أحسن نسبة بين الموظفين.
  const maxCR = Math.max(0, ...pool.map((p) => rate(p.cards, p.invoices) ?? 0)) || 1;
  // تسجيل الزبون في المبيعات: نسبة فواتيره المسجّلة (اسم ورقم كاملة، اسم بس نص، رقم بس ربع) قدام أحسن نسبة.
  const maxRR = Math.max(0, ...pool.map((p) => rate(recPts(p), p.invoices) ?? 0)) || 1;
  const salesScoreWith = (x: AwardPerson, inv: number, cards: number, mi: number, mc: number) =>
    SALES_INV_SHARE * (inv / mi) + SALES_WEIGHT_SHARE * (x.grams / maxG)
    + SALES_LOYALTY_SHARE * (mc >= 0 ? (loyaltyScore(cards, phoneInv(x) + Math.max(0, inv - x.invoices)) ?? 0) / 100 : 0)
    + SALES_REC_SHARE * Math.min(1, (inv > 0 ? recPts(x) / inv : 0) / maxRR) + custPart(x.returners, newOf(x));
  const salesScore = (p: AwardPerson) => salesScoreWith(p, p.invoices, p.cards, maxI, maxCR);
  /**
   * كم فاتورة زيادة يحتاج باش يعدّي الفايز في المبيعات (بنفس وزنه): plain = بنفس بطاقاته، loyal = لو يبيع لزباين
   * عندهم بطاقة الولاء بنفس نسبة الفايز (null لو ما يقصّرش الطريق).
   */
  const invNeeded = (p: AwardPerson, w: AwardPerson) => {
    const find = (cardsAt: (inv: number) => number) => {
      for (let n = 1; n <= 300; n++) {
        const inv = p.invoices + n, c = Math.min(inv, cardsAt(inv));
        const mi = Math.max(maxI, inv), mc = Math.max(maxCR, c / inv);
        const a = Math.round(salesScoreWith(p, inv, c, mi, mc) * 100), b = Math.round(salesScoreWith(w, w.invoices, w.cards, mi, mc) * 100);
        if (a > b || (a === b && p.grams > w.grams)) return { n, cards: c };
      }
      return null;
    };
    const plain = find(() => p.cards);
    const wRate = rate(w.cards, w.invoices) ?? 0;
    const loyal = wRate > (rate(p.cards, p.invoices) ?? 0) ? find((inv) => Math.max(p.cards, Math.ceil(wRate * inv))) : null;
    return { plain, loyal: loyal && (!plain || loyal.n < plain.n) ? loyal : null };
  };
  /** «23 فاتورة زيادة (يوصل 61) — ولا 8 فواتير بس لو يبيع لزباين عندهم بطاقة الولاء في 10 من 46 (زي الفايز)». */
  const salesNeedTxt = (p: AwardPerson, w: AwardPerson) => {
    const { plain, loyal } = invNeeded(p, w);
    if (!plain && !loyal) return null;
    const a = plain ? `${invTxt(plain.n)} زيادة (يوصل ${p.invoices + plain.n})` : "";
    const b = loyal ? `${plain ? " — ولا " : ""}${invTxt(loyal.n)}${plain ? " بس" : " زيادة"} لو يبيع لزباين عندهم بطاقة الولاء في ${loyal.cards} من ${p.invoices + loyal.n} (زي الفايز)` : "";
    return a + b;
  };
  // الترتيب العام للموظفين: متوسط «أحسن موظف» و«أحسن موظف مبيعات»، كل وحدة قدام الأحسن فيها — الجودة والكمية مع بعض.
  const topOf = (f: (p: AwardPerson) => number | null) => Math.max(0, ...pool.map((p) => f(p) ?? 0)) || 1;
  const [topE, topS] = [topOf(empScore), topOf(salesScore)];
  const overall = (p: AwardPerson) => (p.manager || p.invoices < MIN_INV ? null
    : avg([(empScore(p) ?? 0) / topE, salesScore(p) / topS]));
  return { branchCrits, branchTotal, improvedCrits, improvedTotal, invRatio, mgrs, team, teamRec, teamCardsN, teamRetN, teamNewN, teamOldN, teamInv, teamOn, brGrowth, managerCrits, managerTotal, managerScale, teamRise, ownG, pool, maxG, maxI,
    empScore, salesScore, salesNeedTxt, overall, topE, topS, rise };
}

/**
 * أقل تحسينات (معيار بمعيار) تخلّي x يعدّي w في نقاط الترتيب: كل مرة نختار المعيار اللي يزيد الفرق أكثر لو
 * x ولّى الأول فيه. يرجّع الأهداف بالأرقام، ولا null لو حتى لو ولّى الأول في كل حاجة ما يعدّيش.
 */
function pathToWin<T>(xs: T[], crits: Crit<T>[], x: T, w: T, tieIdx: number, scale: (t: T, raw: number) => number = (_t, raw) => raw): string[] | null {
  const ov = new Map<number, number>();
  const val = (t: T, i: number) => (t === x && ov.has(i) ? ov.get(i)! : crits[i].val(t));
  const wins = () => {
    const tot = totalOf(xs, crits, val);
    const a = scale(x, tot(x)), b = scale(w, tot(w));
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
      // بالنسبة للأحسن: اللي يساوي الأحسن ياخذ النقاط كاملة — فلو الأحسن واصل للآخر (100%، 5 من 5) يكفي يساويه.
      const target = crits[i].max != null && top >= crits[i].max! ? crits[i].max! : top + 1e-6;
      const cur = crits[i].val(x);
      if (cur != null && cur >= target) continue;
      ov.set(i, target);
      const tot = totalOf(xs, crits, val);
      const g = scale(x, tot(x)) - scale(w, tot(w));
      ov.delete(i);
      if (g > gain) { gain = g; pick = i; pickTop = top; }
    }
    if (pick < 0) return null;
    ov.set(pick, crits[pick].max != null && pickTop >= crits[pick].max! ? crits[pick].max! : pickTop + 1e-6);
    steps.push(crits[pick].goal(x, pickTop));
  }
  return steps;
}

export function computeAwards(branches: AwardBranch[], people: AwardPerson[], opts: { rise?: RiseMap } = {}): Award[] {
  const out: Award[] = [];
  const bName = (code: string) => branches.find((b) => b.code === code)?.name ?? code;
  const S = scoring(branches, people, opts.rise);

  // أحسن فرع
  const total = S.branchTotal;
  const [bb, b2] = best(branches, total, (b) => rate(recPts(b), b.invoices) ?? 0);
  out.push({
    key: "branch", title: "أحسن فرع", icon: "🏆", winner: bb?.name ?? null, branch: bb?.name ?? null, members: bb?.team ?? [], code: bb?.code ?? null,
    runnerUp: b2 ? `${b2.name} (${ptsTxt(total(b2))})` : null,
    close: nearOf(branches, total, bb).map((b) => ({ name: b.name, branch: b.name, award: "أحسن فرع",
      note: `${ptsTxt(total(b))} والفايز ${ptsTxt(bb ? total(bb) : 0)}${bb && total(b) === total(bb) ? " (تعادل — الفايز يسجّل الزبون أكثر)" : ""}` })),
    why: bb ? `${ptsTxt(total(bb))} من ${maxPts(S.branchCrits)}: باع ${fmtG(bb.grams)} جم في ${invTxt(bb.invoices)}، تطوّر ${sgR(growthMixed(bb))} على عادته${bb.growthMix && bb.prevInvoices ? ` (الوزن ${sg(growthOf(bb))} والفواتير ${sgR(bb.invoices / bb.prevInvoices)})` : ""}، الزبون مسجّل في ${bb.rec} من ${bb.invoices} فاتورة، `
      + `بطاقة الولاء في ${bb.cards} من ${bb.invoices}، الفواتير في وقتها ${pc(bb.onTime)}، الرد في الواتساب ${bb.waPct == null ? "— (ارفع ملف الواتساب)" : pc(bb.waPct)}، `
      + `زباين رجعوله ${bb.returners} وجدد ${newOf(bb)}${bb.old != null ? `، وباع ${pcsTxt(bb.old)} من البضاعة القديمة` : ""}.` : "ما فيش أرقام كافية.",
  });

  // أكثر فرع تطوّر: الفرع قدام نفسه (من 100) — الوزن والفواتير قدام عادته، والجودة قدام الثلاث شهور اللي قبل.
  const imp = S.improvedTotal;
  const recOk = (b: AwardBranch) => (rate(recPts(b), b.invoices) ?? 0) >= MIN_REC;
  const eligible = branches.filter((b) => b !== bb && recOk(b));
  const [bi, bi2] = best(eligible, imp, (b) => growthRatio(b) ?? 0);
  const impLine = (b: AwardBranch) => `الوزن ${fmtG(b.grams)} جم قدام عادته ${fmtG(b.prevGrams)} (${sg(growthOf(b))})، `
    + `الفواتير ${b.invoices} قدام عادتها ${Math.round(b.prevInvoices ?? 0)} (${sgR(S.invRatio(b))})، `
    + `تسجيل الزبون ${pc(b.ratesBase?.rec ?? null)} ← ${pc(b.ratesNow?.rec ?? null)}، بطاقة الولاء ${pc(b.ratesBase?.cards ?? null)} ← ${pc(b.ratesNow?.cards ?? null)}، `
    + `في وقتها ${pc(b.ratesBase?.onTime ?? null)} ← ${pc(b.ratesNow?.onTime ?? null)}`;
  out.push({
    key: "improved", title: "أكثر فرع تطوّر", icon: "📈", winner: bi?.name ?? null, branch: bi?.name ?? null, members: bi?.team ?? [], code: bi?.code ?? null,
    runnerUp: bi2 ? `${bi2.name} (${ptsTxt(imp(bi2))})` : null,
    close: [
      ...nearOf(eligible, imp, bi)
        .map((b) => ({ name: b.name, branch: b.name, award: "أكثر فرع تطوّر", note: `${ptsTxt(imp(b))} والفايز ${ptsTxt(bi ? imp(bi) : 0)}` })),
      // تطوّر أكثر من الفايز لكن ما يسجّلش الزباين: لو يسجّل الشهر الجاي ياخذها.
      ...branches.filter((b) => b !== bb && b !== bi && !recOk(b) && imp(b) > (bi ? imp(bi) : 0))
        .map((b) => ({ name: b.name, branch: b.name, award: "أكثر فرع تطوّر",
          note: `${ptsTxt(imp(b))} (أكثر من الفايز) لكن سجّل الزبون في ${recTxt(b)} فاتورة بس — لو يسجّل ${Math.round(MIN_REC * 100)}% ياخذها` })),
    ],
    why: bi ? `${ptsTxt(imp(bi))} من ${maxPts(S.improvedCrits)} قدام نفسه: ${impLine(bi)}.` : "—",
  });

  // أحسن مشرف
  const { mgrs, teamRec, teamOn, brGrowth } = S;
  const mtotal = S.managerTotal;
  const [bm, bm2] = best(mgrs, mtotal, (p) => teamRec(p) ?? 0);
  out.push({
    key: "manager", title: "أحسن مشرف", icon: "👔", winner: bm?.name ?? null, branch: bm ? bName(bm.code) : null, members: bm ? [bm.name] : [], code: bm?.code ?? null,
    runnerUp: bm2 ? `${bm2.name} (${ptsTxt(mtotal(bm2))})` : null,
    close: nearOf(mgrs, mtotal, bm, (p) => teamRec(p) ?? 0).map((p) => ({ name: p.name, branch: bName(p.code), award: "أحسن مشرف",
      note: `${ptsTxt(mtotal(p))} والفايز ${ptsTxt(bm ? mtotal(bm) : 0)}${bm && mtotal(p) === mtotal(bm) ? " (تعادل — فريق الفايز يسجّل الزباين أكثر)" : ""}` })),
    why: bm ? `${ptsTxt(mtotal(bm))} من 100. فريقه قدام الثلاث شهور اللي قبل: تسجيل الزبون ${pc(bm.teamBase?.rec ?? null)} ← ${pc(bm.teamNow ? bm.teamNow.rec : (teamRec(bm) ?? 0) * 100)}، `
      + `بطاقة الولاء ${pc(bm.teamBase?.cards ?? null)} ← ${pc(bm.teamNow ? bm.teamNow.cards : pctOf(S.teamCardsN(bm), S.teamInv(bm)))}، في وقتها ${pc(bm.teamBase?.onTime ?? null)} ← ${pc(bm.teamNow ? bm.teamNow.onTime : teamOn(bm))}؛ `
      + `موظفينه ${S.teamRise(bm) == null ? "ما فيش مقارنة بالشهر اللي فات" : `زادوا ${sgN(S.teamRise(bm))} نقطة في المتوسط`}، أضعف موظف عنده ${bm.teamFloor == null ? "—" : Math.round(bm.teamFloor)} من 100، `
      + `وموظفينه قيّموه ${bm.evalFinal == null ? "—" : bm.evalFinal.toFixed(1)} من 5. `
      + `${bm.invoices ? `باع هو ${invTxt(bm.invoices)} و${fmtG(S.ownG(bm))} جم` : `ما باعش هو${bm.joint ? ` (غير ${fmtG(bm.joint)} جم مشتركة)` : ""}`}.` : "ما فيش مشرفين مربوطين.",
  });

  // الموظفين: جايزة وحدة لكل واحد — من الأكبر (أحسن موظف) للأصغر (المبيعات).
  const used = new Set<string>();
  const emps = () => S.pool.filter((p) => !used.has(p.id));
  const gTxt = (p: AwardPerson) => `${fmtG(p.grams)} جم`;
  const oTxt = (p: AwardPerson) => (p.old != null ? `، و${pcsTxt(p.old)} من البضاعة القديمة` : "");
  // نقاط الموظفين من 100 بأرقام كاملة — الجايزة تنحسم على الرقم اللي يبان (والتعادل بقاعدة مكتوبة).
  const i100 = (f: (p: AwardPerson) => number | null) => (p: AwardPerson) => { const v = f(p); return v == null ? null : Math.round(v * 100); };
  const empScore = i100(S.empScore), salesScore = i100(S.salesScore);
  const tieTxt = (a: number | null, b: number | null, why: string) => (a != null && a === b ? ` (تعادل — ${why})` : "");
  const [be, be2] = best(emps(), empScore, (p) => p.invoices);
  if (be) used.add(be.id);
  out.push({
    key: "employee", title: "أحسن موظف", icon: "⭐", winner: be?.name ?? null, branch: be ? bName(be.code) : null, members: be ? [be.name] : [],
    runnerUp: be2 ? `${be2.name} (${empScore(be2) ?? 0})` : null,
    close: nearOf(emps(), empScore, be, (p) => p.invoices).map((p) => ({ name: p.name, branch: bName(p.code), award: "أحسن موظف",
      note: `${empScore(p) ?? 0} من 100 والفايز ${(be && empScore(be)) ?? 0}${tieTxt(empScore(p), be && empScore(be), "الفايز باع فواتير أكثر")}` })),
    why: be ? `${empScore(be) ?? 0} من 100: سجّل الزبون في ${recTxt(be)}، ${be.cards ? `${invTxt(be.cards)} لزباين عندهم بطاقة الولاء` : "ولا فاتورة لزبون عنده بطاقة الولاء"}، في وقتها ${pc(be.onTime)}، `
      + `تقييم مشرفه ${be.evalFinal == null ? "—" : be.evalFinal.toFixed(1)} من 5، باع ${invTxt(be.invoices)} و${gTxt(be)}، وزباين رجعوله ${be.returners} وجدد ${newOf(be)}${oTxt(be)}.` : "—",
  });

  const [bs, bs2] = best(emps(), salesScore, (p) => p.grams);
  if (bs) used.add(bs.id);
  const cTxt = (p: AwardPerson) => (p.cards ? `${p.cards} منها ببطاقة الولاء` : "ولا وحدة ببطاقة الولاء");
  const invShare = Math.round(SALES_INV_SHARE * 100);
  out.push({
    key: "sales", title: "أحسن موظف مبيعات", icon: "💰", winner: bs?.name ?? null, branch: bs ? bName(bs.code) : null, members: bs ? [bs.name] : [],
    runnerUp: bs2 ? `${bs2.name} (${invTxt(bs2.invoices)}، ${gTxt(bs2)}، ${cTxt(bs2)})` : null,
    close: nearOf(emps(), salesScore, bs, (p) => p.grams).map((p) => {
      const need = bs ? S.salesNeedTxt(p, bs) : null;
      return { name: p.name, branch: bName(p.code), award: "أحسن موظف مبيعات",
        note: `${invTxt(p.invoices)} و${gTxt(p)}، ${cTxt(p)} — الفايز ${invTxt(bs?.invoices ?? 0)} و${bs ? `${gTxt(bs)}، ${cTxt(bs)}` : "—"}${tieTxt(salesScore(p), bs && salesScore(bs), "الفايز باع وزن أكثر")}${need ? ` — ناقصه ${need} باش يفوز` : ""}` };
    }),
    why: bs ? `${invTxt(bs.invoices)} و${gTxt(bs)}، و${cTxt(bs)}، وزباين رجعوله ${bs.returners} وجدد ${newOf(bs)}. `
      + `الحسبة ${invShare}% عدد الفواتير و${Math.round(SALES_WEIGHT_SHARE * 100)}% الوزن و${Math.round(SALES_LOYALTY_SHARE * 100)}% بطاقة الولاء `
      + `و${Math.round(SALES_REC_SHARE * 100)}% تسجيل الزبون و${Math.round(CUSTOMER_SHARE * 100)}% الزباين اللي رجعوا و${Math.round(CUSTOMER_SHARE * 100)}% الجدد — الفواتير أول، بعدها الوزن.` : "—",
  });

  // 📈 أكثر واحد تحسّن: أكثر واحد زادت نقاطه في «أحسن موظف» على الشهر اللي فات — كل واحد ينقارن بروحه.
  // يدخلها اللي عنده نقاط في الشهرين (5 فواتير وفوق)، والزيادة فوق الصفر. التعادل: الأكثر فواتير.
  const riseTxt = (v: number | null) => (v == null ? "—" : `${v >= 0 ? "+" : "−"}${Math.abs(v)}`);
  const risePool = () => emps().filter((p) => (S.rise(p) ?? 0) > 0);
  const [br, br2] = best(risePool(), S.rise, (p) => p.invoices);
  if (br) used.add(br.id);
  const rb = br ? opts.rise?.get(br.id) : undefined;
  out.push({
    key: "rising", title: "أكثر واحد تحسّن", icon: "📈", winner: br?.name ?? null, branch: br ? bName(br.code) : null, members: br ? [br.name] : [],
    runnerUp: br2 ? `${br2.name} (${riseTxt(S.rise(br2))})` : null,
    close: nearOf(risePool(), S.rise, br, (p) => p.invoices).map((p) => ({ name: p.name, branch: bName(p.code), award: "أكثر واحد تحسّن",
      note: `${riseTxt(S.rise(p))} نقطة على الشهر اللي فات، والفايز ${riseTxt(br ? S.rise(br) : null)}` })),
    why: br && rb ? `${riseTxt(S.rise(br))} نقطة في «أحسن موظف» على الشهر اللي فات (من ${rb.before} لـ ${rb.now}، بلا تقييم المشرف).`
      : opts.rise?.size ? "ما حد زادت نقاطه على الشهر اللي فات." : "تبدا لما يكون فيه شهر قبله بأسماء البائعين.",
  });

  return out;
}

export type Thanks = {
  name: string; branch: string | null; notes: string[]; /** الجوايز اللي خذاها (فاضي = ما خذاش). */ won: string[];
  /** ملاحظاته (للي في «يستحقوا الشكر»): نقاط الضعف بالأرقام، وشن كان يخلّيه يربح — من improvements. */
  problems: string[]; toWin: string[];
};
/**
 * اللي قربوا من أي جايزة — الاسم مرة وحدة، ومعاه كل الجوايز اللي قرب منها. يتقسموا:
 * thanks = ما خذوش حتى جايزة (يستحقوا الشكر)، و winners = خذوا جايزة (هم ولا فرعهم) وقربوا من ثانية (ملاحظات).
 * لو جات people: صاحب أكثر وزن (موظف ولا مشرف) يستحق الشكر حتى لو مش قريب من جايزة. ولو جات imp: كل واحد في
 * «يستحقوا الشكر» تتكتبله ملاحظاته.
 */
export function thanksList(awards: Award[], extra: { people?: AwardPerson[]; branches?: AwardBranch[]; imp?: Improve[] } = {}): { thanks: Thanks[]; winners: Thanks[] } {
  const wonOf = (name: string) => awards.filter((a) => a.winner === name || a.members.includes(name)).map((a) => a.title);
  const bName = (code: string) => extra.branches?.find((b) => b.code === code)?.name ?? code;
  const m = new Map<string, Thanks>();
  const entry = (name: string, branch: string | null) => m.get(name) ?? { name, branch, notes: [], won: wonOf(name), problems: [], toWin: [] };
  // أكثر وزن: أول سطر في ملاحظاته (الجهد ينشكر قدام الكل).
  const byG = (extra.people ?? []).filter((p) => p.grams > 0).sort((a, b) => b.grams - a.grams);
  if (byG[0]) {
    const [top, next] = byG;
    const e = entry(top.name, bName(top.code));
    e.notes.push(`🏋️ أكثر وزن الشهر هذا: ${fmtG(top.grams)} جم في ${invTxt(top.invoices)}${next ? ` (بعده ${next.name} ${fmtG(next.grams)} جم)` : ""}`);
    m.set(top.name, e);
  }
  for (const a of awards) for (const c of a.close) {
    const e = entry(c.name, c.branch);
    e.notes.push(`${c.award}: ${c.note}`);
    m.set(c.name, e);
  }
  const all = [...m.values()];
  const thanks = all.filter((t) => !t.won.length).map((t) => {
    const im = extra.imp?.find((x) => x.name === t.name);
    return im ? { ...t, problems: im.problems, toWin: im.toWin } : t;
  });
  // صاحب أكثر وزن لو خذا جايزة ما يطلعش في «ملاحظات» إلا لو قرب من جايزة ثانية.
  const winners = all.filter((t) => t.won.length && t.notes.some((n) => !n.startsWith("🏋️")));
  return { thanks, winners };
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

// ===== «برا الجوايز»: المحاسب والعمال =====
/**
 * ناس ما يبيعوش (المحاسب، العمال): ما يدخلوش في تقسيم جايزة الفرع — لو دخلوا الفرع اللي فيه محاسب يتضرّ
 * (3,000 على 4 = 750 بدل 1,000 لكل بياع). ياخذوا من برا الميزانية:
 *   «لما فرعه يربح» (branch_win): في كل جايزة فرع يربحها فرعه (أحسن فرع، أكثر فرع تطوّر) ياخذ نصيب بياع من فريقه
 *     — ولا المبلغ المحدد لو فيه.
 *   «ثابت» (fixed): نفس المبلغ كل شهر.
 */
export type AwardExtra = {
  id: string; name: string; code: string; mode: "branch_win" | "fixed"; amount: number | null;
  /** حسابه في أمارسوفت لو يبيع (غازي وهو مريض): بيعه يقعد للفرع، لكن برا تقسيم الفرع وبرا جوايز الموظفين والمشرفين. */
  sman?: string | null;
  /** مشرف الفرع المريض (غازي): ياخذ برضو من «أحسن مشرف» لو اللي مكانه ربحها بأرقام فرعه — نفس مبلغ الفايز، من برا الميزانية. */
  manager?: boolean;
  /** مكافأة شهر واحد بس («YYYY-MM»، المالك 31 ديسمبر 2026): للي ما خذاش جايزة. فاضي = كل شهر. */
  period?: string | null;
  /** سبب المكافأة — يبان في الاجتماع. */
  reason?: string | null;
};
/** اللي يخصّوا شهر الصفحة: الدايمين + مكافآت الشهر هذا بس. */
export const extrasFor = (extras: AwardExtra[] | undefined, month: string | null) =>
  (extras ?? []).filter((x) => !x.period || x.period === month);
/** البياعين اللي «برا الجوايز» («فرع|حساب») — يطلعوا من الفريق ومن الجوايز الشخصية. */
export const extraSellerIds = (extras: AwardExtra[] | undefined) =>
  new Set((extras ?? []).filter((x) => x.sman).map((x) => `${x.code}|${x.sman}`));
/**
 * اللي برا الجوايز الشخصية زادة: بياع ولا مشرف مريض (manager) في «برا الجوايز». المشرف العادي (غازي، المالك 31 ديسمبر 2026)
 * نصيبه من جايزة الفرع بس هو اللي برا الميزانية — فرعه فيه أربعة، فالجايزة تقعد على ثلاثة زي باقي الفروع — وينافس على
 * «أحسن مشرف» زي غيره.
 */
export const personalOutIds = (extras: AwardExtra[] | undefined, managers: Set<string>) => {
  const sick = extraSellerIds(extras?.filter((x) => x.manager));
  return new Set([...extraSellerIds(extras)].filter((id) => sick.has(id) || !managers.has(id)));
};
export const BRANCH_AWARD_KEYS: AwardKey[] = ["branch", "improved"];
export function extrasPay(extras: AwardExtra[], money: { key: AwardKey; title: string; code?: string | null; amount: number; each: number }[]) {
  return extras.map((x) => {
    const from = x.mode === "fixed"
      ? (x.amount ? [{ key: null as AwardKey | null, title: x.period ? "مكافأة الشهر" : "ثابت كل شهر", amount: Math.round(x.amount) }] : [])
      : money.filter((a) => (BRANCH_AWARD_KEYS.includes(a.key) || (x.manager && a.key === "manager")) && a.amount > 0 && a.code === x.code)
        .map((a) => ({ key: a.key as AwardKey | null, title: a.title, amount: Math.round(a.key === "manager" ? a.each : x.amount ?? a.each) }));
    return { ...x, from, total: from.reduce((s, f) => s + f.amount, 0) };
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

export type RaceKey = "employee" | "sales" | "rising";
/**
 * سباق جوايز الموظفين (للمتصدرين): نقاط كل موظف في «أحسن موظف» و«أحسن موظف مبيعات» (من 100، أرقام كاملة — نفس
 * الجوايز)، و«أكثر واحد تحسّن» (كم زادت نقاطه في «أحسن موظف» على الشهر اللي فات، +/−)، وترتيبه في كل وحدة
 * (المتعادلين: الأكثر فواتير قدام). المشرفين برا، واللي عنده أقل من MIN_INV فواتير بلا نقاط ولا ترتيب.
 */
export function employeeRaces(people: AwardPerson[], riseMap?: RiseMap): Map<string, Record<RaceKey, { score: number | null; rank: number | null }>> {
  const S = scoring([], people, riseMap);
  const i100 = (v: number | null) => (v == null ? null : Math.round(v * 100));
  const fns: Record<RaceKey, (p: AwardPerson) => number | null> = {
    employee: (p) => i100(S.empScore(p)), sales: (p) => i100(S.salesScore(p)), rising: (p) => S.rise(p),
  };
  const out = new Map<string, Record<RaceKey, { score: number | null; rank: number | null }>>();
  for (const k of ["employee", "sales", "rising"] as RaceKey[]) {
    const order = ranked(S.pool, fns[k], (p) => p.invoices);
    for (const p of people.filter((x) => !x.manager)) {
      const e = out.get(p.id) ?? ({} as Record<RaceKey, { score: number | null; rank: number | null }>);
      const i = order.indexOf(p);
      e[k] = { score: S.pool.includes(p) ? fns[k](p) : null, rank: i >= 0 ? i + 1 : null };
      out.set(p.id, e);
    }
  }
  return out;
}

/** لكل فرع ومشرف وموظف ما خذاش جايزته: نقاط الضعف، وشن كان يخلّيه يربح — بنفس حسبة الجوايز بالضبط. */
export function improvements(branches: AwardBranch[], people: AwardPerson[], awards: Award[], opts: { rise?: RiseMap } = {}): Improve[] {
  const S = scoring(branches, people, opts.rise);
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
    const g = growthOf(b), r = pctOf(recPts(b), b.invoices);
    if (g != null && g < 0) problems.push(`نزل ${sg(g)} على عادته (${fmtG(b.grams)} جم قدام ${fmtG(b.prevGrams)})`);
    if (r != null && r < WEAK.branchRec) problems.push(`سجّل الزبون في ${recTxt(b)} فاتورة بس`);
    if (b.onTime != null && b.onTime < WEAK.onTime) problems.push(`الفواتير في وقتها ${pc(b.onTime)} بس — الباقي يتسجّل بعدين من الورق`);
    if (b.waPct != null && b.waPct < WEAK.wa) problems.push(`رد على ${pc(b.waPct)} بس من طلبات القروب`);
    if (b.invoices && !b.cards) problems.push(`ولا فاتورة لزبون عنده بطاقة الولاء (0 من ${b.invoices})`);
    const toWin: string[] = [];
    if (bWin) {
      const path = pathToWin(branches, S.branchCrits, b, bWin, 1);
      toWin.push(`«أحسن فرع»: ${path ? path.join("، و") : "صعب الشهر هذا — حتى لو ولّى الأول في كل حاجة"}`);
    }
    if (b !== iWin) {
      const need: string[] = [];
      if ((r ?? 0) < MIN_REC * 100) need.push(`يسجّل الزبون في ${Math.ceil(MIN_REC * b.invoices)} من ${b.invoices} فاتورة على الأقل (شرط الجايزة)`);
      const ip = iWin ? pathToWin(branches, S.improvedCrits, b, iWin, 0) : null;
      if (iWin) need.push(ip ? ip.join("، و") : "صعب الشهر هذا");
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
    if (S.teamInv(p) && !S.teamCardsN(p)) problems.push(`فريقه ولا فاتورة لزبون عنده بطاقة الولاء (0 من ${S.teamInv(p)})`);
    if (p.evalFinal == null) problems.push("موظفينه ما قيّموهش لين توا (التقييم ناقص)");
    else if (p.evalFinal < WEAK.eval) problems.push(`موظفينه قيّموه ${p.evalFinal.toFixed(1)} من 5`);
    if (bg != null && bg < 0) problems.push(`فرعه نزل ${sg(bg)} على عادته`);
    // فواتيره هو (المشرف يبيع زي الموظفين): لو ما يسجّلش الزبون ولا ما يبيعش ببطاقة الولاء.
    const own = pctOf(recPts(p), p.invoices);
    if (p.invoices >= MIN_INV && ((own ?? 0) < WEAK.rec || !p.cards)) {
      problems.push(`فواتيره هو (${invTxt(p.invoices)}): سجّل الزبون في ${p.rec} منها${p.recName ? ` (و${p.recName} اسم بس)` : ""}، ${p.cards ? `و${p.cards} بس لزباين عندهم بطاقة الولاء` : "ولا وحدة لزبون عنده بطاقة الولاء"}`);
    }
    const toWin: string[] = [];
    if (mWin) {
      const path = pathToWin(S.mgrs, S.managerCrits, p, mWin, 0, S.managerScale);
      toWin.push(`«أحسن مشرف»: ${path ? path.join("، و") : "صعب الشهر هذا"}`);
    }
    out.push({ kind: "manager", name: p.name, branch: bName(p.code), problems, toWin, got: gotOf(p.name), weak: problems.length >= 2 });
  }

  // الموظفين
  const indiv = new Set([byKey.employee?.winner, byKey.sales?.winner, byKey.rising?.winner].filter(Boolean));
  const winnerOf = (k: AwardKey) => S.pool.find((x) => x.name === byKey[k]?.winner) ?? null;
  /**
   * أقل تحسين يخلّي score يعدّي الفايز: كل طريق لحاله (تسجيل الزبون، بطاقة الولاء، الوقت) — ولو ولا واحد يكفي،
   * الثلاثة مع بعض.
   */
  const howTo = (p: AwardPerson, score: (x: AwardPerson) => number | null, w: AwardPerson | null) => {
    if (!w) return null;
    // نفس الجايزة: أرقام كاملة من 100 — لازم يعدّيه بنقطة كاملة على الأقل.
    const W = Math.round((score(w) ?? 0) * 100);
    const beats = (x: AwardPerson) => { const v = score(x); return v != null && Math.round(v * 100) > W; };
    const alts: string[] = [];
    // أول حاجة يجيب رقم اللي عنده اسمهم بس (تطلع من «اسم بس» لـ«اسم ورقم»).
    const withRec = (c: number) => ({ ...p, rec: c, recName: Math.max(0, (p.recName ?? 0) - (c - p.rec)) });
    for (let c = p.rec + 1; c <= p.invoices; c++) if (beats(withRec(c))) { alts.push(`يسجّل الزبون في ${c} من ${p.invoices} فاتورة (بدل ${p.rec})`); break; }
    for (let c = p.cards + 1; c <= p.invoices; c++) if (beats({ ...p, cards: c })) { alts.push(`يبيع لزباين عندهم بطاقة الولاء في ${c} من ${p.invoices} فاتورة (بدل ${p.cards})`); break; }
    if (p.onTime != null) for (let o = Math.floor(p.onTime) + 1; o <= 100; o++) if (beats({ ...p, onTime: o })) { alts.push(`${o}% من فواتيره تتسجّل في وقتها (بدل ${pc(p.onTime)})`); break; }
    if (p.old != null) for (let c = p.old + 1; c <= p.old + 30; c++) if (beats({ ...p, old: c })) { alts.push(`يبيع ${pcsTxt(c)} من البضاعة القديمة (بدل ${p.old})`); break; }
    if (alts.length) return alts.join("، ولا ");
    const up = (n: number, s: number) => Math.min(p.invoices, Math.max(n, Math.ceil(((pctOf(n, p.invoices) ?? 0) + s) / 100 * p.invoices)));
    for (let s = 1; s <= 100; s++) {
      const rec = up(p.rec, s), cards = up(p.cards, s);
      const on = p.onTime == null ? null : Math.min(100, p.onTime + s);
      if (beats({ ...withRec(rec), cards, onTime: on })) {
        return `يسجّل الزبون في ${rec} من ${p.invoices}، وبطاقة الولاء في ${cards} منها${on != null ? `، و${Math.round(on)}% من فواتيره في وقتها` : ""}`;
      }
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
      const r = pctOf(recPts(p), p.invoices);
      if (r != null && r < WEAK.rec) problems.push(`سجّل الزبون في ${recTxt(p)} فاتورة بس`);
      if (p.onTime != null && p.onTime < WEAK.onTime) problems.push(`فواتيره في وقتها ${pc(p.onTime)} بس`);
      if (!p.cards) problems.push(`ولا فاتورة لزبون عنده بطاقة الولاء (0 من ${p.invoices})`);
      if (p.evalFinal != null && p.evalFinal < WEAK.eval) problems.push(`تقييم مشرفه ${p.evalFinal.toFixed(1)} من 5`);
      const e = howTo(p, S.empScore, winnerOf("employee"));
      if (e) toWin.push(`«أحسن موظف»: ${e}`);
      const sw = winnerOf("sales");
      if (sw) toWin.push(`«أحسن موظف مبيعات»: ${S.salesNeedTxt(p, sw) ?? "صعب الشهر هذا"}`);
      const rw = winnerOf("rising"), top = rw ? S.rise(rw) : null, mine = S.rise(p);
      if (top != null) {
        toWin.push(`«أكثر واحد تحسّن»: ${mine == null ? `يدخلها لو عنده ${MIN_INV} فواتير وفوق في الشهرين`
          : `نقاطه تزيد على الشهر اللي فات أكثر من +${top} (توا ${mine >= 0 ? `+${mine}` : `−${Math.abs(mine)}`})`}`);
      }
    }
    out.push({ kind: "employee", name: p.name, branch: bName(p.code), problems, toWin, got: gotOf(p.name), weak: problems.length >= 2 });
  }
  // الضعاف أول، وداخل كل نوع الأكثر ملاحظات.
  const order = { branch: 0, manager: 1, employee: 2 };
  return out.sort((a, b) => order[a.kind] - order[b.kind] || Number(b.weak) - Number(a.weak) || b.problems.length - a.problems.length);
}

// ===== «كل واحد وشن دار» — الترتيب الكامل =====
export type Everyone = {
  kind: "branch" | "manager" | "employee"; name: string; branch: string | null;
  /** ترتيبه في مجموعته (null = ما دخلش الترتيب، وليش في note). */
  rank: number | null; score: string; note: string | null;
  /** الجوايز: هو خذاها، ولا فرعه. */
  won: string[];
  /** 🥇🥈🥉: كل حاجة كان فيها من الأوائل في مجموعته (المتعادلين نفس الميدالية، والصفر ما ياخذش). */
  medals: string[];
  /** أرقامه كلها. */
  line: string;
};
const MEDALS = ["🥇", "🥈", "🥉"];
type Metric<T> = { label: string; val: (x: T) => number | null; txt: (x: T) => string; /** أقل رقم ياخذ ميدالية (زبون واحد رجع مش إنجاز). */ min?: number };
/** ميداليات x: ترتيبه = كم واحد عنده أكثر منه + 1. top = كم ميدالية (3 للمجموعة الكبيرة، 1 للصغيرة). */
function medalsOf<T>(xs: T[], x: T, metrics: Metric<T>[], top: number): string[] {
  const got: [number, string][] = [];
  for (const m of metrics) {
    const v = m.val(x);
    if (v == null || v <= 0 || v < (m.min ?? 0)) continue;
    const rank = xs.filter((o) => (m.val(o) ?? -Infinity) > v).length + 1;
    if (rank <= top) got.push([rank, `${MEDALS[rank - 1]} ${m.label}: ${m.txt(x)}`]);
  }
  return got.sort((a, b) => a[0] - b[0]).map(([, t]) => t);
}
/** المجموعة الصغيرة (4 فروع، 4 مشرفين) ذهبية بس — الثاني من 4 مش إنجاز. */
const medalTop = (n: number) => (n >= 6 ? 3 : 1);

/**
 * كل فرع ومشرف وموظف — حتى اللي فواتيره قليلة — بترتيبه وشن دار بالأرقام. الترتيب بنفس حسبة الجوايز:
 * الفروع بنقاط «أحسن فرع»، المشرفين بنقاط «أحسن مشرف»، والموظفين بمتوسط الجوايز الثلاثة (كل وحدة قدام الأحسن فيها).
 */
export function everyone(branches: AwardBranch[], people: AwardPerson[], awards: Award[], opts: { rise?: RiseMap } = {}): Everyone[] {
  const S = scoring(branches, people, opts.rise);
  const bName = (code: string) => branches.find((b) => b.code === code)?.name ?? code;
  const wonOf = (name: string) => awards.flatMap((a) => (a.winner === name ? [a.title] : a.members.includes(name) ? [`${a.title} (فرعه)`] : []));
  const out: Everyone[] = [];

  // الفروع
  const bMetrics: Metric<AwardBranch>[] = [
    { label: "أكثر وزن", val: (b) => b.grams, txt: (b) => `${fmtG(b.grams)} جم` },
    { label: "أكثر فواتير", val: (b) => b.invoices, txt: (b) => invTxt(b.invoices) },
    ...S.branchCrits.filter((c) => !VOLUME_LABELS.includes(c.label)).map((c): Metric<AwardBranch> => ({ label: c.label, val: c.val, txt: (b) => c.fmt(c.val(b)), min: c.medalMin })),
  ];
  const bRank = ranked(branches, S.branchTotal, (b) => rate(recPts(b), b.invoices) ?? 0);
  for (const b of branches) {
    const i = bRank.indexOf(b);
    out.push({
      kind: "branch", name: b.name, branch: null, rank: i < 0 ? null : i + 1, note: null,
      score: `${ptsTxt(S.branchTotal(b))} من ${maxPts(S.branchCrits)}`,
      won: awards.filter((a) => a.winner === b.name).map((a) => a.title),
      medals: medalsOf(branches, b, bMetrics, medalTop(branches.length)),
      line: `${fmtG(b.grams)} جم (${sg(growthOf(b))} على عادته) · ${invTxt(b.invoices)} · سجّل الزبون في ${b.rec} منها${b.recName ? ` (و${b.recName} اسم بس)` : ""} · بطاقة الولاء ${b.cards} · `
        + `زباين رجعوا ${b.returners} وجدد ${newOf(b)} · في وقتها ${pc(b.onTime)} · الرد في الواتساب ${pc(b.waPct)}${b.old != null ? ` · قطع قديمة ${b.old}` : ""}`,
    });
  }

  // أرقام الشخص نفسه — نفسها للمشرف والموظف.
  const pLine = (p: AwardPerson) => `${invTxt(p.invoices)} · ${fmtG(p.grams)} جم · `
    + `سجّل الزبون في ${p.rec} منها${p.recName ? ` (و${p.recName} اسم بس)` : ""} · بطاقة الولاء ${p.cards} · زباين رجعوله ${p.returners} وجدد ${newOf(p)} · في وقتها ${pc(p.onTime)}`
    + `${p.old != null ? ` · قطع قديمة ${p.old}${p.pieces ? ` من ${p.pieces}` : ""}` : ""} · تقييمه ${p.evalFinal == null ? "ما اتقيّمش" : `${p.evalFinal.toFixed(1)} من 5`}`
    + `${p.joint ? ` · 🤝 نصيبه من بيعة مشتركة ${fmtG(p.joint)} جم (لحالها — مش في الجوايز)` : ""}`
    + `${p.lentOut ? ` · 🔁 باع قطع فرع ثاني ${fmtG1(p.lentOut)} جم (وزنها لفرعها)` : ""}`
    + `${p.lentIn ? ` · 🔁 نصيبه من قطع فرعه انباعت في فرع ثاني +${fmtG1(p.lentIn)} جم` : ""}`;
  const own: Metric<AwardPerson>[] = [
    { label: "عدد الفواتير", val: (p) => p.invoices, txt: (p) => invTxt(p.invoices) },
    { label: "الوزن", val: (p) => p.grams, txt: (p) => `${fmtG(p.grams)} جم` },
    { label: "تسجيل الزبون", val: (p) => (p.invoices >= MIN_INV ? pctOf(recPts(p), p.invoices) : null), txt: (p) => recTxt(p) },
    { label: "بطاقة الولاء", val: (p) => p.cards, txt: (p) => `${invTxt(p.cards)} لزباين عندهم البطاقة` },
    { label: "زباين رجعوله", val: (p) => p.returners, txt: (p) => custTxt(p.returners), min: 2 },
    { label: "زباين جدد", val: newOf, txt: (p) => custTxt(newOf(p)), min: 3 },
    { label: "الفواتير في وقتها", val: (p) => (p.invoices >= MIN_INV ? p.onTime : null), txt: (p) => pc(p.onTime) },
    // القديم «على قد مخزون فرعه» لو فيه النسبة، ولا بالعدد.
    people.some((p) => oldIndex(p.old, p.pieces, p.oldShare) != null)
      ? { label: "يبيع القديم على قد المخزون", val: (p) => oldIndex(p.old, p.pieces, p.oldShare), txt: (p) => oldTxt(p.old, p.pieces, p.oldShare) }
      : { label: "باع من البضاعة القديمة", val: (p) => p.old ?? null, txt: (p) => `${pcsTxt(p.old ?? 0)}${p.pieces ? ` من ${p.pieces}` : ""}` },
  ];

  // المشرفين: نقاط «أحسن مشرف» (فريقهم)، والميداليات على شغلهم هم وعلى فريقهم.
  const mMetrics: Metric<AwardPerson>[] = [
    ...own, ...S.managerCrits.map((c): Metric<AwardPerson> => ({ label: c.label, val: c.val, txt: (p) => c.fmt(c.val(p)), min: c.medalMin })),
  ];
  const mRank = ranked(S.mgrs, S.managerTotal, (p) => S.teamRec(p) ?? 0);
  for (const p of S.mgrs) {
    const i = mRank.indexOf(p);
    out.push({
      kind: "manager", name: p.name, branch: bName(p.code), rank: i < 0 ? null : i + 1, note: null,
      score: `${ptsTxt(S.managerTotal(p))} من ${maxPts(S.managerCrits)}`, won: wonOf(p.name),
      medals: medalsOf(S.mgrs, p, mMetrics, medalTop(S.mgrs.length)), line: pLine(p),
    });
  }

  // الموظفين: كلهم (حتى اللي فواتيره قليلة) في الميداليات، والترتيب للي عنده 5 فواتير وفوق.
  const emps = people.filter((p) => !p.manager && p.invoices > 0);
  const eMetrics: Metric<AwardPerson>[] = [...own, { label: "تقييمه", val: (p) => p.evalFinal, txt: (p) => `${p.evalFinal!.toFixed(1)} من 5` }];
  // الترتيب على الرقم اللي يبان (من 100، أرقام كاملة)؛ التعادل: اللي فواتيره أكثر.
  const eRank = ranked(S.pool, (p) => { const o = S.overall(p); return o == null ? null : Math.round(o * 100); }, (p) => p.invoices);
  for (const p of emps) {
    const i = eRank.indexOf(p);
    const o = S.overall(p);
    out.push({
      kind: "employee", name: p.name, branch: bName(p.code), rank: i < 0 ? null : i + 1,
      note: p.invoices < MIN_INV ? `فواتيره قليلة (${invTxt(p.invoices)}) — يدخل الترتيب من ${MIN_INV} فواتير` : null,
      score: o == null ? "—" : `${r0(o * 100)} من 100`
        + ` (موظف ${r0(((S.empScore(p) ?? 0) / S.topE) * 100)} · مبيعات ${r0((S.salesScore(p) / S.topS) * 100)})`,
      won: wonOf(p.name), medals: medalsOf(emps, p, eMetrics, medalTop(emps.length)), line: pLine(p),
    });
  }
  const order = { branch: 0, manager: 1, employee: 2 };
  return out.sort((a, b) => order[a.kind] - order[b.kind] || (a.rank ?? 1e9) - (b.rank ?? 1e9));
}

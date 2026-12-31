// كتالوج واحد لكل صفحات التطبيق: كل صفحة بقسمها ووصف قصير ومن يقدر يفتحها. منه تُبنى القائمة
// (الهاتف والكمبيوتر)، والبحث في القائمة، واسم الصفحة الحالية في الرأس — فما فيش قائمتين
// تختلفوا، وأي صفحة جديدة تنضاف هنا مرة وحدة.
import {
  Search, MessageCircle, MessagesSquare, Upload, Users, ArrowLeftRight, BarChart3, Coins, ClipboardCheck, PackagePlus,
  Receipt, ListChecks, Wrench, Landmark, BookmarkCheck, Recycle, Trophy, Boxes, Truck, UserCog, Watch, ClipboardList,
  Award, Layers, Scale, Building2, Wallet, TrendingUp, History, Link2, CalendarDays, CreditCard, ShoppingBag, Gem,
  Bell, Send, Tags, ScanLine, Store, UserCheck, UsersRound, BriefcaseBusiness, type LucideIcon,
  SlidersHorizontal,
  AlertTriangle,
  NotebookPen,
  Smartphone,
} from "lucide-react";
import { normalizeAr } from "@/lib/arabic-search";
import { NOTEBOOK_ENABLED } from "@/lib/notebook";

export type Role = "admin" | "supervisor" | "manager" | "staff" | "evalRecorder";
/** requests = التحويلات + إعادة الطلب (صفحة وحدة). */
export type BadgeKey = "transfers" | "uploads" | "reorders" | "weights" | "chat" | "requests";
export type NavItem = {
  to: string; label: string; hint: string; icon: LucideIcon;
  /** من يشوفها. فارغ = الكل. */
  roles?: Role[];
  badgeKey?: BadgeKey;
  /** كلمات إضافية للبحث في القائمة. */
  keywords?: string;
  end?: boolean;
  /** خانة داخل صفحة: ما تظهرش في شبكة القائمة (الصفحة الأم تكفي)، لكن تطلع في البحث،
   *  واسمها يظهر في الرأس لما تكون فيها. */
  searchOnly?: boolean;
};
export type NavSectionKey = "admin" | "sell" | "goods" | "team" | "more";
export type NavSection = { key: NavSectionKey; title: string; hint: string; icon: LucideIcon; tone: string; items: NavItem[] };

const ALL: Role[] | undefined = undefined;
const A: Role[] = ["admin"];
const AS: Role[] = ["admin", "supervisor"];
const AMS: Role[] = ["admin", "manager", "supervisor"];
const AM: Role[] = ["admin", "manager"];

// الترتيب حسب الأهمية: «الإدارة» أول قسم — المحلات، الموظفين، الفلوس، والذهب — باش المدير العام يلقى
// كل شي يخص المحلات والموظفين قدامه من أول نظرة. «أمارسوفت» ما عادتش صفحة لروحها: خاناتها تفرّقت على
// المحلات والموظفين والفلوس (كل صفحة فيها كل شي على موضوعها)، والروابط القديمة تتحوّل لمكانها (App.tsx).
// الصفحات اللي لها نفس الغرض خانات في صفحة وحدة، والخانات كلها تطلع في بحث القائمة (searchOnly).
export const NAV: NavSection[] = [
  {
    key: "admin", title: "الإدارة", hint: "المحلات، الموظفين، الفلوس، والذهب", icon: BriefcaseBusiness,
    tone: "bg-sky-500/15 text-sky-700 dark:text-sky-400",
    items: [
      { to: "/problems", label: "المشاكل المفتوحة", hint: "كل اللي يحتاج تدخّل: فروع، فواتير، بضاعة، فلوس، موظفين، صيانة", icon: AlertTriangle, roles: AS, keywords: "مشاكل تنبيهات عاجل متابعة ناقص متأخر" },
      { to: "/shops", label: "المحلات", hint: "اليوم في كل فرع، المقارنة، صفحة كل فرع، الفواتير، والممسوح", icon: Store, roles: A, keywords: "فروع فرع مبيعات امارسوفت تقارير ملخص" },
      { to: "/shops?tab=today", label: "اليوم في المحلات", hint: "شن صار اليوم في كل الفروع", icon: CalendarDays, roles: A, searchOnly: true, keywords: "ملخص اليوم مبيعات اليوم" },
      { to: "/shops?tab=overview", label: "مقارنة الفروع", hint: "الفروع مقارنة بالفترة اللي قبلها، والتنبيهات", icon: BarChart3, roles: A, searchOnly: true, keywords: "تقارير نظرة عامة" },
      { to: "/shops?tab=branches", label: "كل فرع", hint: "صفحة كاملة لكل فرع: مبيعاته وموظفينه ومخزونه", icon: Building2, roles: A, searchOnly: true, keywords: "الفروع" },
      { to: "/shops?tab=invoices", label: "الفواتير", hint: "كل فواتير البيع من أمارسوفت", icon: Receipt, roles: A, searchOnly: true, keywords: "فاتورة" },
      { to: "/shops?tab=log", label: "الممسوح والمعدّل", hint: "الفواتير اللي انمسحت ولا تعدّلت", icon: History, roles: A, searchOnly: true, keywords: "محذوف ممسوح" },
      { to: "/shops?tab=entry", label: "التسجيل في أمارسوفت", hint: "الفواتير تتسجّل وقت البيع ولا بعدين من الورق", icon: History, roles: A, searchOnly: true, keywords: "تأخير تسجيل ورق منظومة راجل المنظومة متأخر فواتير متأخرة دفعة" },
      { to: "/shops?tab=appsales", label: "البيع من التطبيق", hint: "المبيعات المسجّلة من التطبيق", icon: TrendingUp, roles: A, searchOnly: true },
      { to: "/team", label: "الموظفين", hint: "أرقام الشهر وترتيبهم، الاجتماع، الحضور، التقييم، والحسابات", icon: UsersRound, roles: A, keywords: "موظف فريق بائعين مقارنة" },
      { to: "/team?tab=numbers", label: "أرقام البائعين", hint: "الوزن، السعر فوق الذهب، الخصم، النقاط", icon: BarChart3, roles: A, searchOnly: true, keywords: "تقييم البائعين نقاط" },
      { to: "/team?tab=meeting", label: "الاجتماع", hint: "أرقام الموظفين والفروع بلا فلوس — تتعرض قدام الكل", icon: UsersRound, roles: A, searchOnly: true, keywords: "اجتماع عرض موظفين ولاء تسجيل زباين راجعين ذهبي فضي برونزي" },
      { to: "/team?tab=compare", label: "مقارنة الموظفين", hint: "الفروع والموظفين جنب بعض: المبيعات والتقييم", icon: UsersRound, roles: A, searchOnly: true, keywords: "مقارنة فروع موظفين" },
      { to: "/team?tab=report", label: "أرقام الشهر", hint: "تقرير الشهر: الخلاصة، الأحسن والأضعف، الفروع، وكرت لكل موظف — نسخ، Excel، طباعة", icon: CalendarDays, roles: A, searchOnly: true, keywords: "تقرير الشهر تقرير شهري نهاية الشهر تقييم الشهر اكسل طباعة pdf ملخص" },
      { to: "/team?tab=numbers&view=hours", label: "أوقات البيع", hint: "أي ساعة وأي يوم يبيع المحل، شهر بشهر", icon: CalendarDays, roles: A, searchOnly: true, keywords: "ساعات الذروة زحمة وقت اوقات ايام الاسبوع فاضي استراحة دوام" },
      { to: "/team?tab=numbers&view=sales", label: "مبيعات البائعين", hint: "الوزن، الفواتير، الفواتير الثقيلة والخفيفة", icon: BarChart3, roles: A, searchOnly: true, keywords: "وزن جرام فواتير ثقيلة خفيفة" },
      { to: "/team?tab=numbers&view=price", label: "أسعار البائعين", hint: "فوق الذهب، سعر البيع، تحت السعر، الخصم", icon: Coins, roles: A, searchOnly: true, keywords: "ربح خصم تحت السعر فوق الذهب" },
      { to: "/team?tab=numbers&view=customers", label: "زبائن البائعين", hint: "اسم ورقم الزبون، بطاقة الولاء، زبائن جدد ورجعوا", icon: UserCheck, roles: A, searchOnly: true, keywords: "زبائن جدد رجعوا بطاقة ولاء" },
      { to: "/team?tab=numbers&view=goods", label: "بضاعة البائعين", hint: "القطع القديمة، البيع بلا باركود، المرتجعات", icon: Boxes, roles: A, searchOnly: true, keywords: "قديم باركود مرتجع" },
      { to: "/team?tab=numbers&view=guide", label: "كيف تنحسب النقاط", hint: "أوزان النقاط وتعديلها", icon: ListChecks, roles: A, searchOnly: true, keywords: "اوزان نقاط شرح" },
      { to: "/team?tab=customers", label: "تسجيل الزبائن", hint: "كل بائع يكتب اسم ورقم الزبون في الفاتورة ولا لا", icon: UserCheck, roles: A, searchOnly: true, keywords: "رقم الزبون اسم الزبون" },
      { to: "/team?tab=evaluations", label: "تقييم الموظفين", hint: "المشرف كل يوم، والموظفين مرتين في الشهر", icon: ClipboardList, roles: A, searchOnly: true, keywords: "استمارة التقييم" },
      { to: "/team?tab=attendance", label: "الحضور والغياب", hint: "البصمة من كل فرع: الحضور، الغياب، التأخير، والخصم", icon: ClipboardCheck, roles: A, searchOnly: true, keywords: "بصمة بصمات حضور غياب تأخير خصم دوام اجازة جهاز البصمة" },
      { to: "/team?tab=leaderboard", label: "المتصدرون", hint: "ترتيب البائعين بالوزن", icon: Trophy, roles: A, searchOnly: true },
      { to: "/team?tab=ranking", label: "ترتيب الفروع والموظفين", hint: "كل فرع بنقاطه وتحته موظفينه بنقاطهم — رتّب بأي حاجة", icon: Trophy, roles: A, searchOnly: true, keywords: "ترتيب نقاط الفروع والموظفين افضل فرع اسوأ فرع فرز" },
      { to: "/team?tab=replies", label: "سرعة الرد في الواتساب", hint: "كل فرع وكل موظف كم طلب رد عليه وفي كم دقيقة", icon: MessageCircle, roles: A, searchOnly: true, keywords: "واتساب قروب رد طلبات دقائق" },
      { to: "/team?tab=accounts", label: "حسابات الموظفين", hint: "الحسابات والصلاحيات والفروع والأجهزة", icon: UserCog, roles: A, searchOnly: true, keywords: "صلاحيات حساب جهاز" },
      { to: "/money", label: "الفلوس", hint: "المحاسب، الأرباح، الموردون، وإقفال اليوم", icon: Wallet, roles: A, keywords: "نقدي مصرف خزينة" },
      { to: "/money?tab=accountant", label: "المحاسب", hint: "نقدي ومصرف وبطاقة وآجل", icon: Wallet, roles: A, searchOnly: true, keywords: "نقدي مصرف آجل" },
      { to: "/money?tab=profit", label: "الأرباح", hint: "سعر الجرام في كل فرع والربح فوق سعر الذهب", icon: Coins, roles: A, searchOnly: true, keywords: "ربح سعر الغرام" },
      { to: "/money?tab=suppliers", label: "الموردون", hint: "شن دخل منهم وشن تباع وحساباتهم", icon: Truck, roles: A, searchOnly: true, keywords: "مورد" },
      { to: "/money?tab=debts", label: "الديون", hint: "الزبائن اللي عليهم دين من البيع بالآجل", icon: Wallet, roles: A, searchOnly: true, keywords: "دين ديون آجل اجل سلف باقي عليه دولار" },
      { to: "/money?tab=closing", label: "إقفال اليوم", hint: "تسليم الخزينة آخر اليوم في كل فرع", icon: Landmark, roles: A, searchOnly: true, keywords: "خزينة" },
      { to: "/gold-price", label: "الذهب والسوق", hint: "سعر الذهب العالمي والدولار، تسعير المحل، المنافسين", icon: Coins, roles: AMS, keywords: "اونصة دولار موازي كسر حاسبة سعر الذهب اليوم" },
      { to: "/gold-price?tab=market", label: "سوق الذهب اليوم", hint: "الكسر والخارجي والمسبوك والدولار", icon: Coins, roles: AMS, searchOnly: true, keywords: "كسر خارجي مسبوك بكم الوسط دولار اونصة" },
      { to: "/gold-price?tab=price", label: "تسعير المحل", hint: "سعر الجرام اللي يبيع بيه المحل اليوم", icon: Coins, roles: AMS, searchOnly: true, keywords: "سعر الذهب اليوم مصنعية" },
      { to: "/gold-price?tab=rivals", label: "أسعار المنافسين", hint: "سجّل سعر محل ثاني وشوف متوسطهم", icon: Store, roles: AMS, searchOnly: true, keywords: "منافس محلات سوق" },
      { to: "/gold-price?tab=compare", label: "سعري مقارنة بالسوق", hint: "سعرك غالي ولا لا، وربحك فوق الذهب", icon: Scale, roles: A, searchOnly: true, keywords: "منافسين ربح غالي رخيص" },
      // مدير الفرع يقفل خزينته من هنا؛ المدير العام عنده الإقفال داخل «الفلوس».
      // مشرف الفرع يشوف ديون فرعه بس (قاعدة البيانات تفلترها).
      { to: "/debts", label: "الديون", hint: "الزبائن اللي عليهم دين من البيع بالآجل، وتسجيل الدفعات", icon: Wallet, roles: ["supervisor", "manager"], keywords: "دين ديون آجل اجل باقي عليه دفعة دولار" },
      { to: "/closing", label: "إقفال اليوم", hint: "تسليم الخزينة آخر اليوم", icon: Landmark, roles: ["manager"], keywords: "خزينة" },
      { to: "/evaluations", label: "تقييم الموظفين", hint: "المشرف كل يوم، والموظفين مرتين في الشهر", icon: ClipboardList, roles: ["evalRecorder"] },
    ],
  },
  {
    key: "sell", title: "البيع والزبائن", hint: "البحث عن قطعة، الاستفسارات، الزبائن، الولاء", icon: ShoppingBag,
    tone: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
    items: [
      { to: "/", label: "البحث عن قطعة", hint: "ابحث بالكلام أو بالصورة أو بالكود", icon: Search, end: true, roles: ALL, keywords: "كتالوج صورة باركود" },
      { to: "/phone-sale", label: "بيع من التلفون", hint: "اكتب الباركود وصوّر القطعة، ودخّل الفاتورة في أمارسوفت من التلفون", icon: Smartphone, roles: ALL, keywords: "فاتورة تلفون موبايل سطح المكتب البعيد امارسوفت صورة باركود زحمة توثيق بيعة المنظومة طاحت فصلت ورق انترنت" },
      { to: "/inquiries", label: "الاستفسارات والحجوزات", hint: "زبون سأل على قطعة، والقطع المحجوزة", icon: MessageCircle, roles: ALL, keywords: "طلبات الزبائن استفسار" },
      { to: "/inquiries?tab=reservations", label: "الحجوزات", hint: "قطع محجوزة لزبائن", icon: BookmarkCheck, roles: ALL, searchOnly: true, keywords: "عربون حجز" },
      { to: "/customers", label: "العملاء", hint: "بيانات الزبائن ومشترياتهم", icon: Users, roles: ALL, keywords: "زبائن زبون عميل" },
      { to: "/loyalty", label: "الولاء", hint: "الخصم، البطاقات، والأعضاء", icon: Award, roles: ALL, keywords: "خصم نقاط بطاقة" },
      { to: "/loyalty?tab=newcard", label: "بطاقة ولاء جديدة", hint: "تسجيل زبون في الولاء", icon: CreditCard, roles: ALL, searchOnly: true },
      { to: "/loyalty?tab=members", label: "أعضاء الولاء", hint: "كل اللي عندهم بطاقة", icon: Users, roles: AMS, searchOnly: true },
      { to: "/loyalty?tab=discount", label: "لوحة الولاء", hint: "خصم الزبون حسب مستواه", icon: Award, roles: ALL, searchOnly: true, keywords: "خصم مستوى ذهبي فضي برونزي" },
      { to: "/loyalty?tab=branches", label: "الولاء في الفروع", hint: "أنهي فرع وأنهي بائع يستعمل البطاقة", icon: Building2, roles: A, searchOnly: true, keywords: "استعمال البطاقة فروع بائعين" },
      { to: "/loyalty?tab=levels", label: "مستويات الزبائن", hint: "الذهبي والفضي والبرونزي: مين عنده بطاقة ومين لا", icon: Award, roles: A, searchOnly: true, keywords: "ذهبي فضي برونزي مستوى بطاقة ما عندهش" },
      { to: "/loyalty?tab=promos", label: "عروض الولاء", hint: "زيادة مؤقتة على خصم البطاقة", icon: Tags, roles: A, searchOnly: true, keywords: "عرض عروض خصم زيادة تخفيض" },
      { to: "/loyalty?tab=cards", label: "البطاقات الجديدة", hint: "كل بطاقة انصنعت: بفاتورة ولا بلا، ومين صنعها", icon: CreditCard, roles: A, searchOnly: true, keywords: "بطاقة بلا فاتورة مين صنع" },
      { to: "/loyalty?tab=activity", label: "فواتير الولاء", hint: "الفواتير اللي اتبعتت لبطاقات الزبائن", icon: Receipt, roles: A, searchOnly: true, keywords: "فواتير بطاقة" },
      { to: "/loyalty?tab=outreach", label: "التواصل مع الزبائن", hint: "رسائل وعروض للأعضاء", icon: MessageCircle, roles: A, searchOnly: true, keywords: "رسائل عروض واتساب" },
      { to: "/loyalty?tab=review", label: "مراجعة البطاقات", hint: "بطاقات تحتاج تصحيح", icon: ListChecks, roles: A, searchOnly: true },
      { to: "/loyalty?tab=rules", label: "قواعد الولاء", hint: "النقاط والمستويات والخصم", icon: SlidersHorizontal, roles: AMS, searchOnly: true, keywords: "نقاط مستويات" },
      { to: "/loyalty?tab=wallet", label: "بطاقات Wallet", hint: "بطاقات الآيفون والأندرويد", icon: Wallet, roles: A, searchOnly: true },
      { to: "/buybacks", label: "شراء الكسر", hint: "شراء ذهب مستعمل من زبون", icon: Recycle, roles: AM },
    ],
  },
  {
    key: "goods", title: "البضاعة", hint: "رفع القطع، القطع الناقصة، التحويلات، المخزون والجرد", icon: Gem,
    tone: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
    items: [
      { to: "/upload", label: "رفع قطع", hint: "تصوير وإضافة قطع جديدة", icon: Upload, roles: ALL, badgeKey: "uploads", keywords: "تصوير اضافة كاميرا جلسة" },
      { to: "/pieces", label: "القطع", hint: "بلا اسم، بلا وزن، أطقم ناقصة، الربط، والتعديل بالجملة", icon: Tags, roles: ALL, badgeKey: "weights", keywords: "ناقص مراجعة متابعة قطع تحتاج" },
      { to: "/pieces?tab=unnamed", label: "قطع بلا اسم", hint: "تستنى التحليل والتسمية", icon: Tags, roles: ALL, searchOnly: true },
      { to: "/pieces?tab=weights", label: "قطع بلا وزن", hint: "ناقصها الوزن", icon: Scale, roles: ALL, searchOnly: true, keywords: "ميزان" },
      { to: "/pieces?tab=sets", label: "الأطقم الناقصة", hint: "أطقم بيعت منها قطعة", icon: Layers, roles: ALL, searchOnly: true, keywords: "طقم طاقم" },
      { to: "/pieces?tab=link", label: "ربط القطع بأمارسوفت", hint: "قطع التطبيق بلا رقم أمارسوفت", icon: Link2, roles: A, searchOnly: true, keywords: "باركود تاق" },
      { to: "/pieces?tab=manage", label: "إدارة القطع", hint: "تعديل وأرشفة القطع بالجملة", icon: ListChecks, roles: AS, searchOnly: true, keywords: "ارشيف تعديل بالجملة" },
      ...(NOTEBOOK_ENABLED ? [{ to: "/notebook", label: "الكراسة", hint: "صوّر صفحة الكراسة كل يوم (المصروفات ودفعات الديون)", icon: NotebookPen, roles: ALL, keywords: "كراسة دفتر مصروفات مصروف ديون سداد دفعة صورة صوّر" }] : []),
      { to: "/check", label: "شيّك قطعة", hint: "القطعة ما تتباعش في أمارسوفت؟ اعرف ليش وبلّغ الإدارة", icon: ScanLine, roles: ALL, keywords: "مفيش فستوك no stock باركود ما تتباعش موجودة امارسوفت" },
      { to: "/transfers", label: "التحويلات والطلبات", hint: "نقل قطع بين الفروع، وطلب قطعة نفدت", icon: ArrowLeftRight, roles: ALL, badgeKey: "requests", keywords: "تحويل نقل" },
      { to: "/transfers?tab=reorders", label: "إعادة الطلب", hint: "طلب قطعة نفدت من المورد", icon: PackagePlus, roles: ALL, badgeKey: "reorders", searchOnly: true, keywords: "مورد نفدت" },
      { to: "/watches", label: "الساعات", hint: "المخزون والبيع والدفعات والرد", icon: Watch, roles: ALL, keywords: "رولكس rolex ساعة دفعة باقي" },
      { to: "/admin/repairs", label: "الصيانة", hint: "قطع الزبائن عند الفني", icon: Wrench, roles: AMS, keywords: "تصليح" },
      { to: "/stock", label: "المخزون والجرد", hint: "المخزون، شيّك قطعة والجرد، والمشاكل", icon: Boxes, roles: AMS, keywords: "جرد مسح باركود امارسوفت شيك قطعة مشاكل مختفية" },
      { to: "/stock?tab=check", label: "شيّك وجرد", hint: "شيّك قطعة، والجرد بالباركود، في صفحة وحدة", icon: ScanLine, roles: AMS, searchOnly: true, keywords: "شيك قطعة جرد باركود" },
      { to: "/stock?tab=nostock", label: "موجودة و No Stock", hint: "قطع في المحل وأمارسوفت ما يبيعهاش — السبب والحل", icon: AlertTriangle, roles: AMS, searchOnly: true, keywords: "no stock available مفيش فستوك موجودة ما تتباعش" },
      { to: "/stock?tab=gaps", label: "كل الناقص", hint: "قطع الفرع حسب حركات أمارسوفت اللي مش مسجّلة في التطبيق", icon: AlertTriangle, roles: AMS, searchOnly: true, keywords: "ناقص ضايع جرد حركات" },
      { to: "/stock?tab=photos", label: "القطع المصوّرة", hint: "القطع المصوّرة مقارنة بأمارسوفت", icon: ClipboardCheck, roles: AS, searchOnly: true, keywords: "صور مصورة جرد بالصور" },
      { to: "/stock?tab=amarsoft", label: "مخزون الفروع", hint: "شن موجود في كل فرع من أمارسوفت", icon: Boxes, roles: AMS, searchOnly: true, keywords: "مخزون بضاعة موجود" },
      { to: "/stock?tab=missing", label: "المشاكل: قطع مختفية", hint: "قطع في المحل وأمارسوفت يقول No Stock — السبب ومين", icon: AlertTriangle, roles: AMS, searchOnly: true, keywords: "مفيش فستوك no stock مختفية ناقصة مستند انمسح ما تتباعش" },
      { to: "/stock?tab=scan", label: "الجرد بالباركود", hint: "امسح القطع وقارن بمخزون أمارسوفت", icon: ScanLine, roles: AMS, searchOnly: true, keywords: "جرد مسح" },
      { to: "/stock?tab=appcount", label: "جرد قطع التطبيق", hint: "القطع المسجّلة في التطبيق", icon: ClipboardCheck, roles: AS, searchOnly: true },
      { to: "/stock?tab=app", label: "تقرير مخزون التطبيق", hint: "المخزون والحركة شهر بشهر", icon: ClipboardCheck, roles: A, searchOnly: true, keywords: "جرد شهري" },
    ],
  },
  {
    key: "team", title: "الفريق", hint: "المحادثة والمتصدرون", icon: UserCog,
    tone: "bg-violet-500/15 text-violet-700 dark:text-violet-400",
    items: [
      { to: "/chat", label: "المحادثة", hint: "محادثة الفريق", icon: MessagesSquare, roles: ALL, badgeKey: "chat" },
      { to: "/rate-manager", label: "قيّم مشرفك", hint: "قيّم مشرف فرعك مرتين في الشهر — تقييمك لمشرفك سري", icon: ClipboardList, roles: ["staff"], keywords: "تقييم مشرف" },
      { to: "/leaderboard", label: "المتصدرون", hint: "سباق جوايز الموظفين، وكل واحد شن ناقصه", icon: Trophy, roles: ["admin", "supervisor", "manager", "staff"] },
    ],
  },
  {
    key: "more", title: "أخرى", hint: "الإشعارات", icon: Bell,
    tone: "bg-muted text-muted-foreground",
    items: [
      // الإشعارات من الجرس فوق — ما تحتاجش مربع في القائمة، لكن تطلع في البحث.
      { to: "/send", label: "إرسال إشعار", hint: "ابعت رسالة لموظف ولا فرع ولا الكل — تفتح البرنامج على الصفحة", icon: Send, roles: AS, keywords: "اشعار ارسال رسالة شارك مشاركة رابط بلغ تبليغ" },
      { to: "/notifications", label: "الإشعارات", hint: "كل التنبيهات والأحداث", icon: Bell, roles: ALL, searchOnly: true, keywords: "تنبيهات" },
    ],
  },
];

/** الأقسام اللي يشوفها المستخدم حسب صلاحياته (والتكرار بين المدير ومسؤول التقييم يتشال). */
export function navFor(roles: Role[]): NavSection[] {
  const isAdmin = roles.includes("admin");
  return NAV.map((s) => ({
    ...s,
    items: s.items.filter((i) => {
      if (!i.roles) return true;
      if (i.roles.includes("evalRecorder") && isAdmin) return false; // المدير عنده /team?tab=evaluations
      return i.roles.some((r) => roles.includes(r));
    }),
  })).filter((s) => s.items.length);
}

const splitTo = (to: string) => {
  const [path, q] = to.split("?");
  return { path, tab: q ? new URLSearchParams(q).get("tab") : null };
};

/** هل الرابط هو الصفحة الحالية؟ الخانات (?tab=) تتطابق بدقة؛ الخانة الأولى بلا tab = الصفحة نفسها. */
export function isActiveItem(item: NavItem, pathname: string, search: string): boolean {
  const { path, tab } = splitTo(item.to);
  if (path !== pathname) return false;
  const cur = new URLSearchParams(search).get("tab");
  return tab ? cur === tab : !cur;
}

/** اسم الصفحة الحالية وقسمها — للرأس، حتى تعرف دايماً وين أنت. */
export function currentPage(sections: NavSection[], pathname: string, search: string): { section?: NavSection; item?: NavItem; label: string } | null {
  for (const s of sections) for (const i of s.items) if (isActiveItem(i, pathname, search)) return { section: s, item: i, label: i.label };
  // صفحة بخانات مفتوحة على خانة ما لهاش زر: اسم الصفحة الأم.
  for (const s of sections) for (const i of s.items) if (splitTo(i.to).path === pathname && !splitTo(i.to).tab && pathname !== "/") return { section: s, item: i, label: i.label };
  if (pathname === "/products/new") return { label: "قطعة جديدة" }; // قبل /products/… وإلا تطلع «قطعة»
  if (pathname.startsWith("/products/")) return { label: pathname.endsWith("/edit") ? "تعديل قطعة" : "قطعة" };
  if (pathname === "/live-add") return { label: "إضافة مباشرة" };
  if (pathname.startsWith("/branches/")) return { section: sections.find((s) => s.key === "admin"), label: "صفحة الفرع" };
  return null;
}

export type NavHit = { item: NavItem; section: NavSection; parent?: NavItem };

/**
 * بحث القائمة: كل كلمة لازم تطلع في الاسم ولا الوصف ولا الكلمات الإضافية ولا اسم القسم/الصفحة الأم.
 * يلقى الصفحات والخانات اللي داخلها (مثلاً «جرد» تجيب «المخزون والجرد» و«الجرد بالباركود»).
 * اللي الكلمة في اسمه يطلع أول، والصفحات قبل خاناتها.
 */
export function searchNav(sections: NavSection[], query: string): NavHit[] {
  const words = normalizeAr(query).split(" ").filter(Boolean);
  if (!words.length) return [];
  const pages = sections.flatMap((s) => s.items.filter((i) => !i.searchOnly));
  const seen = new Set<string>();
  const hits: (NavHit & { rank: number })[] = [];
  for (const section of sections) {
    for (const item of section.items) {
      if (seen.has(item.to)) continue;
      const parent = item.searchOnly ? pages.find((p) => splitTo(p.to).path === splitTo(item.to).path) : undefined;
      const hay = normalizeAr(`${item.label} ${item.hint} ${item.keywords ?? ""} ${section.title} ${parent?.label ?? ""}`);
      if (!words.every((w) => hay.includes(w))) continue;
      seen.add(item.to);
      const label = normalizeAr(item.label);
      hits.push({ item, section, parent, rank: (words.every((w) => label.includes(w)) ? 0 : 2) + (item.searchOnly ? 1 : 0) });
    }
  }
  return hits.sort((a, b) => a.rank - b.rank).map(({ rank: _rank, ...h }) => h);
}

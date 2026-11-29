// لوحات المفاتيح العربية على أغلب الهواتف (خصوصاً iOS حين تكون لغة النظام عربية) تكتب
// أرقاماً هندية شرقية (٠١٢٣٤٥٦٧٨٩) بدل الأرقام اللاتينية حتى داخل حقول type="number" —
// والمتصفح يرفضها بصمت هناك (input.value يصبح "" فوراً)، فيبدو للموظف أن الحقل "ما يخدمش"
// رغم أنه يكتب فيه فعلياً. نستخدم type="text" لحقول كهذه ونمرّر القيمة عبر هذه الدالة أولاً.
const EASTERN_ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
export function normalizeDecimalInput(raw: string): string {
  let out = "";
  for (const ch of raw) {
    const eastern = EASTERN_ARABIC_DIGITS.indexOf(ch);
    const persian = eastern === -1 ? PERSIAN_DIGITS.indexOf(ch) : -1;
    if (eastern !== -1) out += String(eastern);
    else if (persian !== -1) out += String(persian);
    else if (/[0-9]/.test(ch)) out += ch;
    else if ((ch === "." || ch === "٫" || ch === "،" || ch === ",") && !out.includes(".")) out += ".";
  }
  return out;
}

export const PRODUCT_STATUS = {
  available: { label: "متوفر", color: "bg-status-available text-white" },
  reserved: { label: "محجوز", color: "bg-status-reserved text-white" },
  sold: { label: "مبيع", color: "bg-status-sold text-white" },
  in_transfer: { label: "تحويل", color: "bg-status-transfer text-white" },
  damaged: { label: "تالف", color: "bg-status-damaged text-white" },
  lost: { label: "مفقود", color: "bg-status-lost text-white" },
  in_repair: { label: "في الصيانة", color: "bg-status-transfer text-white" },
  stock_discrepancy: { label: "فرق جرد", color: "bg-status-damaged text-white" },
  archived: { label: "مؤرشف", color: "bg-muted text-foreground" },
} as const;

export type ProductStatus = keyof typeof PRODUCT_STATUS;

export const INQUIRY_STATUS = {
  pending: { label: "بانتظار", color: "bg-muted text-foreground" },
  found: { label: "وُجد", color: "bg-status-transfer text-white" },
  quoted: { label: "تم التسعير", color: "bg-status-reserved text-white" },
  shown: { label: "تم العرض", color: "bg-accent text-accent-foreground" },
  sold: { label: "بيع", color: "bg-status-available text-white" },
  lost: { label: "ضائع", color: "bg-status-sold text-white" },
} as const;

export type InquiryStatus = keyof typeof INQUIRY_STATUS;

export const KARAT_OPTIONS = ["18K", "21K"];

// فترات زمنية مشتركة (لوحة صدارة المبيعات في Staff.tsx وبطاقة "مبيعاتي" الشخصية) — نافذة
// متدحرجة (آخر 7/30 يوماً) بدل حدود تقويمية، تفادياً لالتباس "بداية الأسبوع" بين السبت
// والأحد. "اليوم" وحدها منتصف الليل المحلي لأنها الأوضح بلا لبس.
export type Period = "today" | "week" | "month";
export const PERIOD_LABEL: Record<Period, string> = { today: "اليوم", week: "آخر 7 أيام", month: "آخر 30 يوماً" };
/** نفس الفترات بنص مختصر — للأماكن الضيقة (بطاقة "مبيعاتي" في صف واحد على الهاتف). */
export const PERIOD_LABEL_SHORT: Record<Period, string> = { today: "اليوم", week: "7 أيام", month: "30 يوم" };
/** الفترة كبداية ونهاية: فترة جاهزة (لين توا) ولا شهر بعينه «m:YYYY-MM». */
export function periodSpanISO(p: Period | `m:${string}`): { since: string; until: string } {
  if (p.startsWith("m:")) {
    const [y, m] = p.slice(2).split("-").map(Number);
    return { since: new Date(`${p.slice(2)}-01T00:00:00+02:00`).toISOString(), until: new Date(`${new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 7)}-01T00:00:00+02:00`).toISOString() };
  }
  return { since: periodStartISO(p as Period), until: new Date(Date.now() + 86_400_000).toISOString() };
}
export function periodStartISO(period: Period): string {
  const now = new Date();
  if (period === "today") {
    return new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
  }
  const days = period === "week" ? 7 : 30;
  return new Date(now.getTime() - days * 24 * 60 * 60 * 1000).toISOString();
}

// اللغة العربية (ar-LY/ar) تستخدم افتراضياً الأرقام الهندية الشرقية (١٢٣) في Intl —
// نطلب صراحةً "latn" (الأرقام اللاتينية 123) لأن الموظفين يقرؤون ويكتبون بالأرقام
// العادية، والأرقام الهندية تبطئ القراءة السريعة للأسعار والتواريخ.
export function formatCurrency(n: number | null | undefined) {
  if (n == null) return "—";
  return new Intl.NumberFormat("ar-LY-u-nu-latn", { maximumFractionDigits: 2 }).format(n) + " د.ل";
}

export function formatWeight(n: number | null | undefined) {
  if (n == null) return "—";
  return n.toFixed(3) + " غ";
}

export function formatDate(d: string | Date | null | undefined) {
  if (!d) return "—";
  const date = typeof d === "string" ? new Date(d) : d;
  return new Intl.DateTimeFormat("ar-u-nu-latn", {
    year: "numeric", month: "short", day: "numeric",
    hour: "2-digit", minute: "2-digit",
  }).format(date);
}

// صور القطع على Cloudflare R2: القراءة من الرابط العام للحاوية، والرفع والحذف عبر Worker
// "product-images" (cloudflare/product-images-worker.js) الذي يتحقق من الصلاحيات بجلسة المستخدم.
// الرابطان عامّان وليسا سرّاً. IMAGES_ON_R2 هو مفتاح الانتقال — القراءة والرفع والحذف كلها
// تتبعه (راجع productImages.ts)، ولا يُفعَّل إلا بعد نسخ الصور الموجودة (بطاقة "نقل الصور").
export const R2_PUBLIC_URL = "https://pub-41d26d25a78a436ca6fa2faf8d75af34.r2.dev";
export const R2_WORKER_URL = "https://product-images.mohamedmkharm.workers.dev";
export const IMAGES_ON_R2 = false;

// عرض الصور عبر الـWorker (Cloudflare): يقرأ من R2، والصورة الناقصة يجيبها من Supabase مرة وحدة
// ويحفظها — فعرض الكتالوج ما يستهلكش حصة نقل البيانات في Supabase. يتفعّل وحده أول ما يكون
// الـWorker الجديد منشور (/health يرجع read: true): نفحصه في الخلفية ونحفظ النتيجة، فمن الفتحة
// اللي بعدها تمشي الصور من Cloudflare. لو الـWorker وقف، نرجع لـSupabase تلقائياً.
const VIA_WORKER_KEY = "images.viaWorker";
let imagesViaWorker = (() => { try { return localStorage.getItem(VIA_WORKER_KEY) === "1"; } catch { return false; } })();
if (typeof window !== "undefined") {
  fetch(`${R2_WORKER_URL}/health`).then((r) => r.json()).then((j) => {
    const ok = j?.read === true;
    try { localStorage.setItem(VIA_WORKER_KEY, ok ? "1" : "0"); } catch { /* ignore */ }
    if (!imagesViaWorker && ok) imagesViaWorker = true;
    if (imagesViaWorker && !ok) imagesViaWorker = false;
  }).catch(() => { /* الشبكة — نبقى على آخر حالة معروفة */ });
}

export function getImageUrl(path: string | null | undefined) {
  if (!path) return null;
  if (IMAGES_ON_R2 || imagesViaWorker) return `${R2_WORKER_URL}/o/${path.split("/").map(encodeURIComponent).join("/")}`;
  const base = import.meta.env.VITE_SUPABASE_URL;
  return `${base}/storage/v1/object/public/product-images/${path}`;
}

/**
 * رابط العرض في الشبكات والقوائم: يفضّل النسخة المصغّرة (~25KB) على الصورة الكاملة
 * (~250KB). الصور المرفوعة قبل تفعيل المصغّرات ليس لها thumb_path فتسقط للصورة الكاملة
 * تلقائياً — لا تنكسر أي صورة قديمة. الصورة الكاملة تُستخدم في صفحة تفاصيل القطعة فقط.
 */
export function getThumbUrl(img: { storage_path?: string | null; thumb_path?: string | null } | null | undefined) {
  if (!img) return null;
  return getImageUrl(img.thumb_path || img.storage_path);
}

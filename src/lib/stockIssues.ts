// «قطع مختفية»: ليش قطعة في المحل ما تتباعش في أمارسوفت («No Stock Available»)، وشن يدير اللي يصلّحها.
// السبب الأول اللي لقيناه: «TSF + رقم» = مستند إدخال القطعة نفسها (القطعة 03001880 = TSF 1880 في فرع 03)؛
// لما المستند ينمسح أمارسوفت يطلّع القطعة من المخزون وهي مازالت في الفترينة.
import { branchLabel } from "@/lib/amarsoft";

export type Reason = "entry_deleted" | "invoice_deleted" | "sold_no_invoice" | "zeroed" | "elsewhere" | "sold_before" | "unknown_tag" | "in_stock";

export const REASONS: Record<Reason, { label: string; tone: "red" | "amber" | "slate" | "green"; why: string; fix: string }> = {
  entry_deleted: {
    label: "مستند إدخالها انمسح", tone: "red",
    why: "مستند إدخال القطعة في أمارسوفت (TSF بنفس رقمها) انمسح — فأمارسوفت طلّعها من المخزون وهي مازالت في المحل.",
    fix: "في أمارسوفت: رجّع إدخال القطعة بنفس الباركود والوزن (ولا تسوية مخزون تزيدها). ما تنمسحش مستندات الإدخال — لو فيه غلط، عدّل المستند.",
  },
  invoice_deleted: {
    label: "فاتورة بيعها انمسحت", tone: "red",
    why: "القطعة تباعت في فاتورة وبعدين الفاتورة انمسحت، لكن القطعة ما رجعتش للمخزون.",
    fix: "في أمارسوفت: رجّع القطعة للمخزون (فاتورة رجوع ولا تسوية)، ولو البيع صحيح سجّل الفاتورة من جديد.",
  },
  sold_no_invoice: {
    label: "مسجّلة مبيوعة بلا فاتورة", tone: "amber",
    why: "أمارسوفت يقول القطعة مبيوعة، لكن ما فيش فاتورة بيع بيها عندنا — يمكن تباعت برقم ثاني، ولا الفاتورة من سنة قديمة.",
    fix: "لو القطعة في المحل: رجّعها للمخزون في أمارسوفت. لو مش في المحل: اختار «مش في المحل».",
  },
  zeroed: {
    label: "وزنها صفر بلا سبب واضح", tone: "amber",
    why: "وزن القطعة في أمارسوفت ولّى صفر، وما فيش فاتورة بيع ولا مسح لمستندها عندنا. غالباً قديمة (قبل ما نبدوا نتابعوا) ولا تسوية مخزون.",
    fix: "لو القطعة في المحل: رجّع وزنها في أمارسوفت. لو مش في المحل: اختار «مش في المحل».",
  },
  elsewhere: {
    label: "في فرع ثاني في أمارسوفت", tone: "amber",
    why: "أمارسوفت يقول القطعة موجودة في فرع ثاني — يعني تحوّلت من غير ما يتعمل تحويل في أمارسوفت.",
    fix: "في أمارسوفت: اعمل تحويل للقطعة للفرع اللي هي فيه فعلاً، وبعدها تتباع عادي.",
  },
  sold_before: {
    label: "متباعة قبل", tone: "red",
    why: "الباركود هذا تباع قبل في فاتورة — يعني الليبل مكرّر، ولا القطعة رجعت للمحل بلا فاتورة رجوع، ولا تباعت قطعة ثانية برقمها.",
    fix: "لو الزبون رجّع القطعة: سجّل فاتورة رجوع. لو الليبل غلط: اطبع ليبلها الصحيح من أمارسوفت. ما تبيعش برقم قطعة ثانية.",
  },
  unknown_tag: {
    label: "الرقم مش موجود في أمارسوفت", tone: "slate",
    why: "الباركود هذا ما لقيناه في مخزون أمارسوفت ولا في فواتيره — غالباً غلط في كتابة الرقم، ولا قطعة جديدة ما تدخلتش.",
    fix: "تأكد من الرقم على الليبل. لو القطعة جديدة: لازم تدخل في أمارسوفت قبل البيع.",
  },
  in_stock: {
    label: "موجودة — تتباع عادي", tone: "green",
    why: "أمارسوفت يقول القطعة موجودة في الفرع هذا.",
    fix: "لو طلعلك «No Stock» برضو: تأكد إنك فاتح أمارسوفت على نفس الفرع، وإن الرقم صحيح.",
  },
};

export const TONE: Record<string, string> = {
  red: "border-red-300 bg-red-50 text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200",
  amber: "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200",
  slate: "border-border bg-muted/50",
  green: "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200",
};

/** «MAKHRRAM-SERVER # admin-13» ← «جهاز admin-13» (أمارسوفت ما يبعتش اسم المستخدم، بس الجهاز/الجلسة). */
export const machineLabel = (m: string | null | undefined) => (m ? `جهاز ${m.split("#").pop()!.trim()}` : "—");

export const whenTripoli = (iso: string | null | undefined) =>
  iso ? new Intl.DateTimeFormat("ar-LY", { timeZone: "Africa/Tripoli", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(iso)) : "—";

export type CheckResult = {
  tag: string; my_branch: string | null; stock_synced_at: string | null;
  stock: { branch: string; in_stock: boolean; grams: number; grams_in: number; type: string | null; karat: string | null; received_on: string | null; sold_on: string | null; changed_at: string | null }[];
  entry: { status: "A" | "E" | "D" | string; at: string; machine: string | null }[];
  invoices: { branch: string; no: string; at: string; deleted: boolean; seller: string | null; grams: number | null }[];
  returns: { branch: string; no: string; at: string }[];
  reports: number;
  note: { status: string; note: string | null; at: string } | null;
};

/** نفس منطق stock_issues() في قاعدة البيانات — للقطعة الوحدة، ومع فرع اللي يشيّك. */
export function verdict(r: CheckResult, branch: string | null): Reason {
  const live = r.stock.filter((s) => s.in_stock).map((s) => s.branch);
  if (live.length) return !branch || live.includes(branch) ? "in_stock" : "elsewhere";
  const sold = r.invoices.find((i) => !i.deleted);
  if (sold && !r.returns.some((x) => x.at > sold.at)) return "sold_before";
  if (r.entry.some((e) => e.status === "D")) return "entry_deleted";
  if (r.invoices.some((i) => i.deleted)) return "invoice_deleted";
  if (!r.stock.length) return "unknown_tag";
  if (r.stock.some((s) => s.sold_on)) return "sold_no_invoice";
  return "zeroed";
}

export const NOTE_STATUS: Record<string, string> = {
  fixing: "قيد الإصلاح في أمارسوفت",
  not_in_shop: "مش في المحل (فعلاً مشت)",
  ignore: "تجاهل",
  note: "ملاحظة",
};

export const liveText = (bs: string[] | null | undefined) => (bs?.length ? bs.map(branchLabel).join("، ") : "—");

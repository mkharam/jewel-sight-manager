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
    label: "محسوبة على فرع ثاني — عادي", tone: "slate",
    why: "القطعة بباركود فرع ثاني وأمارسوفت يحسبها هناك: تحوّلت بين الفروع والباركود قعد على فرعها الأول لأنها محسوبة من وزنه. هذا عادي، مش مشكلة.",
    fix: "تتباع على حساب فرعها الأول زي ما تعوّدتوا. لو تبي أمارسوفت يحسبها هنا: اعمل تحويل.",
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
  stock: { branch: string; in_stock: boolean; grams: number; grams_in: number; type: string | null; karat: string | null; received_on: string | null; sold_on: string | null; changed_at: string | null
    mv_pcs?: number | null; mv_grams?: number | null; mv_last_type?: string | null; mv_last_no?: string | null; mv_last_on?: string | null }[];
  entry: { status: "A" | "E" | "D" | string; at: string; machine: string | null }[];
  invoices: { branch: string; no: string; at: string; deleted: boolean; seller: string | null; grams: number | null }[];
  returns: { branch: string; no: string; at: string }[];
  reports: number;
  note: { status: string; note: string | null; at: string } | null;
};

export const isLive = (s: CheckResult["stock"][number]) => (s.mv_pcs != null ? s.mv_pcs > 0 : s.in_stock);

/** نفس منطق stock_issues() في قاعدة البيانات — للقطعة الوحدة، ومع فرع اللي يشيّك. */
export function verdict(r: CheckResult, branch: string | null): Reason {
  // موجودة = زي ما شاشة البيع في أمارسوفت تشوفها (حركاتها)؛ الرصيد المخزّن بس لو الحركات مش محسوبة.
  const live = r.stock.filter(isLive).map((s) => s.branch);
  if (live.length) return !branch || live.includes(branch) ? "in_stock" : "elsewhere";
  const sold = r.invoices.find((i) => !i.deleted);
  if (sold && !r.returns.some((x) => x.at > sold.at)) return "sold_before";
  if (r.entry.some((e) => e.status === "D")) return "entry_deleted";
  if (r.invoices.some((i) => i.deleted)) return "invoice_deleted";
  if (!r.stock.length) return "unknown_tag";
  if (r.stock.some((s) => s.sold_on)) return "sold_no_invoice";
  return "zeroed";
}

/** أنواع مستندات أمارسوفت في سجل الحركة (trn_stockdB). */
const MOVE_NAMES: Record<string, string> = {
  TSF: "إدخال (تكويد)", SRC: "استلام من فرع", STB: "تحويل لفرع", RSL: "بيع", SRT: "رجوع بيع", OPN: "رصيد أول السنة", PUR: "شراء",
};
export const moveLabel = (type: string | null | undefined, no?: string | null, on?: string | null) =>
  type ? `${MOVE_NAMES[type] ?? type}${no ? ` ${no}` : ""}${on ? ` · ${on}` : ""}` : "—";

/** وين القطعة حسب حركاتها في أمارسوفت (مش رصيده المخزّن اللي فيه أغلاط): الفروع اللي صافي حركتها فيها أكثر من صفر. */
export const movementBranches = (r: CheckResult) => r.stock.filter((s) => (s.mv_pcs ?? 0) > 0).map((s) => s.branch);
export const hasMovements = (r: CheckResult) => r.stock.some((s) => s.mv_pcs != null);

export const NOTE_STATUS: Record<string, string> = {
  fixing: "قيد الإصلاح في أمارسوفت",
  not_in_shop: "مش في المحل (فعلاً مشت)",
  ignore: "تجاهل",
  note: "ملاحظة",
};

export const liveText = (bs: string[] | null | undefined) => (bs?.length ? bs.map(branchLabel).join("، ") : "—");

/** سطر من «آخر التغييرات» (stock_recent_changes). */
export type ChangeRow = { tag: string; at: string; kind: string; branch_code: string | null; machine: string | null; detail: Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
export type ChangeGroup = "return_by_delete" | "invoice_deleted" | "entry_deleted" | "invoice_edited" | "returned" | "stock" | "reported";
export const CHANGE_GROUPS: { key: ChangeGroup | "all"; label: string }[] = [
  { key: "all", label: "الكل" },
  { key: "return_by_delete", label: "مسح بدل رجوع" },
  { key: "invoice_deleted", label: "فواتير انمسحت" },
  { key: "entry_deleted", label: "مستند إدخال انمسح" },
  { key: "invoice_edited", label: "فواتير تعدّلت" },
  { key: "returned", label: "رجوع" },
  { key: "stock", label: "تبديل في المخزون" },
  { key: "reported", label: "بلاغات" },
];
const ld0 = (d: unknown) => `${Math.round(Number(d ?? 0) / 1000).toLocaleString("en-US")} د.ل`;

/** شن صار بالكلام، ولونه، وأنهي مجموعة. «مسح بدل رجوع»: فاتورة بيع انمسحت، القطعة رجعت للمخزون، بلا فاتورة رجوع ولا فاتورة جديدة. */
export function describeChange(c: ChangeRow): { label: string; tone: "red" | "amber" | "slate" | "green"; lines: string[]; groups: ChangeGroup[] } {
  const d = c.detail ?? {};
  switch (c.kind) {
    case "entry_deleted":
      return d.date_match
        ? { label: `انمسح مستند إدخالها (TSF ${Number(d.doc)})`, tone: d.in_stock ? "amber" : "red", groups: ["entry_deleted"],
            lines: [d.in_stock ? "القطعة مازالت في المخزون." : "القطعة طلعت من المخزون بسبب المسح — «No Stock» لما تتباع."] }
        : { label: `انمسح مستند رقم ${Number(d.doc)} (بتاريخ ${d.doc_date} — مش يوم دخول القطعة)`, tone: "slate", groups: ["entry_deleted"],
            lines: ["غالباً مستند ثاني بنفس الرقم، مش مستند القطعة هذي."] };
    case "invoice_deleted": {
      const when = [d.printed && "بعد ما تطبعت", d.later_day && `بعد يوم البيع (${d.sale_date})`, !d.printed && !d.later_day && d.minutes != null && `بعد ${d.minutes} دقيقة من تسجيلها`].filter(Boolean).join(" و");
      const base = [`الفاتورة: ${d.grams ?? "—"} جم بـ ${ld0(d.amount)}${d.customer ? ` · الزبون ${d.customer}` : ""} · انمسحت ${when}`];
      if (d.resold) return { label: `انمسحت فاتورة بيعها ${d.invoice} وتسجّلت في فاتورة ${d.resold.invoice}`, tone: "amber", groups: ["invoice_deleted"], lines: [...base, "غالباً تصحيح (سعر ولا زبون)."] };
      if (d.returned) return { label: `انمسحت فاتورة بيعها ${d.invoice} (وفيه فاتورة رجوع)`, tone: "amber", groups: ["invoice_deleted"], lines: base };
      // انمسحت دقايق بعد ما تسجّلت، قبل الطباعة ونفس اليوم = إلغاء عند الكاشير، مش رجوع.
      if (d.in_stock && !d.printed && !d.later_day && Number(d.minutes ?? 0) <= 60)
        return { label: `اتلغت فاتورة ${d.invoice} قبل ما تتطبع (بعد ${d.minutes ?? 0} دقيقة)`, tone: "amber", groups: ["invoice_deleted"], lines: [...base, "القطعة رجعت للمخزون — غالباً الزبون ما كمّلش."] };
      if (d.in_stock) return { label: `مسح بدل رجوع: فاتورة ${d.invoice} انمسحت والقطعة رجعت للمخزون`, tone: "red", groups: ["return_by_delete", "invoice_deleted"],
        lines: [...base, "ما فيش فاتورة رجوع — القطعة رجعت للمخزون بمسح فاتورة البيع، والبيع ولّى كأنه ما صارش."] };
      return { label: `انمسحت فاتورة بيعها ${d.invoice} والقطعة مش في المخزون`, tone: "red", groups: ["invoice_deleted"], lines: [...base, "ما تسجّلتش في فاتورة ثانية ولا رجعت للمخزون."] };
    }
    case "invoice_line_changed":
      return { label: `تبدّل سطرها في فاتورة ${d.invoice}`, tone: "amber", groups: ["invoice_edited"],
        lines: [`كانت ${d.old_grams ?? "—"} جم بـ ${ld0(d.old_amount)} ← ولّت ${d.new_grams ?? "—"} جم بـ ${ld0(d.new_amount)}`] };
    case "removed_from_invoice":
      return { label: `تشالت من فاتورة ${d.invoice}`, tone: "red", groups: ["invoice_edited"],
        lines: [`كانت فيها ${d.old_grams ?? "—"} جم بـ ${ld0(d.old_amount)}${d.customer ? ` · الزبون ${d.customer}` : ""}`] };
    case "returned":
      return { label: `رجعت بفاتورة رجوع ${d.invoice}`, tone: "green", groups: ["returned"], lines: [`${d.grams ?? "—"} جم بـ ${ld0(d.amount)}${d.customer ? ` · ${d.customer}` : ""}`] };
    case "reported":
      return { label: `بلاغ من ${d.by ?? "موظف"}: ما تتباعش`, tone: "red", groups: ["reported"], lines: d.note ? [`«${d.note}»`] : [] };
    default: {
      const ev = c.kind.replace("stock_", "");
      const lines = ev === "changed" ? Object.entries(d).map(([f, p]) => `${f}: ${String((p as unknown[])[0])} ← ${String((p as unknown[])[1])}`) : [];
      const out = d.in_stock && (d.in_stock as unknown[])[1] === false;
      return { label: ev === "appeared" ? "ظهرت في المخزون" : ev === "removed" ? "انشالت من المخزون" : out ? "طلعت من المخزون بلا بيع" : "تبدّلت في المخزون",
        tone: out || ev === "removed" ? "red" : "slate", groups: ["stock"], lines };
    }
  }
}

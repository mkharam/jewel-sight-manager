// «الكراسة»: سطور الصفحة اللي يقراها الذكاء، وشن منها يبي مراجعة قبل التسجيل.

/** الكراسة مقفولة مؤقتاً (المالك): ما تبانش في القائمة ولا في الرئيسية، والرابط يرجع للرئيسية. رجّعها بـ true. */
export const NOTEBOOK_ENABLED = false;

export type Line = {
  kind: "expense" | "personal" | "payment" | "debt" | "sale" | "other"; amount: number | null; name: string | null; phone?: string | null; note?: string | null;
  raw?: string; cat?: string; invoice_id?: number | null;
  /** الذكاء ما قدرش يقرا حاجة في السطر (رقم ولا كلمة) — يبان أحمر لين المدير يصلّحه ويضغط «تمام». */
  doubt?: string | null;
};
/** المجاميع المكتوبة في الصفحة: الرصيد اللي قبل، الإجمالي، السحب، المتبقي. */
export type Totals = { opening?: number | null; income?: number | null; out?: number | null; balance?: number | null };

/** سطور تطلع من الدرج (عمود السحب): تتقارن بمجموع السحب المكتوب في الصفحة. */
export const OUT_KINDS: Line["kind"][] = ["expense", "personal"];
const MONEY_KINDS: Line["kind"][] = ["expense", "personal", "payment", "debt"];

/** سطر يبي مراجعة: الذكاء شاكّ فيه، ولا مصروف/سحب/دفعة/دين بلا مبلغ. البيعات والمجاميع ما يوقفوش التسجيل. */
export const needsLook = (l: Line) =>
  MONEY_KINDS.includes(l.kind) && (!!l.doubt || l.amount == null || l.amount <= 0);

/** الفرق بين مجموع سطور السحب ومجموع السحب المكتوب (موجب = السطور أكثر). null لو المجموع مش مكتوب. */
export function outCheck(lines: Line[], totals: Totals | null | undefined): number | null {
  if (totals?.out == null) return null;
  const sum = lines.filter((l) => OUT_KINDS.includes(l.kind)).reduce((a, l) => a + (l.amount ?? 0), 0);
  return Math.round((sum - totals.out) * 100) / 100;
}

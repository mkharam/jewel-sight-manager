// حالة ربط MSTRMND (بطاقات الولاء): قاعدة وحدة للشريط فوق الصفحات، ولصفحة البطاقات. نفس القاعدة في ops_problems
// (20261223200000_mstrmnd_outage_alert.sql) — بدّلهم مع بعض.
// last_run_at = آخر دورة ناجحة (الدورة الطايحة ما تلمسهاش)، وerror يتمسح أول ما دورة تنجح.

/** الربط يدور كل 10 دقايق (وزيادة مع كل فاتورة). دورة وحدة تطيح = عادي؛ دورتين ورا بعض بلا نجاح = تنبيه. */
export const MSTRMND_ALERT_MINUTES = 25;

export type MstrmndSync = { mode: string; last_run_at: string | null; auth_error: string | null };
/** blocked: الحساب موقوف/مش مدفوع · denied: 403 بلا سبب · key: المفتاح · error: خطأ ثاني · silent: الدورة ما اشتغلتش أصلاً */
export type OutageKind = "blocked" | "denied" | "key" | "error" | "silent";
export type MstrmndHealth =
  | { state: "ok" }
  | { state: "brief"; error: string }
  | { state: "down"; kind: OutageKind; since: string | null; error: string | null };

export function outageKind(error: string | null): OutageKind {
  if (!error) return "silent";
  if (/blocked|contact support|suspended|unpaid|payment required|\b402\b/i.test(error)) return "blocked";
  if (/\b401\b|api key/i.test(error)) return "key";
  if (/\b403\b/.test(error)) return "denied";
  return "error";
}

/** now = وقت ما وصلت البيانات (مش وقت العرض)، باش تليفون بلا إنترنت ما يطلّعش تنبيه من بيانات قديمة. */
export function mstrmndHealth(s: MstrmndSync | null | undefined, now: number): MstrmndHealth {
  if (!s || s.mode !== "live") return { state: "ok" };
  const late = !s.last_run_at || now - new Date(s.last_run_at).getTime() > MSTRMND_ALERT_MINUTES * 60_000;
  if (late) return { state: "down", kind: outageKind(s.auth_error), since: s.last_run_at, error: s.auth_error };
  return s.auth_error ? { state: "brief", error: s.auth_error } : { state: "ok" };
}

export const OUTAGE_TITLE: Record<OutageKind, string> = {
  blocked: "حساب MSTRMND موقوف",
  denied: "MSTRMND رافض الدخول",
  key: "مفتاح MSTRMND ما عادش يخدم",
  error: "ربط بطاقات الولاء واقف",
  silent: "ربط بطاقات الولاء واقف",
};

export const OUTAGE_AFFECTED =
  "الفواتير الجديدة ما توصلش لبطاقات الزباين، والبطاقات الجديدة وإشعارات الزباين ممكن ما تخدمش.";

export const OUTAGE_ACTION: Record<OutageKind, string> = {
  blocked: "ادخل لحساب MSTRMND وشوف الاشتراك مدفوع ولا لا، وكلّم الدعم متاعهم يفتحوه.",
  denied: "ادخل لحساب MSTRMND: لو الحساب موقوف ولا مش مدفوع كلّم الدعم متاعهم، ولو يخدم عادي معناها المفتاح تبدّل — حط الجديد في أسرار Supabase (MSTRMND_API_KEY).",
  key: "المفتاح تبدّل ولا انمسح: حط الجديد في أسرار Supabase (MSTRMND_API_KEY).",
  error: "جرّب افتح موقع MSTRMND: لو طايح حتى هو استنى، ولو يخدم كلّم الدعم متاعهم.",
  silent: "الدورة ما كمّلتش من عندنا: شيّك الدالة mstrmnd-link في Supabase.",
};

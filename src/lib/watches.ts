import { getImageUrl } from "@/lib/constants";
// حسبة الساعات: الأسعار بالدولار. البيعة «مش معروف دفعها» (انباعت قبل البرنامج) ما تنحسبش دين ولا خالصة.
export type WatchPayment = { id: string; amount_usd: number; amount_lyd: number | null; method: string; paid_on: string; note: string | null };
export type WatchSale = {
  id: string; watch_id: string; branch_id: string | null; sale_no: number | null; sold_on: string | null; price_usd: number;
  customer_name: string | null; customer_phone: string | null; seller: string | null; amarsoft_invoice: string | null; note: string | null;
  payments_known: boolean; returned_on: string | null; refund_usd: number | null; return_reason: string | null;
  created_at: string; payments: WatchPayment[];
};
export type PayState = "paid" | "owing" | "unknown" | "returned";
export type WatchFilter = "stock" | "reserved" | "sold" | "owing" | "unknown" | "returned" | "check";

export const usd = (n: number | null | undefined) =>
  n == null ? "—" : `$${new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(n)}`;

export const paidOf = (s: Pick<WatchSale, "payments">) => s.payments.reduce((t, p) => t + Number(p.amount_usd), 0);
export const leftOf = (s: Pick<WatchSale, "payments" | "price_usd">) =>
  Math.max(0, Math.round((Number(s.price_usd) - paidOf(s)) * 100) / 100);

export function payState(s: Pick<WatchSale, "payments" | "price_usd" | "payments_known" | "returned_on">): PayState {
  if (s.returned_on) return "returned";
  if (leftOf(s) === 0) return "paid";
  return s.payments_known ? "owing" : "unknown";
}

/** البيعة السارية (ما رجعتش) للساعة. */
export const activeSale = (sales: WatchSale[]) => sales.find((s) => !s.returned_on) ?? null;

export function matchesFilter(w: { status: string; check_note: string | null }, sales: WatchSale[], f: WatchFilter) {
  const s = activeSale(sales);
  switch (f) {
    case "stock": return w.status !== "sold";
    case "reserved": return w.status === "reserved";
    case "sold": return w.status === "sold";
    case "owing": return !!s && payState(s) === "owing";
    case "unknown": return !!s && payState(s) === "unknown";
    case "returned": return sales.some((x) => x.returned_on);
    case "check": return !!w.check_note;
  }
}

/** البحث: الكود ينلقى حتى بفراغات أو شرطات أو حروف صغيرة. */
export function matchesSearch(term: string, fields: (string | null | undefined)[]) {
  const t = term.trim().toLowerCase();
  if (!t) return true;
  const squash = (v: string) => v.toLowerCase().replace(/[\s.\-/]/g, "");
  return fields.some((f) => f && (f.toLowerCase().includes(t) || (squash(t) && squash(f).includes(squash(t)))));
}

// Photos of the model from the web ship with the app (public/watch-models) and are shared by several watches,
// so they are never deleted from storage. A photo taken in the shop lives in storage like product photos.
const isModelPhoto = (path: string | null | undefined) => !!path?.startsWith("watch-models/");
export const watchPhotoUrl = (path: string | null | undefined) =>
  isModelPhoto(path) ? `${import.meta.env.BASE_URL}${path}` : getImageUrl(path);
export const ownPhotos = (paths: (string | null | undefined)[]) => paths.filter((p) => !isModelPhoto(p));

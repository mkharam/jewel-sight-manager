import { describe, expect, it } from "vitest";
import { activeSale, leftOf, matchesFilter, matchesSearch, ownPhotos, payState, watchPhotoUrl, type WatchSale } from "@/lib/watches";

const sale = (o: Partial<WatchSale> = {}, paid: number[] = []): WatchSale => ({
  id: "s", watch_id: "w", branch_id: null, sale_no: null, sold_on: null, price_usd: 10000, customer_name: null, customer_phone: null,
  seller: null, amarsoft_invoice: null, note: null, payments_known: true, returned_on: null, refund_usd: null, return_reason: null, created_at: "",
  payments: paid.map((amount_usd, i) => ({ id: String(i), amount_usd, amount_lyd: null, method: "cash", paid_on: "2026-12-01", note: null })), ...o,
});

describe("watches", () => {
  it("tracks what is left on instalments", () => {
    expect(leftOf(sale({}, [4000, 2500]))).toBe(3500);
    expect(payState(sale({}, [4000]))).toBe("owing");
    expect(payState(sale({}, [4000, 6000]))).toBe("paid");
  });
  it("an old sale with no payment data is neither a debt nor settled", () => {
    const s = sale({ payments_known: false });
    expect(payState(s)).toBe("unknown");
    expect(matchesFilter({ status: "sold", check_note: null }, [s], "owing")).toBe(false);
    expect(matchesFilter({ status: "sold", check_note: null }, [s], "unknown")).toBe(true);
  });
  it("a returned watch is back in stock and owes nothing", () => {
    const s = sale({ returned_on: "2026-12-20" }, [4000]);
    const w = { status: "available", check_note: null };
    expect(activeSale([s])).toBeNull();
    expect(matchesFilter(w, [s], "stock")).toBe(true);
    expect(matchesFilter(w, [s], "returned")).toBe(true);
    expect(matchesFilter(w, [s], "owing")).toBe(false);
  });
  it("finds a serial however it is typed", () => {
    expect(matchesSearch("44 ye-67", ["44YE6762"])).toBe(true);
    expect(matchesSearch("zzz", ["44YE6762", null])).toBe(false);
  });
  it("shows shared model photos from the app and never deletes them", () => {
    expect(watchPhotoUrl("watch-models/126610ln-1.webp")).toBe("/watch-models/126610ln-1.webp");
    expect(watchPhotoUrl(null)).toBeNull();
    expect(ownPhotos(["watch-models/126610ln-1.webp", "watches/a/1.jpg", null])).toEqual(["watches/a/1.jpg", null]);
  });
});

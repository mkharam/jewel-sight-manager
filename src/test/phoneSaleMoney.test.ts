import { describe, expect, it } from "vitest";
import { floorDirhams, piecesMoney, splitProblem, statusView } from "@/lib/phoneSale";
import { invoiceView, salePayments, whatsappLink } from "@/lib/phoneSaleInvoice";
import type { PhoneSaleRow } from "@/lib/phoneSale";

describe("floorDirhams (حد أمارسوفت الأدنى)", () => {
  it("يطابق رسالة أمارسوفت: 80.92 جم × (650 × 0.75 + 25) = 41,471.5", () => {
    expect(floorDirhams(80.92, 0.75, 25, 650)).toBe(41471500);
  });
  it("معلومة ناقصة = ما نعرفوش", () => {
    expect(floorDirhams(null, 0.75, 25, 650)).toBeNull();
    expect(floorDirhams(10, null, 25, 650)).toBeNull();
    expect(floorDirhams(10, 0.75, 25, null)).toBeNull();
  });
  it("بلا أجور صنع = الذهب بس", () => {
    expect(floorDirhams(10, 0.75, null, 600)).toBe(4500000);
  });
});

describe("piecesMoney", () => {
  it("يجمع أسعار القطع ويطبّق خصم الولاء بالدينار الكامل", () => {
    expect(piecesMoney([45000, 5000], 5)).toEqual({ gross: 50000000, discount: 2500000, net: 47500000 });
  });
  it("قطعة بلا سعر = ما فيش مجموع", () => {
    expect(piecesMoney([45000, null], 0)).toBeNull();
  });
});

describe("splitProblem (الدفع المقسوم)", () => {
  it("المجموع لازم يساوي الصافي", () => {
    expect(splitProblem([{ account: "CASH", ld: 13000 }, { account: "SELL", ld: 30000 }], 43000000)).toBeNull();
    expect(splitProblem([{ account: "CASH", ld: 13000 }, { account: "SELL", ld: 20000 }], 43000000)).toMatch(/لازم يساوي الصافي/);
  });
  it("سطرين على الأقل وكل سطر بمبلغ", () => {
    expect(splitProblem([{ account: "CASH", ld: 1 }], 1000)).toMatch(/سطرين/);
    expect(splitProblem([{ account: "CASH", ld: null }, { account: "BANK", ld: 1 }], 1000)).toMatch(/مبلغ/);
  });
});

describe("statusView مع نتيجة الكمبيوتر", () => {
  const base = { status: "waiting" as const, created_at: new Date().toISOString(), invoice_no: null, typed_at: null };
  it("انحفظت", () => expect(statusView({ ...base, typer_state: "saved", typer_invoice_no: "1295" }).label).toContain("فاتورة 1295"));
  it("وقف", () => expect(statusView({ ...base, typer_state: "needs_employee", typer_message: "القطعة مبيوعة" }).label).toContain("القطعة مبيوعة"));
  it("المطابقة تغلب", () => expect(statusView({ ...base, status: "matched", invoice_no: "9", typer_state: "saved" }).label).toContain("✅"));
});

const sale = (over: Partial<PhoneSaleRow> = {}): PhoneSaleRow => ({
  id: "s", branch_code: "01", created_at: "2026-12-07T10:00:00Z", created_by: "u", seller: "x", customer_name: "علي", customer_phone: "0912345678",
  payment: "credit", agreed_dirhams: 43000000, note: null, items: [{ tag: "01004370", photo: "p", read: "typed", type_name: "طقم", karat: "18", grams: 80.92, price_dirhams: 45000000 }],
  status: "waiting", issues: [], matched_at: null, invoice_id: null, invoice_no: null, invoice_net: null, invoice_sman: null,
  invoice_customer: null, invoice_seen_at: null, gross_dirhams: 45000000, loyalty_pct: null, paid_dirhams: 13000000, ...over,
});

describe("فاتورة الطباعة", () => {
  it("آجل بمقدّم = نقداً + آجل", () => {
    expect(salePayments(sale())).toEqual([{ account: "CASH", dirhams: 13000000 }, { account: "SELL", dirhams: 30000000 }]);
  });
  it("نسخة مبدئية من التسجيل", () => {
    const v = invoiceView(sale(), null);
    expect(v.official).toBe(false);
    expect(v.discount).toBe(2000000);
    expect(v.credit).toBe(30000000);
    expect(v.lines[0].amount).toBe(45000000);
  });
  it("الرسمية من أمارسوفت", () => {
    const v = invoiceView(sale(), {
      invoice_no: "1295", invoice_date: "2026-12-07", invoice_time: "18:01:02", net_dirhams: 43000000,
      items: [{ tag: "01004370", desc: "طقم", grams: 80.92, purity: 0.75, amount_dirhams: 45000000 }],
      details: { gross_dirhams: 45000000, discount_dirhams: 2000000, payments: [{ account: "CASH", amount_dirhams: 13000000 }, { account: "SELL", amount_dirhams: 30000000 }] },
    });
    expect(v.official).toBe(true);
    expect(v.date).toBe("2026-12-07 18:01");
    expect(v.lines[0].karat).toBe("18");
    expect(v.credit).toBe(30000000);
  });
  it("واتساب برقم ليبي", () => {
    const link = whatsappLink("0912345678", invoiceView(sale(), null), "حي الأندلس", "https://x/y");
    expect(link).toMatch(/^https:\/\/wa\.me\/218912345678\?text=/);
    expect(whatsappLink("", invoiceView(sale(), null), "x", "u")).toBeNull();
  });
});

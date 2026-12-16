import { describe, expect, it } from "vitest";
import { fmtGap, fmtSale, issuesOf, lateReasons, matches, summaryOf, type InvoiceIssueRow } from "@/lib/invoiceIssues";

const base: InvoiceIssueRow = {
  invoice_no: "100", invoice_date: "2026-12-03", sold_at: "2026-12-03T12:00:00Z", grams: 10, customer: "زبون", phone: "0912345678",
  has_card: true, added_at: "2026-12-03T12:01:00Z", printed_at: "2026-12-03T12:02:00Z", machine: "PC1", late_days: 0,
  printed_ok: true, on_time: true, outage: false, repeat_customer: true, pcs: 1, old_pcs: 0,
};
const row = (x: Partial<InvoiceIssueRow>) => ({ ...base, ...x });

describe("invoiceIssues", () => {
  it("full invoice has no problems", () => {
    expect(issuesOf(base).filter((x) => x.bad)).toEqual([]);
    expect(matches(base, "bad")).toBe(false);
  });

  it("explains why an invoice is late", () => {
    expect(lateReasons(row({ on_time: false, late_days: 2, added_at: "2026-12-05T09:00:00Z", printed_at: null })))
      .toEqual(["دخلت المنظومة بعد يومها بـيومين", "ما انطبعتش"]);
    expect(lateReasons(row({ on_time: false, printed_ok: false, printed_at: "2026-12-03T12:26:00Z" })))
      .toEqual(["انطبعت بعد 25 دقيقة من ما دخلت (لازم في 10 دقايق)"]);
  });

  it("outage and unknown entry are not counted as late", () => {
    const out = row({ on_time: null, outage: true, late_days: 3 });
    expect(matches(out, "late")).toBe(false);
    expect(matches(out, "skip")).toBe(true);
    expect(matches(row({ added_at: null, on_time: null, printed_at: null }), "skip")).toBe(true);
  });

  it("customer name/phone and loyalty card", () => {
    expect(issuesOf(row({ phone: null, has_card: false })).map((x) => x.text))
      .toEqual(["📝 الاسم بس — ناقص رقم الزبون", "💳 بلا رقم — ما نعرفوش بطاقة الولاء"]);
    expect(issuesOf(row({ customer: null })).map((x) => x.key)).toEqual(["rec"]);
    expect(issuesOf(row({ has_card: false }))[0].text).toBe("💳 الزبون ما عندهش بطاقة الولاء");
  });

  it("summary counts match the filters", () => {
    const s = summaryOf([base, row({ has_card: false }), row({ on_time: false, late_days: 1 }), row({ outage: true, on_time: null, repeat_customer: false, old_pcs: 2 })]);
    expect(s).toMatchObject({ total: 4, known: 3, late: 1, card: 1, rec: 0, skip: 1, bad: 2, old: 1, repeat: 3, fresh: 1 });
  });

  it("late invoice: sale hour is the entry hour, so only the day is shown", () => {
    expect(fmtSale(row({ late_days: 5, sold_at: "2026-12-01T11:00:00Z" }))).toContain("الساعة مش معروفة");
    expect(fmtSale(row({ late_days: 5, sold_at: "2026-12-01T11:00:00Z" }))).not.toContain("13:00");
    expect(fmtSale(base)).toContain("14:00");
  });

  it("gap words", () => {
    expect(fmtGap(5)).toBe("5 دقيقة");
    expect(fmtGap(190)).toBe("3 ساعات و10 دقيقة");
    expect(fmtGap(2 * 24 * 60)).toBe("يومين");
  });
});

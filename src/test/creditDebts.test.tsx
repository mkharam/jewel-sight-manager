import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { debtMessage } from "@/lib/creditUsd";

const insert = vi.fn();
const rpc = vi.fn();
let rows: Record<string, unknown>[] = [];
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: (name: string, args?: unknown) => {
      rpc(name, args);
      return Promise.resolve(name === "credit_debts" ? { data: rows, error: null } : { data: 1, error: null });
    },
    from: () => ({ insert: (row: unknown) => { insert(row); return Promise.resolve({ error: null }); } }),
  },
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import CreditDebts from "@/components/money/CreditDebts";

// دين جديد بالدولار (60,000 د.ل يوم كان الدولار 10.65) ودين قديم بالدينار — نفس الزبون.
const usdDebt = {
  invoice_id: 11, branch_code: "03", invoice_no: "5001", sold_at: "2026-12-06T10:00:00Z", customer: "علي", phone9: "912345678", seller: "سالم",
  credit_dirhams: "63830954", paid_dirhams: "0", last_paid_on: null,
  is_usd: true, credit_usd: "5633.80", paid_usd: "0", usd_rate: "10.65", rate_day: "2026-12-06", sale_dirhams: "60000000",
  rate_today: "11.33", rate_today_day: "2026-12-06", notified_at: null, notified_by: null,
};
const oldDebt = {
  invoice_id: 12, branch_code: "03", invoice_no: "4001", sold_at: "2026-10-01T10:00:00Z", customer: "علي", phone9: "912345678", seller: "سالم",
  credit_dirhams: "4000000", paid_dirhams: "0", last_paid_on: null,
  is_usd: false, credit_usd: null, paid_usd: null, usd_rate: null, rate_day: null, sale_dirhams: null,
  rate_today: "11.33", rate_today_day: "2026-12-06", notified_at: null, notified_by: null,
};

function page() {
  render(<QueryClientProvider client={new QueryClient()}><CreditDebts /></QueryClientProvider>);
}
async function openCustomer() {
  fireEvent.click(await screen.findByRole("button", { name: /0912345678/ }));
}
const usdLine = () => screen.getByText(/فاتورة 5001/).closest("div.rounded-lg") as HTMLElement;
const oldLine = () => screen.getByText(/فاتورة 4001/).closest("div.rounded-lg") as HTMLElement;

describe("debtMessage", () => {
  it("states the debt in dollars and today's dinar value", () => {
    const text = debtMessage({ name: "علي", branchCode: "03", rate: 11.33,
      invoices: [{ invoice_no: "5001", sold_at: "2026-12-06T10:00:00Z", credit_usd: 5633.8, left_usd: 5000 }] });
    expect(text).toContain("السلام عليكم علي");
    expect(text).toContain("فرع الجرابة");
    expect(text).toContain("فاتورة 5001");
    expect(text).toContain("$5,633.80");
    expect(text).toContain("الباقي عليك: $5,000.00");
    expect(text).toContain("بسعر الدولار اليوم (11.33 د.ل) يساوي 56,650 د.ل");
  });
});

describe("CreditDebts", () => {
  beforeEach(() => {
    insert.mockReset();
    rpc.mockReset();
    rows = [usdDebt, oldDebt];
  });

  it("shows dollar debts with today's dinar value and flags customers not yet told", async () => {
    page();
    expect(await screen.findByText(/منها بالدولار/)).toHaveTextContent("$5,633.80");
    expect(screen.getByText(/1 زبون عليه دين بالدولار وما تبلّغش/)).toBeInTheDocument();
    expect(screen.getByText("ما تبلّغش بالدولار")).toBeInTheDocument();
    // فرع واحد بس (مشرف الفرع) — ما فيش أزرار فروع.
    expect(screen.queryByRole("button", { name: "كل الفروع" })).toBeNull();
  });

  it("opens WhatsApp with the dollar message and records that the customer was told", async () => {
    page();
    await openCustomer();
    const link = screen.getByRole("link", { name: /بلّغه بواتساب/ });
    const href = decodeURIComponent(link.getAttribute("href")!);
    expect(href.startsWith("https://wa.me/218912345678?text=")).toBe(true);
    expect(href).toContain("$5,633.80");
    expect(href).not.toContain("4001"); // الدين القديم بالدينار ما يدخلش في رسالة الدولار
    fireEvent.click(link);
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("credit_mark_notified", { p_invoice_ids: [11] }));
  });

  it("records a dollar payment as dollars, leaving the dinar value to the database", async () => {
    page();
    await openCustomer();
    const line = usdLine();
    fireEvent.click(within(line).getByRole("button", { name: "تسجيل دفعة" }));
    fireEvent.click(within(line).getByRole("button", { name: "دفع بالدولار" }));
    fireEvent.change(within(line).getByLabelText("المبلغ بالدولار"), { target: { value: "100" } });
    fireEvent.click(within(line).getByRole("button", { name: "سجّل" }));
    await waitFor(() => expect(insert).toHaveBeenCalledTimes(1));
    expect(insert.mock.calls[0][0]).toMatchObject({ invoice_id: 11, currency: "USD", amount_usd: 100 });
    expect(insert.mock.calls[0][0]).not.toHaveProperty("amount_dirhams");
  });

  it("converts a dinar payment at today's rate and refuses more than what is left", async () => {
    page();
    await openCustomer();
    const line = usdLine();
    fireEvent.click(within(line).getByRole("button", { name: "تسجيل دفعة" }));
    const amount = within(line).getByLabelText("المبلغ بالدينار") as HTMLInputElement;
    expect(amount.value).toBe("63831"); // $5,633.80 × 11.33
    fireEvent.change(amount, { target: { value: "70000" } });
    expect(within(line).getByText(/أكثر من الباقي/)).toBeInTheDocument();
    expect(within(line).getByRole("button", { name: "سجّل" })).toBeDisabled();
    fireEvent.change(amount, { target: { value: "11330" } });
    expect(within(line).getByText(/\$1,000.00/)).toBeInTheDocument();
    fireEvent.click(within(line).getByRole("button", { name: "سجّل" }));
    await waitFor(() => expect(insert).toHaveBeenCalledTimes(1));
    expect(insert.mock.calls[0][0]).toMatchObject({ invoice_id: 11, amount_dirhams: 11330000 });
  });

  it("keeps old dinar debts and their payments exactly as before", async () => {
    page();
    await openCustomer();
    const line = oldLine();
    expect(line).toHaveTextContent("دين قديم بالدينار");
    fireEvent.click(within(line).getByRole("button", { name: "تسجيل دفعة" }));
    fireEvent.click(within(line).getByRole("button", { name: "سجّل" }));
    await waitFor(() => expect(insert).toHaveBeenCalledTimes(1));
    expect(insert.mock.calls[0][0]).toEqual(expect.objectContaining({ invoice_id: 12, amount_dirhams: 4000000 }));
    expect(insert.mock.calls[0][0]).not.toHaveProperty("currency");
  });

  it("still works before the dollar columns exist", async () => {
    rows = [{ invoice_id: 12, branch_code: "01", invoice_no: "4001", sold_at: "2026-10-01T10:00:00Z", customer: "علي", phone9: null, seller: null,
      credit_dirhams: 4000000, paid_dirhams: 0, last_paid_on: null }];
    page();
    expect(await screen.findByText(/باقي على الزبائن/)).toHaveTextContent("4,000 د.ل");
    expect(screen.queryByText(/منها بالدولار/)).toBeNull();
  });
});

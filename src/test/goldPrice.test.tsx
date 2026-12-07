import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { businessToday } from "@/lib/dates";

// سعر اليوم اللي حسبه النظام تلقائياً الساعة 9:30 — الحالة اللي كان فيها «حفظ» يفشل بخطأ تكرار.
const today = businessToday();
const rows = [
  { id: "a", karat: "18K", price_per_gram: 1500, transfer_price: 1550, making_charge: 0, effective_date: today, source: "auto", created_at: today },
  { id: "b", karat: "21K", price_per_gram: 1650, transfer_price: 1700, making_charge: 0, effective_date: today, source: "auto", created_at: today },
];

const upsert = vi.fn();
vi.mock("@/integrations/supabase/client", () => {
  // سلسلة استعلام بسيطة: أي فلتر يرجّع نفسها، والانتظار يرجّع صفوف الجدول.
  const query = (data: unknown) => {
    const q: Record<string, unknown> = {};
    for (const m of ["select", "order", "limit", "neq", "not", "eq"]) q[m] = () => q;
    q.then = (res: (v: unknown) => unknown) => Promise.resolve({ data, error: null }).then(res);
    return q;
  };
  return {
    supabase: {
      from: (table: string) => ({
        ...query(table === "gold_prices" ? rows : []),
        upsert: (row: unknown, opts: unknown) => { upsert(row, opts); return Promise.resolve({ error: null }); },
      }),
    },
  };
});

const auth = { roles: ["admin"] as string[], rolesLoading: false };
vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "u1" }, ...auth }),
  isManagerOrAdmin: (roles: string[]) => roles.some((r) => ["admin", "supervisor", "manager"].includes(r)),
}));
vi.mock("@/hooks/useAppSettings", () => ({
  useShowPricesSetting: () => ({ enabled: true, setEnabled: vi.fn(), saving: false }),
  usePriceRangeSetting: () => ({ range: { enabled: false, min: null, max: null }, setRange: vi.fn(), saving: false }),
}));
vi.mock("@/components/GoldSpotSuggestion", () => ({ default: () => null }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

import GoldPrice from "@/pages/GoldPrice";

function page() {
  const ui = (
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter><GoldPrice /></MemoryRouter>
    </QueryClientProvider>
  );
  const r = render(ui);
  return { rerender: () => r.rerender(ui) };
}

describe("GoldPrice", () => {
  beforeEach(() => {
    upsert.mockReset();
    auth.roles = ["admin"];
    auth.rolesLoading = false;
  });

  it("shows cash and transfer and pins today's auto price as manual", async () => {
    page();
    const pin = await screen.findAllByRole("button", { name: /ثبّت سعر اليوم/ });
    expect(screen.getAllByText(/محسوب تلقائياً اليوم/)).toHaveLength(2);
    fireEvent.click(pin[0]);
    await waitFor(() => expect(upsert).toHaveBeenCalledTimes(1));
    expect(upsert.mock.calls[0][0]).toMatchObject({
      karat: "18K", price_per_gram: 1500, transfer_price: 1550, effective_date: today, source: "manual", updated_by: "u1",
    });
    expect(upsert.mock.calls[0][1]).toEqual({ onConflict: "karat,effective_date" });
  });

  it("saves a typed price over today's auto row, transfer defaulting to cash + the current gap", async () => {
    page();
    await screen.findAllByRole("button", { name: /ثبّت سعر اليوم/ });
    const [cash] = screen.getAllByRole("textbox");
    fireEvent.change(cash, { target: { value: "١٥٥٠" } });
    fireEvent.click(screen.getAllByRole("button", { name: /حفظ سعر اليوم/ })[0]);
    await waitFor(() => expect(upsert).toHaveBeenCalledTimes(1));
    expect(upsert.mock.calls[0][0]).toMatchObject({ karat: "18K", price_per_gram: 1550, transfer_price: 1600, source: "manual" });
  });

  it("keeps a typed transfer price and refuses one below cash", async () => {
    page();
    await screen.findAllByRole("button", { name: /ثبّت سعر اليوم/ });
    const boxes = screen.getAllByRole("textbox");
    fireEvent.change(boxes[3], { target: { value: "1700" } });
    fireEvent.change(boxes[4], { target: { value: "1650" } });
    fireEvent.click(screen.getAllByRole("button", { name: /حفظ سعر اليوم/ })[1]);
    expect(upsert).not.toHaveBeenCalled();
    fireEvent.change(boxes[4], { target: { value: "1760" } });
    fireEvent.click(screen.getAllByRole("button", { name: /حفظ سعر اليوم/ })[1]);
    await waitFor(() => expect(upsert).toHaveBeenCalledTimes(1));
    expect(upsert.mock.calls[0][0]).toMatchObject({ karat: "21K", price_per_gram: 1700, transfer_price: 1760 });
  });

  it("locks editing for supervisors, whom the database does not let write prices", async () => {
    auth.roles = ["supervisor"];
    page();
    expect(await screen.findAllByText("تعديل السعر للإدارة فقط.")).toHaveLength(2);
    expect(screen.queryByRole("button", { name: /حفظ سعر اليوم/ })).toBeNull();
    expect(screen.getAllByRole("textbox")[0]).toBeDisabled();
  });

  it("renders after roles finish loading (hooks no longer sit after an early return)", async () => {
    auth.rolesLoading = true;
    const { rerender } = page();
    auth.rolesLoading = false;
    rerender();
    expect(await screen.findAllByRole("button", { name: /ثبّت سعر اليوم/ })).toHaveLength(2);
  });
});

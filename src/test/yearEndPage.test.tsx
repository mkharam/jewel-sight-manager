import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ upsert: vi.fn(), update: vi.fn(), insert: vi.fn(), rpc: vi.fn(), rows: [] as unknown[], links: [] as unknown[] }));
vi.mock("@/lib/amarsoft", () => ({
  sb: {
    rpc: (fn: string, a: unknown) => {
      h.rpc(fn, a);
      const r = { data: fn === "outreach_link_open" ? { branch_name: "النوفليين", branch_phone: "0911111111", who: "none", tier: null, category: "year_end_2026", rows: h.rows } : h.rows, error: null };
      const q = { order: () => q, range: async () => r, then: (ok: (v: unknown) => unknown) => Promise.resolve(r).then(ok) };
      return q;
    },
    from: (t: string) => t === "outreach_links" ? {
      select: () => ({ eq: () => ({ gt: () => ({ order: async () => ({ data: h.links, error: null }) }) }) }),
      insert: async (v: { who: string }) => { h.insert(v); h.links = [{ id: "abc", who: "none", tier: null, expires_at: "2027-01-30" }]; return { error: null }; },
    } : t === "branches" ? {
      select: async () => ({ data: [{ code: "01", phone: null }, { code: "05", phone: "0911111111" }], error: null }),
      update: (v: unknown) => { h.update(v); return { eq: () => ({ select: async () => ({ data: [{ code: "01" }], error: null }) }) }; },
    } : { upsert: async (v: unknown) => { h.upsert(v); return { error: null }; } },
  },
}));
import { MemoryRouter, Route, Routes } from "react-router-dom";
import LoyaltyOutreach from "@/components/loyalty/LoyaltyOutreach";
import OutreachLink from "@/pages/OutreachLink";

const row = (o: object) => ({ phone9: "911234567", phone: "0911234567", full_name: "سالم", branch_code: "05", branch_name: "النوفليين", purchase_days: 1, total_ld: 60000,
  last_at: "2026-12-01T10:00:00Z", has_card: false, card_level: null, card_installed: false, five: false, gold: false, silver: false, contacted: [], ...o });
beforeEach(() => {
  h.rows = [row({}), row({ phone9: "922222222", phone: "0922222222", full_name: "هدى", has_card: true }), row({ phone9: "933333333", phone: "0933333333", full_name: "منى", branch_code: "01", branch_name: "حي الأندلس" })];
});
const show = () => render(<QueryClientProvider client={new QueryClient()}><LoyaltyOutreach /></QueryClientProvider>);

it("تبدا باللي بلا بطاقة، واختيار الفرع يوري زباينه ورقمه", async () => {
  show();
  expect(await screen.findByText("سالم")).toBeTruthy();
  expect(screen.queryByText("هدى")).toBeNull();
  fireEvent.click(await screen.findByText("0911111111"));
  expect(screen.queryByText("منى")).toBeNull();
});
it("الإرسال يفتح واتساب برقم الفرع في الرسالة، ويعلّمه «تم»", async () => {
  const open = vi.spyOn(window, "open").mockReturnValue(null);
  show();
  await screen.findByText("0911111111");
  fireEvent.click(screen.getAllByLabelText("افتح الرسالة في واتساب")[0]);
  const url = decodeURIComponent(String(open.mock.calls[0][0]));
  expect(url).toContain("wa.me/218911234567");
  expect(url).toContain("0911111111");
  await waitFor(() => expect(screen.queryByText("سالم")).toBeNull());
  expect(h.upsert).toHaveBeenCalledWith({ phone9: "911234567", category: "year_end_2026" });
});
it("حفظ رقم فرع ناقص", async () => {
  show();
  fireEvent.click(await screen.findByText("ناقص رقم الفرع"));
  fireEvent.change(screen.getByPlaceholderText("09x xxx xxxx"), { target: { value: "0921234567" } });
  fireEvent.click(screen.getByText("حفظ"));
  await waitFor(() => expect(h.update).toHaveBeenCalledWith({ phone: "0921234567" }));
});

it("رابط المجموعة: يتصنع للفرع والمجموعة، ويتبعت لواتساب الفرع", async () => {
  const open = vi.spyOn(window, "open").mockReturnValue(null);
  open.mockClear();
  show();
  fireEvent.click(await screen.findByText("0911111111"));
  await waitFor(() => expect((screen.getByText("اصنع الرابط") as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(screen.getByText("اصنع الرابط"));
  fireEvent.click(await screen.findByText("ابعته للفرع"));
  expect(h.insert).toHaveBeenCalledWith({ branch_code: "05", who: "none", tier: null });
  const url = decodeURIComponent(String(open.mock.calls[0][0]));
  expect(url).toContain("wa.me/218911111111");
  expect(url).toContain("/outreach/abc");
});
it("الفرع يفتح الرابط: الرسالة جاهزة، والإرسال يعلّم «تم» عن طريق الرابط", async () => {
  const open = vi.spyOn(window, "open").mockReturnValue(null);
  open.mockClear();
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={["/outreach/abc"]}><Routes><Route path="/outreach/:id" element={<OutreachLink />} /></Routes></MemoryRouter></QueryClientProvider>);
  await screen.findByText("سالم");
  fireEvent.click(screen.getAllByLabelText("افتح الرسالة في واتساب")[0]);
  expect(decodeURIComponent(String(open.mock.calls[0][0]))).toContain("كل عام وانت بخير");
  await waitFor(() => expect(screen.queryByText("سالم")).toBeNull());
  expect(h.rpc).toHaveBeenCalledWith("outreach_link_mark", { p_id: "abc", p_phone9: "911234567", p_done: true });
});

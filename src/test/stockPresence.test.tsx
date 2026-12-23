import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const rpc = vi.fn();
let stock: Row[] = [];

// جدول وهمي: كل فلتر يرجّع نفسه، والنتيجة قطع المخزون.
function table(name: string) {
  const q: Record<string, unknown> = {};
  for (const m of ["select", "eq", "neq", "or", "ilike", "order", "limit", "range", "filter"]) {
    q[m] = () => q;
  }
  q.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: name === "amarsoft_stock" ? stock : [], error: null }).then(ok);
  return q;
}
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a), from: (n: string) => table(n) } }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ roles: ["manager"] }), hasRole: () => false }));

import UncertainStock from "@/components/stock/UncertainStock";
import PosStock from "@/pages/PosStock";
import { pieceState, sumUncertain, uncertainBy, type UncertainPiece } from "@/lib/stockPresence";

const piece = (tag: string, branch_code: string, grams: number, extra: Partial<UncertainPiece> = {}): UncertainPiece => ({
  tag, branch_code, grams, type_name: "طقم كامل", karat: "18", received_on: "2026-08-17", supplier_code: "S1", supplier_name: "لوزان", entry_deleted: false, ...extra,
});
const rows = [piece("01000001", "01", 300), piece("01000002", "01", 50.5, { entry_deleted: true }), piece("05000001", "05", 20, { supplier_code: "S2" })];
const row = (tag: string, x: Row): Row => ({ branch_code: "01", tag, type_name: "خاتم", karat: "18", grams: 0, grams_in: 10, in_stock: false, sold_on: null, received_on: "2026-08-01", ...x });

const wrap = (ui: React.ReactElement) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter>{ui}</MemoryRouter></QueryClientProvider>,
);

beforeEach(() => {
  stock = [];
  rpc.mockReset();
  rpc.mockImplementation((name: string) => Promise.resolve({
    data: name === "amarsoft_stock_uncertain" ? rows
      : name === "amarsoft_stock_summary" ? [{ branch_code: "01", branch_name: "حي الأندلس", karat: "18", pieces: 7, grams: 1000, pure_grams: 750 }] : [],
    error: null,
  }));
});

describe("حالة القطعة: نفس قاعدة الجرد (amarsoft_row_present)", () => {
  it("رصيدها فوق الصفر = موجودة، حتى لو عندها تاريخ بيع قديم", () => {
    expect(pieceState({ in_stock: true, sold_on: null, grams_in: 10 })).toBe("present");
    expect(pieceState({ in_stock: true, sold_on: "2026-11-02", grams_in: 10 })).toBe("present");
  });
  it("رصيدها صفر وعندها تاريخ بيع = مباعة", () => {
    expect(pieceState({ in_stock: false, sold_on: "2026-12-01", grams_in: 10 })).toBe("sold");
  });
  it("رصيدها صفر وما انباعتش ودخلت بوزن = مش مؤكدة", () => {
    expect(pieceState({ in_stock: false, sold_on: null, grams_in: 10 })).toBe("uncertain");
  });
  it("بلا وزن دخول ما تنحسبش مش مؤكدة", () => {
    expect(pieceState({ in_stock: false, sold_on: null, grams_in: 0 })).toBe("sold");
    expect(pieceState({ in_stock: false, sold_on: null, grams_in: null })).toBe("sold");
  });
});

describe("مجموع القطع المش مؤكدة", () => {
  it("العدد والوزن لكل فرع ولكل مورّد", () => {
    expect(sumUncertain(rows)).toEqual({ pieces: 3, grams: 370.5, entryDeleted: 1 });
    expect(uncertainBy(rows, "branch_code").get("01")).toEqual({ pieces: 2, grams: 350.5, entryDeleted: 1 });
    expect(uncertainBy(rows, "supplier_code").get("S2")?.pieces).toBe(1);
  });

  it("الفرع: يبان بعدده ووزنه وقطعه، ويقول مش محسوبة في المجموع", async () => {
    wrap(<UncertainStock branch="01" />);
    expect(await screen.findByText(/رصيدها صفر وما انباعتش: 2 قطعة · 350\.5/)).toBeInTheDocument();
    expect(screen.getByText("مش محسوبة في مجموع المخزون")).toBeInTheDocument();
    expect(screen.getByText("01000001")).toBeInTheDocument();
    expect(screen.queryByText("05000001")).toBeNull();
    expect(screen.getByText(/منها 1 انمسح مستند إدخالها/)).toBeInTheDocument();
  });

  it("فرع ما فيهش ولا وحدة: ما يطلع شي", async () => {
    const { container } = wrap(<UncertainStock branch="02" />);
    await waitFor(() => expect(rpc).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it("لو الدالة فشلت يقولها، ما يسكتش", async () => {
    rpc.mockImplementation(() => Promise.resolve({ data: null, error: new Error("x") }));
    wrap(<UncertainStock />);
    expect(await screen.findByText(/ما قدرناش نجيبو/)).toBeInTheDocument();
  });
});

describe("صفحة مخزون أمارسوفت", () => {
  it("المجموع المؤكد يقعد زي ما هو، والمش مؤكدة وحدها", async () => {
    wrap(<PosStock />);
    expect(await screen.findByText(/^7 قطعة · 1,000/)).toBeInTheDocument();
    expect(await screen.findByText(/رصيدها صفر وما انباعتش: 3 قطعة/)).toBeInTheDocument();
  });

  it("القطعة المش مؤكدة ما تنكتبش «مباعة»", async () => {
    stock = [row("11111111", { in_stock: true, grams: 10 }), row("22222222", { sold_on: "2026-12-01" }), row("33333333", {})];
    wrap(<PosStock />);
    const card = async (tag: string) => (await screen.findByText(tag)).closest("button")!;
    expect(await card("11111111")).not.toHaveTextContent(/مباعة|رصيدها صفر/);
    expect(await card("22222222")).toHaveTextContent("مباعة 2026-12-01");
    expect(await card("33333333")).toHaveTextContent("رصيدها صفر وما انباعتش");
    expect(await card("33333333")).not.toHaveTextContent("مباعة");
    fireEvent.click(await card("33333333"));
    expect(await screen.findByRole("dialog")).toHaveTextContent("رصيدها صفر وما انباعتش");
  });
});

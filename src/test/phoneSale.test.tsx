import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { issueText, statusView, type PhoneSaleRow } from "@/lib/phoneSale";

const insert = vi.fn();
const upload = vi.fn();
const rpc = vi.fn();
let listRows: Partial<PhoneSaleRow>[] = [];
// الباركود اللي «يتقرا» من كل صورة بالترتيب (null = ما انقراش).
let photoTags: (string | null)[] = [];

const lookups: Record<string, unknown> = {
  "03004403": { found: true, in_stock: true, branch_code: "03", type_name: "خاتم", karat: "18", grams: 3.2 },
  "03001533": { found: true, in_stock: true, branch_code: "03", type_name: "دبلة", karat: "18", grams: 1.1 },
  "01009999": { found: true, in_stock: false, branch_code: "01", type_name: "سلسلة", karat: "21", grams: 5 },
};

vi.mock("@/integrations/supabase/client", () => {
  const query = (data: unknown) => {
    const q: Record<string, unknown> = {};
    for (const m of ["select", "order", "eq"]) q[m] = () => q;
    q.then = (res: (v: unknown) => unknown) => Promise.resolve({ data, error: null }).then(res);
    return q;
  };
  return {
    supabase: {
      from: (table: string) => ({
        ...query(table === "amarsoft_branch_map" ? [{ code: "03", branch_id: "b3", separate: false, branches: { name: "الجرابة" } }] : []),
        insert: (row: unknown) => { insert(table, row); return Promise.resolve({ error: null }); },
      }),
      rpc: (name: string, args: Record<string, string>) => {
        rpc(name, args);
        if (name === "amarsoft_lookup_tag") return Promise.resolve({ data: [lookups[args.p_code] ?? { found: false, in_stock: false }], error: null });
        if (name === "phone_sales_list") return Promise.resolve({ data: listRows, error: null });
        return Promise.resolve({ data: null, error: null });
      },
      storage: {
        from: () => ({
          upload: (path: string) => { upload(path); return Promise.resolve({ error: null }); },
          createSignedUrl: (path: string) => Promise.resolve({ data: { signedUrl: `https://x/${path}` } }),
        }),
      },
    },
  };
});
vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "u1" }, roles: ["employee"], profile: { full_name: "سالم", branch_id: "b3" } }),
  isLead: (roles: string[]) => roles.includes("admin") || roles.includes("supervisor"),
}));
vi.mock("@/lib/image-compress", () => ({ compressImage: (f: File) => Promise.resolve(f) }));
vi.mock("@/lib/tagReader", () => ({
  readTagDeep: () => Promise.resolve(photoTags.shift() ?? null),
  tagKey: (t: string) => { const d = (t ?? "").replace(/\D/g, ""); return d.length >= 6 ? d : null; },
}));
vi.mock("@/components/TagScanDialog", () => ({
  default: ({ onDetect }: { onDetect: (t: string) => void }) => <button onClick={() => onDetect("03001533")}>mock-scan</button>,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import PhoneSale from "@/pages/PhoneSale";
import { toast } from "sonner";

URL.createObjectURL = () => "blob:preview";
URL.revokeObjectURL = () => {};

function page() {
  return render(<QueryClientProvider client={new QueryClient()}><PhoneSale /></QueryClientProvider>);
}
async function takePhoto(container: HTMLElement) {
  const input = container.querySelector('input[type="file"]') as HTMLInputElement;
  fireEvent.change(input, { target: { files: [new File(["x"], "p.jpg", { type: "image/jpeg" })] } });
}
const saveBtn = () => screen.getByRole("button", { name: /سجّل البيعة/ });

describe("PhoneSale", () => {
  beforeEach(() => {
    insert.mockReset(); upload.mockReset(); rpc.mockReset();
    vi.mocked(toast.error).mockReset();
    listRows = []; photoTags = [];
  });

  it("reads the barcode from the photo, looks the piece up and saves the sale with the photo", async () => {
    photoTags = ["03004403"];
    const { container } = page();
    await screen.findByText(/بيعة جديدة — الجرابة/);
    await takePhoto(container);
    expect(await screen.findByText("03004403")).toBeInTheDocument();
    expect(await screen.findByText(/انقرا من الصورة · خاتم · 18 · 3.2 جم/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("رقم الزبون"), { target: { value: "091 234 5678" } });
    fireEvent.click(screen.getByRole("button", { name: "آجل" }));
    fireEvent.change(screen.getByLabelText(/السعر الكامل/), { target: { value: "4,100" } });
    fireEvent.click(saveBtn());
    await waitFor(() => expect(insert).toHaveBeenCalledTimes(1));
    expect(upload).toHaveBeenCalledTimes(1);
    const path = upload.mock.calls[0][0] as string;
    expect(path).toMatch(/^03\/u1\/.+\.jpg$/);
    const [table, row] = insert.mock.calls[0];
    expect(table).toBe("phone_sales");
    expect(row).toMatchObject({
      branch_code: "03", customer_phone: "0912345678", payment: "credit", agreed_dirhams: 4100000,
      items: [{ tag: "03004403", photo: path, read: "photo", type_name: "خاتم", karat: "18", grams: 3.2, in_stock: true, stock_branch: "03" }],
    });
    // شاشة «دخّلها في أمارسوفت» بالباركود كبير.
    expect(await screen.findByText(/تسجّلت البيعة/)).toBeInTheDocument();
    expect(screen.getByText(/ودخّل الفاتورة في أمارسوفت/)).toBeInTheDocument();
    expect(screen.getAllByText("03004403").length).toBeGreaterThan(0);
  });

  it("when the photo can't be read: scan the label, or mark a piece without a barcode", async () => {
    photoTags = [null, null];
    const { container } = page();
    await screen.findByText(/بيعة جديدة/);
    await takePhoto(container);
    expect(await screen.findByText("ما قريتش الباركود من الصورة")).toBeInTheDocument();
    expect(saveBtn()).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: /امسح الليبل/ }));
    fireEvent.click(screen.getByRole("button", { name: "mock-scan" }));
    expect(await screen.findByText("03001533")).toBeInTheDocument();
    await takePhoto(container);
    await screen.findByText("ما قريتش الباركود من الصورة");
    fireEvent.click(screen.getByRole("button", { name: "بلا باركود" }));
    expect(screen.getByText("قطعة بلا باركود")).toBeInTheDocument();
    await waitFor(() => expect(saveBtn()).toBeEnabled());
    fireEvent.click(saveBtn());
    await waitFor(() => expect(insert).toHaveBeenCalledTimes(1));
    expect(upload).toHaveBeenCalledTimes(2);
    expect((insert.mock.calls[0][1] as { items: unknown[] }).items).toMatchObject([
      { tag: "03001533", read: "scan" }, { tag: null, read: "none" },
    ]);
  });

  it("refuses the same barcode twice, warns about a piece that isn't in this branch's stock, and needs a phone for credit", async () => {
    photoTags = ["03004403", "03004403", "01009999"];
    const { container } = page();
    await screen.findByText(/بيعة جديدة/);
    await takePhoto(container);
    await screen.findByText("03004403");
    await takePhoto(container);
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("الباركود 03004403 مصوّر قبل في نفس البيعة"));
    // القطعة الثانية تقعد بلا باركود لين يصلّحها.
    expect(screen.getByText("ما قريتش الباركود من الصورة")).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: /شيل القطعة/ })[1]);
    await takePhoto(container);
    expect(await screen.findByText(/مش في المخزون \(مبيوعة؟\)/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "آجل" }));
    expect(screen.getByText("البيع بالآجل لازم رقم الزبون")).toBeInTheDocument();
    expect(saveBtn()).toBeDisabled();
  });

  it("lists today's sales with their Amarsoft invoice, the differences, and what is still missing", async () => {
    const now = Date.now();
    listRows = [
      { id: "a", branch_code: "03", created_at: new Date(now - 5 * 60_000).toISOString(), created_by: "u1", seller: "سالم", payment: "cash",
        items: [{ tag: "03004403", photo: "03/u1/a.jpg", read: "photo" }], status: "matched", issues: [],
        invoice_id: 1, invoice_no: "1289", invoice_net: 41000000, invoice_sman: "مهيمن", agreed_dirhams: null, customer_name: null, customer_phone: null },
      { id: "b", branch_code: "03", created_at: new Date(now - 10 * 60_000).toISOString(), created_by: "u1", seller: "سالم", payment: "credit",
        items: [{ tag: "03001533", photo: "03/u1/b.jpg", read: "scan" }], status: "mismatch",
        issues: [{ kind: "credit", app: true, invoice: false }, { kind: "undocumented", tags: ["03007777"] }],
        invoice_id: 2, invoice_no: "1290", invoice_net: 2000000, agreed_dirhams: null, customer_name: "علي", customer_phone: "0912345678" },
      { id: "c", branch_code: "03", created_at: new Date(now - 2 * 3600_000).toISOString(), created_by: "u1", seller: "سالم", payment: "cash",
        items: [{ tag: null, photo: "03/u1/c.jpg", read: "none" }], status: "waiting", issues: [], invoice_no: null, agreed_dirhams: 900000 },
      { id: "d", branch_code: "03", created_at: new Date(now - 60_000).toISOString(), created_by: "someone-else", seller: "خالد", payment: "cash",
        items: [{ tag: "03005555", photo: "03/x/d.jpg", read: "photo" }], status: "waiting", issues: [], invoice_no: null, agreed_dirhams: null },
    ];
    page();
    expect(await screen.findByText("✅ فاتورة 1289")).toBeInTheDocument();
    expect(screen.getByText("4 بيعة · 1 مطابقة · 1 فيها فرق · 2 تستنى أمارسوفت")).toBeInTheDocument();
    expect(screen.getByText(/في أمارسوفت: فاتورة 1289 · 41,000 د.ل · مهيمن/)).toBeInTheDocument();
    expect(screen.getByText("⚠️ فاتورة 1290 — فيها فرق")).toBeInTheDocument();
    expect(screen.getByText("في التلفون آجل، والفاتورة مش آجل")).toBeInTheDocument();
    expect(screen.getByText("قطعة في الفاتورة بلا صورة: 03007777")).toBeInTheDocument();
    expect(screen.getByText("❌ ما دخلتش أمارسوفت")).toBeInTheDocument();
    expect(screen.getByText("⏳ يستنى فاتورة أمارسوفت")).toBeInTheDocument();
    // البياع يلغي تسجيله اللي لين توا ما انربطش بس.
    const cards = screen.getAllByTestId("phone-sale");
    expect(within(cards[0]).queryByRole("button", { name: "إلغاء التسجيل" })).toBeNull();
    expect(within(cards[2]).getByRole("button", { name: "إلغاء التسجيل" })).toBeInTheDocument();
    expect(within(cards[3]).queryByRole("button", { name: "إلغاء التسجيل" })).toBeNull();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    fireEvent.click(within(cards[2]).getByRole("button", { name: "إلغاء التسجيل" }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("phone_sale_cancel", { p_id: "c" }));
  });
});

describe("PhoneSale without barcodes", () => {
  beforeEach(() => { insert.mockReset(); listRows = []; photoTags = [null]; });
  it("asks for the price when no piece has a barcode, since the invoice is found by price and time", async () => {
    const { container } = page();
    await screen.findByText(/بيعة جديدة/);
    await takePhoto(container);
    fireEvent.click(await screen.findByRole("button", { name: "بلا باركود" }));
    expect(screen.getByText(/القطع بلا باركود — اكتب السعر الكامل/)).toBeInTheDocument();
    expect(saveBtn()).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/السعر الكامل/), { target: { value: "900" } });
    expect(saveBtn()).toBeEnabled();
    fireEvent.click(saveBtn());
    await waitFor(() => expect(insert).toHaveBeenCalledTimes(1));
    expect(insert.mock.calls[0][1]).toMatchObject({ agreed_dirhams: 900000, items: [{ tag: null, read: "none" }] });
  });
});

describe("phoneSale texts", () => {
  it("explains each difference in plain words", () => {
    expect(issueText({ kind: "not_in_invoice", tags: ["03004403"] })).toBe("قطعة مصوّرة مش في الفاتورة: 03004403");
    expect(issueText({ kind: "phone", app: "0912345678", invoice: "0921111111" })).toContain("رقم الزبون مختلف");
    expect(issueText({ kind: "phone_missing", app: "0912345678" })).toBe("رقم الزبون (0912345678) ما تكتبش في الفاتورة");
    expect(issueText({ kind: "price", app: 4100000, invoice: 4000000 })).toBe("السعر مختلف: 4,100 د.ل في التلفون، و4,000 د.ل في الفاتورة");
    expect(issueText({ kind: "untagged", app: 0, invoice: 1 })).toBe("قطع بلا باركود: 0 مصوّرة، و1 في الفاتورة");
  });
  it("flags a sale that has waited too long for its Amarsoft invoice", () => {
    const now = Date.parse("2026-12-06T12:00:00Z");
    expect(statusView({ status: "waiting", created_at: "2026-12-06T11:50:00Z", invoice_no: null }, now).label).toContain("يستنى");
    expect(statusView({ status: "waiting", created_at: "2026-12-06T11:00:00Z", invoice_no: null }, now).label).toContain("ما دخلتش");
  });
});

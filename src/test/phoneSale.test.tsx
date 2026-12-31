import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { codeFloorDirhams, codeKarat, invoiceMoney, isBarcode, issueText, itemCode, statusView, suggestTags, type PhoneSaleRow } from "@/lib/phoneSale";

const insert = vi.fn();
const upload = vi.fn();
const rpc = vi.fn();
let listRows: Partial<PhoneSaleRow>[] = [];

// مخزون الجرابة في أمارسوفت (للاقتراحات).
const stock = [
  { tag: "03001533", type_name: "دبلة", karat: "18", grams: 1.1 },
  { tag: "03004403", type_name: "خاتم", karat: "18", grams: 3.2, purity: 0.75, making_sale_rate: 25 },
  { tag: "03004410", type_name: "حلق", karat: "18", grams: 2 },
  { tag: "03004455", type_name: "سلسلة", karat: "21", grams: 7.5 },
];
// بضاعة كثيرة قبل القطعة الجديدة (الفرع عنده حوالي 2000 والسيرفر يرجّع 1000 في المرة).
let extraStock: unknown[] = [];
// بطاقات الولاء برقم الزبون (loyalty_lookup).
const settings = { ld_per_point: 100, silver_points: 700, gold_points: 1000, bronze_discount: 1, silver_discount: 3, gold_discount: 5 };
const people: Record<string, unknown> = {
  "912345678": { name: "علي الزروق", phone9: "912345678", has_card: true, card_level: "ذهبي", card_pct: 5, purchases: 120000, history_ld: 120000, rewards_unused: 0 },
  "925550000": { name: "سعاد", phone9: "925550000", has_card: true, card_level: "فضي", card_pct: 3, purchases: 95000, history_ld: 95000, rewards_unused: 1 },
  "944440000": { name: "خالد", phone9: "944440000", has_card: false, card_level: null, card_pct: null, purchases: null, history_ld: 2000, rewards_unused: null },
};
const lookups: Record<string, unknown> = {
  "03003567": { found: true, in_stock: false, branch_code: "03", branch_name: "03 - الجرابة", type_name: "خاتم", grams: 25.68, sold_on: "2026-12-31" },
  "01009999": { found: true, in_stock: false, branch_code: "01", type_name: "سلسلة", karat: "21", grams: 5 },
};

vi.mock("@/integrations/supabase/client", () => {
  const query = (data: unknown) => {
    const q: Record<string, unknown> = {};
    for (const m of ["select", "order", "eq", "single"]) q[m] = () => q;
    q.then = (res: (v: unknown) => unknown) => Promise.resolve({ data, error: null }).then(res);
    return q;
  };
  // زي السيرفر: صفحة .range() بس، و1000 صف بالكثير.
  const pages = (rows: unknown[]) => { const q = { order: () => q, range: (a: number, b: number) => Promise.resolve({ data: rows.slice(a, Math.min(b + 1, a + 1000)), error: null }) }; return q; };
  return {
    supabase: {
      from: (table: string) => ({
        ...query(table === "amarsoft_branch_map" ? [{ code: "03", branch_id: "b3", separate: false, branches: { name: "الجرابة" } }]
          : table === "loyalty_settings" ? settings : []),
        insert: (row: unknown) => { insert(table, row); return Promise.resolve({ error: null }); },
      }),
      rpc: (name: string, args: Record<string, string>) => {
        rpc(name, args);
        if (name === "phone_sale_stock") return pages(args.p_branch === "03" ? [...stock, ...extraStock] : []);
        if (name === "amarsoft_lookup_tag") return Promise.resolve({ data: [lookups[args.p_code] ?? { found: false, in_stock: false }], error: null });
        if (name === "phone_sales_list") return Promise.resolve({ data: listRows, error: null });
        if (name === "loyalty_lookup") {
          const q = args.p_q;
          const d = q.replace(/\D/g, "").replace(/^0/, "");
          const hits = Object.values(people).filter((p) => {
            const x = p as { name: string; phone9: string };
            return /\d/.test(q) ? x.phone9.includes(d) : x.name.includes(q);
          });
          return Promise.resolve({ data: hits, error: null });
        }
        if (name === "phone_sale_rate") return Promise.resolve({ data: [{ gold_rate: 650 }], error: null });
        if (name === "phone_sale_salesmen") return Promise.resolve({ data: [{ code: "01", name: "علي", shared: false, mine: false }, { code: "02", name: "سالم", shared: false, mine: true }], error: null });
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
const issueCard = vi.fn();
vi.mock("@/lib/loyaltyIssue", () => ({ issueLoyaltyCard: (...a: unknown[]) => issueCard(...a) }));
vi.mock("@/components/TagScanDialog", () => ({
  default: ({ onDetect }: { onDetect: (t: string) => void }) => <button onClick={() => onDetect("03001533")}>mock-scan</button>,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import PhoneSale from "@/pages/PhoneSale";
import { toast } from "sonner";

URL.createObjectURL = () => "blob:preview";
URL.revokeObjectURL = () => {};

function page() {
  return render(<MemoryRouter><QueryClientProvider client={new QueryClient()}><PhoneSale /></QueryClientProvider></MemoryRouter>);
}
const barcode = () => screen.getByLabelText("باركود القطعة");
const type = (v: string) => fireEvent.change(barcode(), { target: { value: v } });
/** يصوّر القطعة n: زر الصورة متاعها يفتح الكاميرا، والصورة توصل للخانة المخفية. */
function photo(container: HTMLElement, n: number) {
  fireEvent.click(screen.getByRole("button", { name: `صوّر القطعة ${n}` }));
  const input = container.querySelector('[data-testid="piece-camera"]') as HTMLInputElement;
  fireEvent.change(input, { target: { files: [new File(["x"], `p${n}.jpg`, { type: "image/jpeg" })] } });
}
const saveBtn = () => screen.getByRole("button", { name: /سجّل البيعة/ });
const price = (n: number, v: string) => fireEvent.change(screen.getByLabelText(`سعر القطعة ${n}`), { target: { value: v } });
async function ready() {
  await screen.findByText(/بيعة جديدة — الجرابة/);
  await waitFor(() => expect(rpc).toHaveBeenCalledWith("phone_sale_stock", { p_branch: "03" }));
}

describe("PhoneSale", () => {
  beforeEach(() => {
    insert.mockReset(); upload.mockReset(); rpc.mockReset();
    vi.mocked(toast.error).mockReset();
    listRows = [];
  });

  it("types the start of the barcode, picks it from the suggestions, photographs the piece separately and saves", async () => {
    const { container } = page();
    await ready();
    type("044");
    // زي أمارسوفت: القطع اللي تبدا بالرقم أولاً، وبعدها اللي فيها الرقم في الوسط.
    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(3));
    type("030044");
    const opts = screen.getAllByRole("option");
    expect(opts.map((o) => o.textContent)).toEqual([
      expect.stringContaining("03004403"), expect.stringContaining("03004410"), expect.stringContaining("03004455"),
    ]);
    expect(opts[0]).toHaveTextContent("خاتم · 18 · 3.2 جم");
    fireEvent.click(opts[0]);
    expect(await screen.findByText("03004403")).toBeInTheDocument();
    expect(screen.getByText(/مكتوب · خاتم · 18 · 3.2 جم/)).toBeInTheDocument();
    expect(barcode()).toHaveValue("");
    // من المخزون: ما يسألش أمارسوفت.
    expect(rpc).not.toHaveBeenCalledWith("amarsoft_lookup_tag", expect.anything());
    // الصورة لازمة، وهي على جنب.
    expect(screen.getByText("صوّر القطعة 1")).toBeInTheDocument();
    expect(saveBtn()).toBeDisabled();
    photo(container, 1);
    expect(await screen.findByAltText("القطعة 1")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("رقم الزبون"), { target: { value: "091 234 5679" } });
    fireEvent.click(screen.getByRole("button", { name: "آجل" }));
    price(1, "4,100");
    // الاسم لازم: الكمبيوتر يفتح بيه حساب الزبون في أمارسوفت.
    expect(await screen.findByText("اكتب اسم الزبون")).toBeInTheDocument();
    expect(saveBtn()).toBeDisabled();
    fireEvent.change(screen.getByLabelText("اسم الزبون"), { target: { value: "علي" } });
    await waitFor(() => expect(saveBtn()).toBeEnabled());
    fireEvent.click(saveBtn());
    await waitFor(() => expect(insert).toHaveBeenCalledTimes(1));
    expect(upload).toHaveBeenCalledTimes(1);
    const path = upload.mock.calls[0][0] as string;
    expect(path).toMatch(/^03\/u1\/.+\.jpg$/);
    const [table, row] = insert.mock.calls[0];
    expect(table).toBe("phone_sales");
    expect(row).toMatchObject({
      branch_code: "03", customer_name: "علي", customer_phone: "0912345679", payment: "credit", agreed_dirhams: 4100000,
      gross_dirhams: 4100000, loyalty_pct: null, paid_dirhams: null, sman: "02", payments: null,
      items: [{ tag: "03004403", photo: path, read: "typed", type_name: "خاتم", karat: "18", grams: 3.2, in_stock: true, stock_branch: "03",
        price_dirhams: 4100000, floor_dirhams: 1640000 }],
    });
    expect(await screen.findByText(/تسجّلت البيعة/)).toBeInTheDocument();
    expect(screen.getByText(/كمبيوتر المحل يكتبها في أمارسوفت ويحفظها ويطبعها وحده/)).toBeInTheDocument();
    expect(screen.getAllByText("03004403").length).toBeGreaterThan(0);
  });

  it("adds a full barcode from the branch stock without Enter; one that isn't in stock is checked in Amarsoft", async () => {
    page();
    await ready();
    type("03004410");
    expect(await screen.findByText("03004410")).toBeInTheDocument();
    expect(barcode()).toHaveValue("");
    // نفس القطعة مرتين ما تنفعش.
    type("03004410");
    expect(screen.getByText("القطعة هذي مزيودة في البيعة")).toBeInTheDocument();
    fireEvent.keyDown(barcode(), { key: "Enter" });
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("الباركود 03004410 مكتوب قبل في نفس البيعة"));
    expect(screen.getAllByTestId("piece")).toHaveLength(1);
    // مش في مخزون الفرع: يستنى Enter، ويسأل أمارسوفت وين هي.
    type("01009999");
    expect(screen.getByText(/مش في مخزون الفرع — اضغط Enter/)).toBeInTheDocument();
    expect(screen.getAllByTestId("piece")).toHaveLength(1);
    fireEvent.keyDown(barcode(), { key: "Enter" });
    expect(await screen.findByText(/مش في المخزون \(مبيوعة؟\)/)).toBeInTheDocument();
    expect(rpc).toHaveBeenCalledWith("amarsoft_lookup_tag", { p_code: "01009999" });
    fireEvent.click(screen.getByRole("button", { name: "آجل" }));
    expect(screen.getByRole("button", { name: /سجّل البيعة/ })).toBeDisabled();
  });

  it("scans with the side reader, or adds a piece without a barcode — each with its own photo", async () => {
    const { container } = page();
    await ready();
    fireEvent.click(screen.getByRole("button", { name: "قارئ الباركود" }));
    fireEvent.click(screen.getByRole("button", { name: "mock-scan" }));
    expect(await screen.findByText("03001533")).toBeInTheDocument();
    expect(screen.getByText(/بالقارئ · دبلة/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "زيد قطعة 18K GEN" }));
    expect(screen.getAllByTestId("piece")).toHaveLength(2);
    fireEvent.change(screen.getByLabelText("وزن القطعة 2 بالجرام"), { target: { value: "2" } });
    photo(container, 1);
    await screen.findByAltText("القطعة 1");
    expect(screen.getByText("صوّر القطعة 2")).toBeInTheDocument();
    photo(container, 2);
    await screen.findByAltText("القطعة 2");
    price(1, "500"); price(2, "1000");
    fireEvent.change(screen.getByLabelText("رقم الزبون"), { target: { value: "0944440000" } });
    await waitFor(() => expect(saveBtn()).toBeEnabled());
    fireEvent.click(saveBtn());
    await waitFor(() => expect(insert).toHaveBeenCalledTimes(1));
    expect(upload).toHaveBeenCalledTimes(2);
    expect((insert.mock.calls[0][1] as { items: unknown[] }).items).toMatchObject([
      { tag: "03001533", read: "scan", type_name: "دبلة", price_dirhams: 500000 },
      // 18K GEN: الكود في tag، عيار 18، والحد الأدنى = 2 جم × 650 × 0.75.
      { tag: "18K GEN", code: "18K GEN", karat: "18", grams: 2, read: "none", price_dirhams: 1000000, floor_dirhams: 975000 },
    ]);
    expect(insert.mock.calls[0][1]).toMatchObject({ customer_name: "خالد", agreed_dirhams: 1500000, gross_dirhams: 1500000 });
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
    expect(screen.getByText("❌ لسه ما دخلتش أمارسوفت")).toBeInTheDocument();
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

  it("finds old sales by barcode in every day and branch, or by month", async () => {
    listRows = [];
    page();
    fireEvent.change(await screen.findByRole("textbox", { name: "دوّر بالباركود" }), { target: { value: "0300 44" } });
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("phone_sales_list", expect.objectContaining({ p_tag: "030044", p_branch: null })));
    expect(await screen.findByText("ما فيش قطعة بالباركود هذا.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /اختار شهر/ }));
    const months = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
    fireEvent.click(screen.getByRole("button", { name: months[new Date().getMonth()] }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("phone_sales_list",
      expect.objectContaining({ p_tag: null, p_from: expect.stringMatching(/-01$/), p_to: expect.any(String) })));
  });
});

describe("PhoneSale — what to type in Amarsoft", () => {
  beforeEach(() => { insert.mockReset(); upload.mockReset(); rpc.mockReset(); listRows = []; });
  async function onePiece(container: HTMLElement) {
    await ready();
    type("03004403");
    await screen.findByText("03004403");
    photo(container, 1);
    await screen.findByAltText("القطعة 1");
  }

  it("makes the loyalty card from the sale page itself and shows its QR for the customer", async () => {
    issueCard.mockResolvedValue({ serial: "A1", existed: false, via_manager: true, url: "https://card.example/x" });
    page();
    await ready();
    fireEvent.change(screen.getByLabelText("رقم الزبون"), { target: { value: "0944440000" } });
    fireEvent.click(await screen.findByRole("button", { name: /اصنعله بطاقة ولاء توا/ }));
    await waitFor(() => expect(issueCard).toHaveBeenCalledWith("03", "خالد", "0944440000"));
    expect(await screen.findByTestId("new-card-qr")).toBeInTheDocument();
  });

  it("suggests existing customers by name or part of the number and fills both on tap", async () => {
    page();
    await ready();
    fireEvent.change(screen.getByLabelText("اسم الزبون"), { target: { value: "سعا" } });
    const box = await screen.findByTestId("customer-suggest");
    fireEvent.click(within(box).getByText("سعاد"));
    expect(screen.getByLabelText("رقم الزبون")).toHaveValue("0925550000");
    expect(screen.getByLabelText("اسم الزبون")).toHaveValue("سعاد");
    expect(screen.queryByTestId("customer-suggest")).toBeNull();
    fireEvent.change(screen.getByLabelText("رقم الزبون"), { target: { value: "09444" } });
    const box2 = await screen.findByTestId("customer-suggest");
    expect(box2).toHaveTextContent("خالد");
    expect(box2).not.toHaveTextContent("سعاد");
  });

  it("takes the loyalty discount from the customer's card and shows the whole Amarsoft invoice after saving", async () => {
    const { container } = page();
    await onePiece(container);
    fireEvent.change(screen.getByLabelText("رقم الزبون"), { target: { value: "0912345678" } });
    const strip = await screen.findByTestId("loyalty");
    await waitFor(() => expect(strip).toHaveTextContent("بطاقة ولاء ذهبي — خصم 5%"));
    // الاسم من السيستم لو ما تكتبش.
    expect(screen.getByLabelText("اسم الزبون")).toHaveAttribute("placeholder", "علي الزروق");
    price(1, "10,000");
    expect(strip).toHaveTextContent("خصم 500 د.ل من 10,000 د.ل → الصافي 9,500 د.ل");
    await waitFor(() => expect(saveBtn()).toBeEnabled());
    fireEvent.click(saveBtn());
    await waitFor(() => expect(insert).toHaveBeenCalledTimes(1));
    expect(insert.mock.calls[0][1]).toMatchObject({
      customer_name: "علي الزروق", customer_phone: "0912345678", payment: "cash",
      agreed_dirhams: 9500000, gross_dirhams: 10000000, loyalty_pct: 5, paid_dirhams: null,
    });
    const sheet = await screen.findByTestId("invoice-sheet");
    expect(sheet).toHaveTextContent("البياع (الناقل)اختار اسمك — سالم");
    expect(insert.mock.calls[0][1]).toMatchObject({ sman: "02" });
    expect(sheet).toHaveTextContent("علي الزروق");
    expect(sheet).toHaveTextContent("0912345678");
    expect(sheet).toHaveTextContent("03004403");
    expect(sheet).toHaveTextContent("خاتم · 18 · 3.2 جم");
    expect(sheet).toHaveTextContent("قيمة الفاتورة (قبل الخصم)10,000 د.ل");
    expect(sheet).toHaveTextContent("خانة الخصم — خصم الولاء 5%500 د.ل");
    expect(sheet).toHaveTextContent("الصافي (اللي يدفعه الزبون)9,500 د.ل");
    expect(sheet).toHaveTextContent("الدفعنقداً");
    expect(within(sheet).queryByText(/طلّعهاله/)).toBeNull();
  });

  it("gives the higher level when this purchase reaches it, like the discount page", async () => {
    const { container } = page();
    await onePiece(container);
    fireEvent.change(screen.getByLabelText("رقم الزبون"), { target: { value: "0925550000" } });
    const strip = await screen.findByTestId("loyalty");
    await waitFor(() => expect(strip).toHaveTextContent("فضي — خصم 3%"));
    expect(strip).toHaveTextContent("هدية بطاقة الأختام");
    price(1, "6000");
    expect(strip).toHaveTextContent("الشرية هذي توصّله ذهبي: الخصم 5% من توا.");
    expect(strip).toHaveTextContent("الصافي 5,700 د.ل");
  });

  it("credit: the down payment and the debt are split the way Amarsoft's payment screen takes them", async () => {
    const { container } = page();
    await onePiece(container);
    fireEvent.change(screen.getByLabelText("رقم الزبون"), { target: { value: "0944440000" } });
    expect(await screen.findByText(/الزبون هذا ما عندهش بطاقة ولاء/)).toBeInTheDocument();
    // يقدر يطلّعهاله من هنا، لكن مش إجباري: الفاتورة تتحفظ بلاها (تحت).
    expect(screen.getByRole("button", { name: /اصنعله بطاقة ولاء توا/ })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "آجل" }));
    price(1, "10000");
    fireEvent.change(screen.getByLabelText(/المقدّم توا/), { target: { value: "12000" } });
    expect(await screen.findByText("المقدّم أكثر من الصافي")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/المقدّم توا/), { target: { value: "3,000" } });
    await waitFor(() => expect(saveBtn()).toBeEnabled());
    fireEvent.click(saveBtn());
    await waitFor(() => expect(insert).toHaveBeenCalledTimes(1));
    expect(insert.mock.calls[0][1]).toMatchObject({
      customer_name: "خالد", payment: "credit", agreed_dirhams: 10000000, gross_dirhams: 10000000, loyalty_pct: null, paid_dirhams: 3000000,
    });
    const sheet = await screen.findByTestId("invoice-sheet");
    expect(sheet).toHaveTextContent("نقداً (ولا حوالة): 3,000 د.ل");
    expect(sheet).toHaveTextContent("بيع بالآجل: 7,000 د.ل");
    expect(within(sheet).queryByText(/خانة الخصم/)).toBeNull();
    // ما عندهش بطاقة: يطلّعهاله من صفحة الولاء.
    expect(within(sheet).getByRole("link", { name: /طلّعهاله/ })).toHaveAttribute("href", "/loyalty?tab=discount&q=0944440000");
  });
});

describe("PhoneSale — the shop PC that types invoices into Amarsoft", () => {
  it("shows a sale the shop PC already typed into Amarsoft, and flags it if it was never saved", () => {
    const now = Date.parse("2026-12-06T12:00:00Z");
    const base = { status: "waiting" as const, created_at: "2026-12-06T11:00:00Z", invoice_no: null };
    expect(statusView({ ...base, typed_at: "2026-12-06T11:55:00Z" }, now).label).toBe("⌨️ انكتبت في أمارسوفت — تستنى الحفظ");
    expect(statusView({ ...base, typed_at: "2026-12-06T11:30:00Z" }, now).label).toBe("⚠️ انكتبت في أمارسوفت ولسه ما انحفظتش");
    expect(statusView({ ...base, typed_at: null }, now).label).toContain("لسه ما دخلتش");
  });
});

describe("PhoneSale — price per piece like Amarsoft", () => {
  beforeEach(() => { insert.mockReset(); rpc.mockReset(); listRows = []; });
  it("shows Amarsoft's minimum price under each piece and blocks a price below it", async () => {
    const { container } = page();
    await ready();
    type("03004403");
    await screen.findByText("03004403");
    photo(container, 1);
    await screen.findByAltText("القطعة 1");
    // 3.2 جم × (650 × 0.75 + 25) = 1,640
    expect(await screen.findByText(/الحد الأدنى: 1,640 د.ل/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("رقم الزبون"), { target: { value: "0944440000" } });
    price(1, "1500");
    expect(await screen.findByText(/السعر تحته، أمارسوفت ما يقبلهوش/)).toBeInTheDocument();
    expect(saveBtn()).toBeDisabled();
    price(1, "1700");
    await waitFor(() => expect(saveBtn()).toBeEnabled());
  });

  it("a piece typed as «18k gen»: no stock lookup, needs its weight and price, and the 18-karat minimum", async () => {
    const { container } = page();
    await ready();
    type("18k  gen");
    fireEvent.keyDown(barcode(), { key: "Enter" });
    expect(await screen.findByText(/قطعة بلا باركود · عيار 18/)).toBeInTheDocument();
    expect(screen.getByLabelText("كود القطعة 1 في أمارسوفت")).toHaveValue("18K GEN");
    expect(rpc).not.toHaveBeenCalledWith("amarsoft_lookup_tag", expect.anything());
    photo(container, 1);
    await screen.findByAltText("القطعة 1");
    fireEvent.change(screen.getByLabelText("رقم الزبون"), { target: { value: "0944440000" } });
    expect(await screen.findByText("اكتب وزن القطعة 1 بالجرام")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("وزن القطعة 1 بالجرام"), { target: { value: "2" } });
    price(1, "900");
    expect(await screen.findByText(/سعر القطعة 1 تحت الحد الأدنى/)).toBeInTheDocument();
    expect(saveBtn()).toBeDisabled();
    price(1, "1000");
    await waitFor(() => expect(saveBtn()).toBeEnabled());
    fireEvent.click(saveBtn());
    await waitFor(() => expect(insert).toHaveBeenCalledTimes(1));
    expect(insert.mock.calls[0][1]).toMatchObject({ agreed_dirhams: 1000000,
      items: [{ tag: "18K GEN", karat: "18", grams: 2, read: "none", price_dirhams: 1000000, floor_dirhams: 975000 }] });
  });

  it("split payment: the rows must add up to the net, and go to Amarsoft as they are", async () => {
    const { container } = page();
    await ready();
    type("03004410");
    await screen.findByText("03004410");
    photo(container, 1);
    await screen.findByAltText("القطعة 1");
    fireEvent.change(screen.getByLabelText("رقم الزبون"), { target: { value: "0944440000" } });
    price(1, "5000");
    fireEvent.click(screen.getByRole("button", { name: "مقسوم" }));
    fireEvent.change(screen.getByLabelText("حساب الدفع 2"), { target: { value: "SELL" } });
    fireEvent.change(screen.getByLabelText("مبلغ الدفع 1"), { target: { value: "2000" } });
    fireEvent.change(screen.getByLabelText("مبلغ الدفع 2"), { target: { value: "2000" } });
    expect(await screen.findByText(/لازم يساوي الصافي/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("مبلغ الدفع 2"), { target: { value: "3000" } });
    await waitFor(() => expect(saveBtn()).toBeEnabled());
    fireEvent.click(saveBtn());
    await waitFor(() => expect(insert).toHaveBeenCalledTimes(1));
    expect(insert.mock.calls[0][1]).toMatchObject({
      payment: "split", agreed_dirhams: 5000000,
      payments: [{ account: "CASH", dirhams: 2000000 }, { account: "SELL", dirhams: 3000000 }],
    });
  });
});
describe("phoneSale texts", () => {
  it("explains each difference in plain words", () => {
    expect(issueText({ kind: "not_in_invoice", tags: ["03004403"] })).toBe("قطعة مصوّرة مش في الفاتورة: 03004403");
    expect(issueText({ kind: "phone", app: "0912345678", invoice: "0921111111" })).toContain("رقم الزبون مختلف");
    expect(issueText({ kind: "phone_missing", app: "0912345678" })).toBe("رقم الزبون (0912345678) ما تكتبش في الفاتورة");
    expect(issueText({ kind: "price", app: 4100000, invoice: 4000000 })).toBe("السعر مختلف: 4,100 د.ل في التلفون، و4,000 د.ل في الفاتورة");
    expect(issueText({ kind: "untagged", app: 0, invoice: 1 })).toBe("قطع بلا باركود: 0 مصوّرة، و1 في الفاتورة");
    expect(issueText({ kind: "discount", pct: 5, app: 500000, invoice: 0 })).toBe("خصم الولاء 5% (500 د.ل) ما تكتبش في الفاتورة");
  });
  it("splits the invoice into value, loyalty discount (whole dinars, like the discount page) and net", () => {
    expect(invoiceMoney(null, 5)).toBeNull();
    expect(invoiceMoney(0, 5)).toBeNull();
    expect(invoiceMoney(10000, 5)).toEqual({ gross: 10000000, discount: 500000, net: 9500000 });
    expect(invoiceMoney(4150, 3)).toEqual({ gross: 4150000, discount: 125000, net: 4025000 });
    expect(invoiceMoney(4100, 0)).toEqual({ gross: 4100000, discount: 0, net: 4100000 });
  });
  it("flags a sale that has waited too long for its Amarsoft invoice", () => {
    const now = Date.parse("2026-12-06T12:00:00Z");
    expect(statusView({ status: "waiting", created_at: "2026-12-06T11:50:00Z", invoice_no: null }, now).label).toContain("يستنى");
    expect(statusView({ status: "waiting", created_at: "2026-12-06T11:00:00Z", invoice_no: null }, now).label).toContain("ما دخلتش");
  });
  it("suggests like Amarsoft: tags starting with the typed digits first, then ones containing them", () => {
    const tags = ["03001533", "03004403", "03004410", "05030044", "03004455"].map((tag) => ({ tag }));
    expect(suggestTags(tags, "").map((t) => t.tag)).toEqual([]);
    expect(suggestTags(tags, "0300440").map((t) => t.tag)).toEqual(["03004403"]);
    expect(suggestTags(tags, "030044").map((t) => t.tag)).toEqual(["03004403", "03004410", "03004455", "05030044"]);
    expect(suggestTags(tags, "30044").map((t) => t.tag)).toEqual(["03004403", "03004410", "05030044", "03004455"]);
    // رقمين بس: البداية بس، بلا وسط الرقم.
    expect(suggestTags(tags, "05").map((t) => t.tag)).toEqual(["05030044"]);
    expect(suggestTags(tags, "0300", ["03004403"], 2).map((t) => t.tag)).toEqual(["03001533", "03004410"]);
  });
});

describe("phoneSale — codes for pieces without a barcode", () => {
  it("normalises the code, reads its karat, and only digits count as a barcode", () => {
    expect(itemCode("  18k   gen ").trim()).toBe("18K GEN");
    expect(itemCode("18k-gen!")).toBe("18KGEN");
    expect(codeKarat("18K GEN")).toBe("18");
    expect(codeKarat("GEN")).toBeNull();
    expect(isBarcode("02000023")).toBe(true);
    expect(isBarcode("18K GEN")).toBe(false);
    expect(codeFloorDirhams("18K GEN", 5, 650)).toBe(2437500);
    expect(codeFloorDirhams("GEN", 5, 650)).toBeNull();
  });

  it("الباركود الجديد يطلع حتى لو الفرع عنده فوق 1000 قطعة", async () => {
    extraStock = [...Array.from({ length: 1500 }, (_, i) => ({ tag: `0301${String(i).padStart(4, "0")}`, type_name: "خاتم", karat: "18", grams: 1 })),
      { tag: "03029991", type_name: "إسوارة جديدة", karat: "18", grams: 9 }];
    page();
    await ready();
    fireEvent.change(screen.getByLabelText("باركود القطعة"), { target: { value: "29991" } });
    expect(await screen.findByText(/إسوارة جديدة/)).toBeInTheDocument();
    extraStock = [];
  });
  it("القطعة المبيوعة: يقول متى انباعت بدل «ما فيش»", async () => {
    page();
    await ready();
    fireEvent.change(screen.getByLabelText("باركود القطعة"), { target: { value: "3567" } });
    expect(await screen.findByText(/03003567.*انباعت يوم 31\/12\/2026/)).toBeInTheDocument();
  });
});

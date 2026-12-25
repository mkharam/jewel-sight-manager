// شاشة «عروض الولاء»: الإدارة بس، القوائم الثلاث، الإضافة والتعديل والإنهاء المبكر، وتنبيه التداخل.
import { readFileSync } from "node:fs";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Call = { op: string; row?: Record<string, unknown>; filters: [string, string, unknown][] };
const db = vi.hoisted(() => ({ roles: ["admin"] as string[], promos: [] as Record<string, unknown>[], calls: [] as Call[], writeRows: [{ id: 1 }] as unknown[] }));

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ roles: db.roles, user: { id: "u" }, profile: { branch_id: "b" } }) }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: () => Promise.resolve({ data: [], error: null }),
    from: (table: string) => {
      const call: Call = { op: "read", filters: [] };
      const q: Record<string, unknown> = {};
      for (const m of ["select", "order", "single", "limit"]) q[m] = () => q;
      for (const m of ["eq", "gt", "lt"]) q[m] = (c: string, v: unknown) => { call.filters.push([m, c, v]); return q; };
      for (const m of ["insert", "update", "delete"]) q[m] = (row: Record<string, unknown>) => { call.op = m; call.row = row; db.calls.push(call); return q; };
      q.then = (res: (v: unknown) => unknown) => Promise.resolve({
        data: call.op !== "read" ? db.writeRows : table === "loyalty_promos" ? db.promos
          : table === "loyalty_settings" ? { bronze_discount: 1, silver_discount: 3, gold_discount: 5 } : [],
        error: null,
      }).then(res);
      return q;
    },
  },
}));

import Loyalty from "@/pages/Loyalty";
import { ConfirmDialogProvider } from "@/components/ConfirmDialogProvider";

const promo = (id: number, label: string, extra_pct: number, starts_at: string, ends_at: string) => ({ id, label, extra_pct, starts_at, ends_at });
const LIVE = promo(1, "بضاعة جديدة", 2, "2026-12-22T22:00:00+00:00", "2026-12-25T22:00:00+00:00");
const NEXT = promo(2, "راس السنة", 3, "2026-12-30T22:00:00+00:00", "2027-01-01T22:00:00+00:00");
const OLD = promo(3, "عرض قديم", 1, "2026-06-01T00:00:00+02:00", "2026-06-03T00:00:00+02:00");

function open() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={["/loyalty?tab=promos"]}><ConfirmDialogProvider><Loyalty /></ConfirmDialogProvider></MemoryRouter>
    </QueryClientProvider>,
  );
}
const section = (name: string) => within(screen.getByRole("region", { name }));
const type = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-23T21:00:00+02:00") });
  Object.assign(db, { roles: ["admin"], promos: [NEXT, LIVE, OLD], calls: [], writeRows: [{ id: 1 }] });
});
afterEach(() => vi.useRealTimers());

describe("عروض الولاء: الصلاحية", () => {
  it.each([["employee"], ["manager"], ["supervisor"]])("%s ما يشوفش الشاشة حتى بالرابط", (role) => {
    db.roles = [role];
    open();
    expect(screen.queryByRole("button", { name: "عروض الولاء" })).toBeNull();
    expect(screen.queryByRole("button", { name: "عرض جديد" })).toBeNull();
  });
  it("القاعدة: الكتابة للإدارة بس (RLS)", () => {
    const sql = readFileSync("supabase/migrations/20261222100000_loyalty_promos.sql", "utf8");
    expect(sql).toMatch(/enable row level security/);
    expect(sql).toMatch(/for all to authenticated\s+using \(public\.has_role\(auth\.uid\(\), 'admin'\)\) with check \(public\.has_role\(auth\.uid\(\), 'admin'\)\)/);
    expect(sql).toMatch(/revoke all on public\.loyalty_promos from anon/);
  });
});

describe("عروض الولاء: الإدارة", () => {
  it("شغال وجاي ووفى، واللي وفى ما يتعدّلش: النتيجة بس", async () => {
    open();
    await screen.findByText("بضاعة جديدة");
    expect(section("شغال توا").getByText("من 23/12/2026 لين 25/12/2026 (3 أيام)")).toBeTruthy();
    expect(section("جاي").getByText("راس السنة")).toBeTruthy();
    expect(section("وفى").getByText("عرض قديم")).toBeTruthy();
    expect(section("وفى").getAllByRole("button").map((b) => b.textContent)).toEqual(["نتيجة العرض: مين جي وشن وصله"]);
  });

  it("عرض جديد: معاينة المستويات والشريط، ويتحفظ بأيام طرابلس", async () => {
    open();
    fireEvent.click(await screen.findByRole("button", { name: "عرض جديد" }));
    type(/اسم العرض/, "الجمعة"); type(/زيادة على خصم/, "٤"); type(/أول يوم/, "2026-12-27"); type(/آخر يوم/, "2026-12-28");
    expect(await screen.findByTestId("level-gold")).toHaveTextContent("9%");
    expect(screen.getByTestId("level-bronze")).toHaveTextContent("5%");
    expect(screen.getByTestId("promo-preview")).toHaveTextContent("عرض «الجمعة»: خصم 4% زيادة");
    expect(screen.getByTestId("promo-preview")).toHaveTextContent("28/12");
    fireEvent.click(screen.getByRole("button", { name: "أضف العرض" }));
    await waitFor(() => expect(db.calls).toHaveLength(1));
    expect(db.calls[0]).toMatchObject({ op: "insert", row: { label: "الجمعة", extra_pct: 4, starts_at: "2026-12-27T00:00:00+02:00", ends_at: "2026-12-29T00:00:00+02:00" } });
  });

  it("فورم غلط: يطلع السبب وما يتحفظش", async () => {
    open();
    fireEvent.click(await screen.findByRole("button", { name: "عرض جديد" }));
    type(/اسم العرض/, "كبير"); type(/زيادة على خصم/, "21");
    fireEvent.click(screen.getByRole("button", { name: "أضف العرض" }));
    expect(screen.getByRole("alert")).toHaveTextContent("20% بالكثير");
    expect(db.calls).toHaveLength(0);
  });

  it("تداخل: تنبيه بالمجموع، وما يتحفظش قبل التأكيد", async () => {
    open();
    fireEvent.click(await screen.findByRole("button", { name: "عرض جديد" }));
    type(/اسم العرض/, "ثاني"); type(/زيادة على خصم/, "3"); type(/آخر يوم/, "2026-12-24");
    expect(screen.getByRole("alert")).toHaveTextContent("يتداخل مع «بضاعة جديدة» 2%: النسب تنجمع وتوصل الزيادة لـ 5%");
    expect(await screen.findByText("مع التداخل: 10%")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "أضف العرض" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(db.calls).toHaveLength(0);
    fireEvent.click(within(dialog).getByRole("button", { name: "احفظ العرض" }));
    await waitFor(() => expect(db.calls[0]?.op).toBe("insert"));
  });

  it("تعديل الشغال: أول يوم مقفول، وتمديده ما يمسّش وقت البداية", async () => {
    open();
    await screen.findByText("بضاعة جديدة");
    fireEvent.click(section("شغال توا").getByRole("button", { name: "عدّل" }));
    expect(screen.getByLabelText(/أول يوم/)).toBeDisabled();
    type(/آخر يوم/, "2026-12-26");
    fireEvent.click(screen.getByRole("button", { name: "احفظ التعديل" }));
    await waitFor(() => expect(db.calls).toHaveLength(1));
    expect(db.calls[0]).toMatchObject({ op: "update", row: { starts_at: LIVE.starts_at, ends_at: "2026-12-27T00:00:00+02:00" } });
    expect(db.calls[0].filters).toContainEqual(["eq", "id", 1]);
  });

  it("تبديل نسبة عرض شغال ينبّه إن فواتيره تتعاود حسبتها", async () => {
    open();
    await screen.findByText("بضاعة جديدة");
    fireEvent.click(section("شغال توا").getByRole("button", { name: "عدّل" }));
    type(/زيادة على خصم/, "4");
    fireEvent.click(screen.getByRole("button", { name: "احفظ التعديل" }));
    expect(await screen.findByRole("alertdialog")).toHaveTextContent("بـ 4% بدل 2%");
    expect(db.calls).toHaveLength(0);
  });

  it("إنهاء مبكر: يبدّل ends_at لتوا بس، بلا حذف", async () => {
    open();
    await screen.findByText("بضاعة جديدة");
    fireEvent.click(section("شغال توا").getByRole("button", { name: /وقّف العرض توا/ }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "وقّف العرض" }));
    await waitFor(() => expect(db.calls).toHaveLength(1));
    expect(db.calls[0].op).toBe("update");
    expect(Object.keys(db.calls[0].row!)).toEqual(["ends_at"]);
    expect(Date.parse(db.calls[0].row!.ends_at as string)).toBe(Date.now());
  });

  it("إلغاء عرض جاي: الحذف مشروط إنه ما بداش", async () => {
    open();
    await screen.findByText("راس السنة");
    fireEvent.click(section("جاي").getByRole("button", { name: /الغي العرض/ }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "الغي العرض" }));
    await waitFor(() => expect(db.calls[0]?.op).toBe("delete"));
    expect(db.calls[0].filters.map(([m, c]) => `${m} ${c}`)).toEqual(["eq id", "gt starts_at"]);
  });

  it("صفر سطور من القاعدة = ما تمّتش، والفورم يقعد مفتوح", async () => {
    db.writeRows = [];
    open();
    fireEvent.click(await screen.findByRole("button", { name: "عرض جديد" }));
    type(/اسم العرض/, "س"); type(/زيادة على خصم/, "2"); type(/أول يوم/, "2026-12-27");
    fireEvent.click(screen.getByRole("button", { name: "أضف العرض" }));
    await waitFor(() => expect(db.calls).toHaveLength(1));
    await waitFor(() => expect(screen.getByRole("button", { name: "أضف العرض" })).toBeEnabled());
  });
});

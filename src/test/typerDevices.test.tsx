import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import TyperDevices from "@/components/TyperDevices";

const rows = [
  { id: "p1", branch_code: "02", pc_name: "SHOP-PC", code: "4821", status: "pending", created_at: "2026-12-13T18:00:00Z", decided_at: null, last_seen_at: null },
  { id: "a1", branch_code: "01", pc_name: "LAPTOP", code: "1111", status: "approved", created_at: "2026-12-13T10:00:00Z", decided_at: "2026-12-13T10:01:00Z", last_seen_at: "2026-12-13T18:05:00Z" },
];

function show() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><TyperDevices /></QueryClientProvider>);
}

describe("كاتب الفواتير: الموافقة على كمبيوتر جديد", () => {
  beforeEach(() => {
    rpc.mockReset();
    rpc.mockImplementation((name: string) => Promise.resolve(name === "typer_devices_list" ? { data: rows, error: null } : { data: null, error: null }));
  });

  it("يطلّع الكمبيوتر اللي يستنى بكوده، و«وافق» يبعت الموافقة", async () => {
    show();
    expect(await screen.findByText("4821")).toBeInTheDocument();
    expect(screen.getByText(/SHOP-PC/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /وافق/ }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("typer_device_decide", { p_id: "p1", p_action: "approve" }));
  });

  it("الكمبيوترات الموافق عليها في تفاصيل مقفولة مع عددهم", async () => {
    show();
    expect(await screen.findByText("كمبيوترات كاتب الفواتير (1)")).toBeInTheDocument();
    expect(screen.getAllByTestId("typer-pending")).toHaveLength(1);
  });

  it("ما يطلّع شي لو مش مدير عام (القاعدة ترفض)", async () => {
    rpc.mockImplementation(() => Promise.resolve({ data: null, error: { message: "للمدير العام بس" } }));
    const { container } = show();
    await waitFor(() => expect(rpc).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });
});

import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mstrmndHealth, outageKind } from "@/lib/mstrmndHealth";

const rpc = vi.fn();
let row: Record<string, unknown> | null = null;
let roles: string[] = ["admin"];
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: (name: string) => { rpc(name); return Promise.resolve({ data: row ? [row] : [], error: null }); } },
}));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ roles }) }));

import MstrmndDownBanner from "@/components/MstrmndDownBanner";

const NOW = Date.parse("2026-12-23T08:00:00Z");
const ago = (min: number, from = NOW) => new Date(from - min * 60_000).toISOString();
const sync = (min: number | null, auth_error: string | null = null, mode = "live") =>
  ({ mode, last_run_at: min == null ? null : ago(min), auth_error });
const BLOCKED = "template 403: Service is blocked. Please contact support";

describe("mstrmndHealth", () => {
  it("healthy: last cycle succeeded on schedule", () => {
    expect(mstrmndHealth(sync(9), NOW)).toEqual({ state: "ok" });
  });
  it("one brief failure doesn't alarm, whatever the error", () => {
    expect(mstrmndHealth(sync(19, "/customers 502"), NOW).state).toBe("brief");
    expect(mstrmndHealth(sync(19, BLOCKED), NOW).state).toBe("brief");
  });
  it("blocked: names the account and counts from the last success", () => {
    expect(mstrmndHealth(sync(600, BLOCKED), NOW)).toEqual({ state: "down", kind: "blocked", since: ago(600), error: BLOCKED });
  });
  it("stale: no error, but no success either", () => {
    expect(mstrmndHealth(sync(26), NOW)).toMatchObject({ state: "down", kind: "silent" });
    expect(mstrmndHealth(sync(null), NOW)).toMatchObject({ state: "down", since: null });
  });
  it("recovered: the next success clears it", () => {
    expect(mstrmndHealth(sync(600, BLOCKED), NOW).state).toBe("down");
    expect(mstrmndHealth(sync(0), NOW)).toEqual({ state: "ok" });
  });
  it("is quiet when the link is switched off on purpose or not loaded", () => {
    expect(mstrmndHealth(sync(600, null, "off"), NOW)).toEqual({ state: "ok" });
    expect(mstrmndHealth(null, NOW)).toEqual({ state: "ok" });
  });
  it("tells a blocked account from a bad key and a bare 403", () => {
    expect(outageKind("/customers 402")).toBe("blocked");
    expect(outageKind("template 401: Invalid credentials")).toBe("key");
    expect(outageKind("no api key: set MSTRMND_API_KEY")).toBe("key");
    expect(outageKind("template 403")).toBe("denied");
    expect(outageKind("/cards 503")).toBe("error");
  });
});

describe("MstrmndDownBanner", () => {
  const show = () => {
    const qc = new QueryClient();
    render(<QueryClientProvider client={qc}><MstrmndDownBanner /></QueryClientProvider>);
    return qc;
  };
  const live = (min: number, auth_error: string | null = null) => ({ mode: "live", last_run_at: ago(min, Date.now()), auth_error, mirror_at: null });
  beforeEach(() => { rpc.mockClear(); roles = ["admin"]; });

  it("shows since when, what is affected and what to do, then clears after a success", async () => {
    row = live(600, BLOCKED);
    const qc = show();
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("حساب MSTRMND موقوف — آخر مرة خدم:");
    expect(alert).toHaveTextContent("المتأثر:");
    expect(alert).toHaveTextContent("الاشتراك مدفوع");
    row = live(0);
    await qc.refetchQueries({ queryKey: ["mstrmnd-status"] });
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });
  it("stays hidden for a brief failure", async () => {
    row = live(12, "/customers 502");
    const qc = show();
    await waitFor(() => expect(qc.getQueryData(["mstrmnd-status"])).toBeTruthy());
    expect(screen.queryByRole("alert")).toBeNull();
  });
  it("doesn't ask or show anything for non-admins", () => {
    roles = ["employee"];
    row = live(600, BLOCKED);
    show();
    expect(rpc).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";

const h = vi.hoisted(() => ({ allowed: true, ready: true, mfa: "ok", blocked: false }));
vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => { throw new Error("REDIRECT " + to); },
  notFound: () => { throw new Error("NOT_FOUND"); },
  useRouter: () => ({ refresh() {} }),
}));
vi.mock("@livingbudget/core", () => ({
  bankMfaState: async () => h.mfa,
  bankLinks: async () => [{
    id: "connection-1", institution: "First Test Bank", status: "active", lastSyncAt: null,
    accounts: [{ id: "account-1", name: "Everyday Checking", mask: "1111", type: "checking", syncOn: true }],
  }],
}));
vi.mock("@/lib/server", () => ({
  requireUser: async () => ({ userId: "user-1", token: "session" }),
  sql: () => ({}),
  inTenant: async (_t: string, work: (tx: unknown, c: unknown) => unknown) => {
    if (h.blocked) throw new Error("REDIRECT /bank-two-step?tenant=tenant-1");
    return work({}, { role: "owner", features: new Set(h.allowed ? ["bank_link"] : []) });
  },
}));
vi.mock("@/lib/services", () => ({ bankDeps: () => (h.ready ? {} : null) }));
vi.mock("../app/app/[tenant]/money-actions", () => {
  const action = () => ({ bind: () => undefined });
  return { syncNow: action(), toggleAccountSync: action(), unlink: action() };
});
vi.mock("../app/app/[tenant]/banks/link-button", () => ({
  LinkButton: (props: { label: string }) => props.label,
}));

import BanksPage from "../app/app/[tenant]/banks/page";

function render(node: unknown): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(render).join(" ");
  const el = node as ReactElement<Record<string, unknown>>;
  if (!el.props) return "";
  if (typeof el.type === "function") {
    if (el.type.name === "LinkButton") return String(el.props.label);
    return "";
  }
  const inner = render(el.props.children);
  return el.type === "button" ? "[" + inner.trim() + "]" : inner;
}
const page = async () => render(await BanksPage({ params: Promise.resolve({ tenant: "tenant-1" }), searchParams: Promise.resolve({}) }));

beforeEach(() => { h.allowed = true; h.ready = true; h.mfa = "ok"; h.blocked = false; });

describe("Linked banks after a paid plan ends", () => {
  it("keeps Unlink but hides linking and syncing", async () => {
    h.allowed = false;
    const s = await page();
    expect(s).toContain("[Unlink]");
    expect(s).not.toContain("Update now");
    expect(s).not.toContain("Stop syncing");
    expect(s).not.toContain("Link a bank");
  });

  it("shows Unlink once on a paid plan, with linking and syncing", async () => {
    const s = await page();
    expect(s.match(/\[Unlink\]/g)).toHaveLength(1);
    expect(s).toContain("[Update now]");
    expect(s).toContain("Link a bank");
  });

  it("still sends a session without two-step sign in to the screen where banks can be disconnected", async () => {
    h.allowed = false;
    h.mfa = "enroll";
    h.blocked = true;
    await expect(page()).rejects.toThrow("REDIRECT /bank-two-step?tenant=tenant-1");
    h.allowed = true;
    h.blocked = false;
    await expect(page()).rejects.toThrow("REDIRECT /bank-two-step?tenant=tenant-1");
  });
});

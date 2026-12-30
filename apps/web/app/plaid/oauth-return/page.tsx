import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { bankMfaState, canEditBudget, LbError, myTenants } from "@livingbudget/core";
import { inTenant, requireUser, sql } from "@/lib/server";
import { PLAID_RETURN_PATH, plaidReturnPath } from "@/lib/plaid-oauth";
import { pendingPlaidCookie } from "@/lib/plaid-oauth-cookie";
import { BackLinks, type BackTarget } from "./back-link";
import { ResumeLink } from "./resume";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Finish linking your bank | Living Budget",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
  alternates: { canonical: null },
};

function Message({ text, targets }: { text: string; targets: BackTarget[] }) {
  return (
    <section style={{ fontFamily: "var(--font-sans), system-ui, sans-serif", fontSize: 16 }}>
      <h1>Finish linking your bank</h1>
      <div className="card" style={{ fontSize: 16 }}>
        <p role="alert" style={{ fontSize: 16 }}>{text}</p>
        <BackLinks targets={targets} />
      </div>
    </section>
  );
}

const banks = (tenant: string) => "/app/" + encodeURIComponent(tenant) + "/banks";

export default async function PlaidReturnPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined) continue;
    for (const v of Array.isArray(value) ? value : [value]) params.append(key, v);
  }
  const current = plaidReturnPath(PLAID_RETURN_PATH + (params.size ? "?" + params.toString() : "")) ?? PLAID_RETURN_PATH;
  const user = await requireUser(current);
  const pending = await pendingPlaidCookie(user.userId);
  const mfa = await bankMfaState(sql(), user.userId, user.token);
  const tenants = pending.status === "missing" || mfa !== "ok" ? await myTenants(sql(), user.userId) : [];

  if (mfa !== "ok") {
    const tenant = pending.status !== "missing"
      ? pending.status === "ok" ? pending.link.tenant : pending.tenant
      : (tenants.find((t) => t.role === "owner" || t.role === "co_owner" || t.role === "editor") ?? tenants[0])?.tenantId;
    if (tenant && tenants.some((t) => t.tenantId === tenant)) {
      redirect("/bank-two-step?" + new URLSearchParams({ tenant, plaidReturn: current }).toString());
    }
    return (
      <section style={{ fontFamily: "var(--font-sans), system-ui, sans-serif", fontSize: 16 }}>
        <h1>Finish linking your bank</h1>
        <div className="card">
          <p role="alert">Linked banks need two-step sign in. Set it up in My account before continuing.</p>
          <BackLinks targets={[{ href: "/account#security", label: "My account" }]} />
        </div>
      </section>
    );
  }

  if (pending.status === "missing") {
    const editable = tenants.filter((t) => t.role === "owner" || t.role === "co_owner" || t.role === "editor");
    const choices = editable.length ? editable : tenants;
    const targets: BackTarget[] = choices.map((t) => ({
      href: banks(t.tenantId),
      label: choices.length === 1 ? "Back to Linked banks" : "Back to Linked banks for " + t.name,
    }));
    if (!targets.length) targets.push({ href: "/app", label: "My budgets" });
    return <Message text="This bank sign in could not be found or has expired. Go back to Linked banks and start again." targets={targets} />;
  }

  const tenant = pending.status === "ok" ? pending.link.tenant : pending.tenant;
  const targets = [{ href: banks(tenant), label: "Back to Linked banks" }];
  let access: "ok" | "denied";
  try {
    access = await inTenant(tenant, async (_tx, c) => {
      if (pending.status === "expired") return "ok";
      const relink = !!pending.link.connectionId;
      if (!canEditBudget(c) || (!relink && !c.features.has("bank_link"))) return "denied";
      return "ok";
    });
  } catch (e) {
    if (e instanceof LbError && e.code === "NOT_FOUND") {
      return <Message text="This budget could not be found. Go back to My budgets to open Linked banks." targets={[{ href: "/app", label: "My budgets" }]} />;
    }
    throw e;
  }

  if (pending.status === "expired") {
    return <Message text="This bank sign in has expired. Go back to Linked banks and start again." targets={targets} />;
  }
  if (access === "denied") {
    return <Message text="You cannot link a bank to this budget now. Go back to Linked banks." targets={targets} />;
  }
  if (typeof query.oauth_state_id !== "string" || !query.oauth_state_id) {
    return <Message text="This bank sign in could not be found. Go back to Linked banks and start again." targets={targets} />;
  }

  return (
    <section style={{ fontFamily: "var(--font-sans), system-ui, sans-serif", fontSize: 16 }}>
      <h1>Finish linking your bank</h1>
      <ResumeLink id={pending.link.id} token={pending.link.token} expiresAt={pending.link.expiresAt} targets={targets} />
    </section>
  );
}

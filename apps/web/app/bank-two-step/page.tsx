import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { bankMfaState, callerIn, LbError, listAssistantConnections, tenantNeedsBankMfa } from "@livingbudget/core";
import { withTenant } from "@livingbudget/db";
import { BankTwoStepGate } from "../app/[tenant]/bank-two-step-gate";
import { requireUser, sql } from "@/lib/server";
import { plaidReturnPath } from "@/lib/plaid-oauth";
import { bankDeps } from "@/lib/services";

export const metadata: Metadata = { title: "Two-step sign in for linked banks | Living Budget", robots: { index: false } };

export default async function BankTwoStepPage({ searchParams }: { searchParams: Promise<{ tenant?: string; plaidReturn?: string; error?: string; note?: string }> }) {
  const { tenant, plaidReturn, error, note } = await searchParams;
  const resume = plaidReturnPath(plaidReturn);
  if (!tenant || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(tenant)) notFound();
  const self = "/bank-two-step?tenant=" + tenant + (resume ? "&plaidReturn=" + encodeURIComponent(resume) : "");
  const { userId, token } = await requireUser(self);
  let links: number;
  let holdsBankData = true;
  let assistants: { id: string; clientName: string; mine: boolean }[] = [];
  try {
    links = await withTenant(sql(), { tenantId: tenant, userId }, async (tx) => {
      const c = await callerIn(tx, userId, tenant);
      holdsBankData = await tenantNeedsBankMfa(tx);
      assistants = (await listAssistantConnections(tx, c)).map((a) => ({ id: a.id, clientName: a.clientName, mine: a.mine }));
      const canEdit = c.role === "owner" || c.role === "co_owner" || c.role === "editor";
      if (!canEdit) return 0;
      const [n] = await tx`SELECT count(*)::int AS n FROM connections WHERE provider = 'plaid' AND status <> 'removed'`;
      return Number(n?.n ?? 0);
    });
  } catch (e) {
    if (e instanceof LbError && e.code === "NOT_FOUND") notFound();
    throw e;
  }
  const state = await bankMfaState(sql(), userId, token);
  if (state === "ok") redirect(resume ?? "/app/" + tenant + "/banks");
  return (
    <BankTwoStepGate
      tenant={tenant}
      state={state}
      links={bankDeps() ? links : 0}
      backToBudget={!holdsBankData}
      resume={resume ?? undefined}
      assistants={assistants}
      error={typeof error === "string" ? error.slice(0, 300) : undefined}
      note={typeof note === "string" ? note.slice(0, 300) : undefined}
    />
  );
}

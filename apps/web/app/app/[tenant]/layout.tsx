import { bankMfaState, callerIn, tenantNeedsBankMfa } from "@livingbudget/core";
import { withTenant } from "@livingbudget/db";
import { BankTwoStepGate } from "./bank-two-step-gate";
import { requireUser, sql } from "@/lib/server";
import { bankDeps } from "@/lib/services";

// Linked banks need two-step sign in (Plaid security attestation, December 2026). When this
// budget can link a bank, or holds linked bank data, every page of the budget waits until the
// login has two-step sign in on and this session passed it.
export default async function TenantLayout({ children, params }: { children: React.ReactNode; params: Promise<{ tenant: string }> }) {
  const { tenant } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(tenant)) return children;
  const { userId, token } = await requireUser();
  const state = await bankMfaState(sql(), userId, token);
  if (state === "ok") return children;
  let gate: { needs: boolean; canEdit: boolean; links: number } | null = null;
  try {
    gate = await withTenant(sql(), { tenantId: tenant, userId }, async (tx) => {
      const c = await callerIn(tx, userId, tenant);
      const needs = await tenantNeedsBankMfa(tx, c);
      const [n] = await tx`SELECT count(*)::int AS n FROM connections WHERE provider = 'plaid' AND status <> 'removed'`;
      const canEdit = c.role === "owner" || c.role === "co_owner" || c.role === "editor";
      return { needs, canEdit, links: Number(n?.n ?? 0) };
    });
  } catch {
    // Not a member, or no such budget: the page itself answers.
    return children;
  }
  if (!gate.needs) return children;
  return <BankTwoStepGate tenant={tenant} state={state} links={gate.canEdit && bankDeps() ? gate.links : 0} />;
}

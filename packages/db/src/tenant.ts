import type { Sql, TransactionSql } from "postgres";

// Connections are opened with the bigint type, so bigint parameters and results are allowed.
export type Tx = TransactionSql<{ bigint: bigint }>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Run work in one transaction bound to a tenant (and optionally a login). Row level security
 * keys on these settings, so every read and write inside stays in the tenant. The app's
 * connection is the lb_app role, which RLS always applies to.
 */
export async function withTenant<T>(sql: Sql, ctx: { tenantId: string; userId?: string | null }, work: (tx: Tx) => Promise<T>): Promise<T> {
  if (!UUID.test(ctx.tenantId)) throw new Error("withTenant needs a tenant id");
  if (ctx.userId && !UUID.test(ctx.userId)) throw new Error("bad user id");
  return (await sql.begin(async (tx) => {
    await tx`SELECT set_config('app.tenant_id', ${ctx.tenantId}, true), set_config('app.user_id', ${ctx.userId ?? ""}, true)`;
    return work(tx as unknown as Tx);
  })) as T;
}

/** Work as a login with no tenant chosen yet (listing memberships, creating a tenant). */
export async function asUser<T>(sql: Sql, userId: string, work: (tx: Tx) => Promise<T>): Promise<T> {
  if (!UUID.test(userId)) throw new Error("asUser needs a user id");
  return (await sql.begin(async (tx) => {
    await tx`SELECT set_config('app.user_id', ${userId}, true), set_config('app.tenant_id', '', true)`;
    return work(tx as unknown as Tx);
  })) as T;
}

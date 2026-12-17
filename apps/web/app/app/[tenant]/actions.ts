"use server";

import { redirect } from "next/navigation";
import {
  acceptProposal,
  activateBudget,
  badInput,
  categorizeTransaction,
  confirmImport,
  createAccount,
  createCategory,
  createPersonalBudget,
  declineProposal,
  previewFile,
  runPersonalCheckup,
  setOneTime,
  setPlan,
} from "@livingbudget/core";
import type { CategoryKind } from "@livingbudget/engine";
import { dollarsToCents } from "@/lib/money";
import { inTenant, messageOf, todayIn } from "@/lib/server";

const text = (f: FormData, k: string) => String(f.get(k) ?? "");
const go = (path: string, q: Record<string, string> = {}) => {
  const s = new URLSearchParams(q).toString();
  redirect(s ? `${path}?${s}` : path);
};

/** Run work; on a refusal, come back to the page with its plain message. */
async function attempt(path: string, work: () => Promise<unknown>) {
  try {
    await work();
  } catch (e) {
    go(path, { error: messageOf(e) });
  }
}

const KINDS: CategoryKind[] = ["income", "fixed_bill", "variable", "savings", "debt_payment", "goal"];

export async function addAccount(tenant: string, f: FormData) {
  await attempt(`/app/${tenant}`, () => inTenant(tenant, (tx, c) => createAccount(tx, c, { name: text(f, "name"), type: text(f, "type") || "checking" })));
  go(`/app/${tenant}`);
}

export async function addCategory(tenant: string, f: FormData) {
  const kind = text(f, "kind") as CategoryKind;
  await attempt(`/app/${tenant}`, () =>
    inTenant(tenant, (tx, c) => createCategory(tx, c, { name: text(f, "name"), kind: KINDS.includes(kind) ? kind : "variable", flexible: f.get("flexible") === "on" })),
  );
  go(`/app/${tenant}`);
}

export async function addBudget(tenant: string, f: FormData) {
  let id = "";
  await attempt(`/app/${tenant}`, async () => {
    const plans: Record<string, bigint> = {};
    for (const [k, v] of f.entries()) {
      if (!k.startsWith("plan:")) continue;
      const cents = dollarsToCents(v);
      if (cents === null) continue;
      if (cents < 0n) throw badInput("Plans are positive amounts.");
      plans[k.slice(5)] = cents;
    }
    id = await inTenant(tenant, async (tx, c) => {
      const b = await createPersonalBudget(tx, c, { year: Number(text(f, "year")), name: text(f, "name") || `Budget ${text(f, "year")}`, plans });
      await activateBudget(tx, c, b);
      return b;
    });
  });
  go(`/app/${tenant}/budget/${id}`);
}

export async function changePlan(tenant: string, budget: string, f: FormData) {
  const path = `/app/${tenant}/budget/${budget}`;
  const cents = dollarsToCents(f.get("amount"));
  if (cents === null) go(path, { error: "Enter an amount like 1,234.56." });
  await attempt(path, () => inTenant(tenant, (tx, c) => setPlan(tx, c, budget, text(f, "category"), text(f, "month"), cents!)));
  go(path, { month: text(f, "month") });
}

export async function checkup(tenant: string, budget: string) {
  const path = `/app/${tenant}/budget/${budget}`;
  await attempt(path, () =>
    inTenant(tenant, async (tx, c) => {
      const [t] = await tx`SELECT timezone FROM tenants WHERE id = ${tenant}`;
      return runPersonalCheckup(tx, c, budget, todayIn(t!.timezone as string).slice(0, 7));
    }),
  );
  go(path, { note: "Checkup done." });
}

export async function decide(tenant: string, budget: string, f: FormData) {
  const path = `/app/${tenant}/budget/${budget}`;
  const id = text(f, "proposal");
  const how = text(f, "how");
  await attempt(path, () =>
    inTenant(tenant, async (tx, c) => {
      if (how === "decline") return declineProposal(tx, c, id);
      if (how === "edit") {
        const cents = dollarsToCents(f.get("amount"));
        if (cents === null) throw badInput("Enter your amount like 1,234.56.");
        return acceptProposal(tx, c, id, { editedToCents: cents });
      }
      return acceptProposal(tx, c, id);
    }),
  );
  go(path, { note: how === "decline" ? "Declined." : "Accepted. The budget was updated as a new version." });
}

export async function importFile(tenant: string, f: FormData) {
  const path = `/app/${tenant}/import`;
  const file = f.get("file");
  if (!(file instanceof File) || file.size === 0) go(path, { error: "Choose a file to import." });
  let note = "";
  await attempt(path, async () => {
    const upload = file as File;
    const preview = await previewFile(upload.name, new Uint8Array(await upload.arrayBuffer()));
    const r = await inTenant(tenant, async (tx, c) => {
      let map = preview.kind === "table" ? preview.proposedMap : undefined;
      if (preview.kind === "table") {
        const [saved] = await tx`SELECT mapping FROM column_maps WHERE layout_signature = ${preview.signature}`;
        if (saved) map = saved.mapping as typeof map;
        if (!map) throw badInput("The columns of this file could not be read. It needs a date, an amount (or debit and credit) and a description column.");
      }
      return confirmImport(tx, c, { accountId: text(f, "account"), fileName: upload.name, preview, map: map ?? undefined });
    });
    note = `Added ${r.added}, already there ${r.skipped}, could not read ${r.rejected.length}, transfers found ${r.transfers}.`;
  });
  go(path, { note });
}

export async function categorize(tenant: string, month: string, f: FormData) {
  const path = `/app/${tenant}/transactions`;
  let note = "";
  await attempt(path, async () => {
    const r = await inTenant(tenant, (tx, c) =>
      categorizeTransaction(tx, c, { transactionId: text(f, "transaction"), categoryId: text(f, "category") || null, always: f.get("always") === "on" }),
    );
    note = r.moved ? `Saved. ${r.moved} more from this payee moved too, and future ones will follow.` : "Saved.";
  });
  go(path, { month, note });
}

export async function oneTime(tenant: string, month: string, f: FormData) {
  const path = `/app/${tenant}/transactions`;
  await attempt(path, () => inTenant(tenant, (tx, c) => setOneTime(tx, c, text(f, "transaction"), text(f, "value") === "yes")));
  go(path, { month });
}

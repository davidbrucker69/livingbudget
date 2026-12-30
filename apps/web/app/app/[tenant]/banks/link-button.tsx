"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { finishLink, finishRelink, linkToken } from "../money-actions";
import { clearPlaidLink } from "../../../plaid/oauth-return/actions";
import { loadLink } from "@/lib/plaid-link-client";

// Plaid Link, loaded from Plaid's own address only when the person taps the button.

async function clear(id?: string) {
  if (!id) return;
  try {
    await clearPlaidLink(id);
  } catch {
    // The encrypted cookie expires on its own.
  }
}

export function LinkButton({ tenant, connectionId, label }: { tenant: string; connectionId?: string; label: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ error?: string; note?: string }>({});

  async function start() {
    setBusy(true);
    setMsg({});
    const t = await linkToken(tenant, connectionId);
    if (!t.token) {
      setMsg({ error: t.error });
      setBusy(false);
      return;
    }
    try {
      await loadLink();
    } catch {
      await clear(t.pendingId);
      setMsg({ error: "The bank sign in could not load. Check your connection and try again." });
      setBusy(false);
      return;
    }
    const h = window.Plaid!.create({
      token: t.token,
      onSuccess: async (publicToken) => {
        const r = connectionId ? await finishRelink(tenant, connectionId) : await finishLink(tenant, publicToken);
        await clear(t.pendingId);
        setMsg(r);
        setBusy(false);
        h.destroy();
        router.refresh();
      },
      onExit: () => {
        setBusy(false);
        h.destroy();
        void clear(t.pendingId);
      },
    });
    h.open();
  }

  return (
    <span>
      <button type="button" onClick={start} disabled={busy}>
        {busy ? "Working..." : label}
      </button>
      {msg.error ? <span className="bad"> {msg.error}</span> : null}
      {msg.note ? <span className="good"> {msg.note}</span> : null}
    </span>
  );
}

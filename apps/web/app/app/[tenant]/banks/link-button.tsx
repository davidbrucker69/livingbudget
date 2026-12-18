"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { finishLink, finishRelink, linkToken } from "../money-actions";

// Plaid Link, loaded from Plaid's own address only when the person taps the button.

interface PlaidHandler {
  open(): void;
  destroy(): void;
}
declare global {
  interface Window {
    Plaid?: {
      create(o: { token: string; onSuccess(publicToken: string): void; onExit(err: unknown): void }): PlaidHandler;
    };
  }
}

function loadLink(): Promise<void> {
  if (window.Plaid) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://cdn.plaid.com/link/v2/stable/link-initialize.js";
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("load"));
    document.head.appendChild(s);
  });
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
      setMsg({ error: "The bank sign in could not load. Check your connection and try again." });
      setBusy(false);
      return;
    }
    const h = window.Plaid!.create({
      token: t.token,
      onSuccess: async (publicToken) => {
        const r = connectionId ? await finishRelink(tenant, connectionId) : await finishLink(tenant, publicToken);
        setMsg(r);
        setBusy(false);
        h.destroy();
        router.refresh();
      },
      onExit: () => {
        setBusy(false);
        h.destroy();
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

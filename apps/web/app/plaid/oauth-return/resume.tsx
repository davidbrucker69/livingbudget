"use client";

import { useEffect, useState } from "react";
import { loadLink, type PlaidHandler } from "@/lib/plaid-link-client";
import { clearPlaidLink, completePlaidReturn } from "./actions";
import { BackLinks, type BackTarget } from "./back-link";

export const EXPIRED_MESSAGE = "This bank sign in has expired or could not be found. Go back to Linked banks and start again.";

export function ResumeLink({ id, token, expiresAt, targets }: { id: string; token: string; expiresAt: number; targets: BackTarget[] }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let completed = false;
    let handler: PlaidHandler | null = null;
    let cleared = false;

    const clear = async () => {
      if (cleared) return;
      cleared = true;
      try {
        await clearPlaidLink(id);
      } catch {
        // The encrypted cookie expires on its own.
      }
    };
    const destroy = () => {
      const h = handler;
      handler = null;
      try {
        h?.destroy();
      } catch {
        // Link may already have closed.
      }
    };
    const fail = (message: string) => {
      if (!cancelled) {
        setBusy(false);
        setError(message);
      }
    };

    async function start() {
      if (Date.now() >= expiresAt) {
        await clear();
        fail(EXPIRED_MESSAGE);
        return;
      }
      if (!new URL(window.location.href).searchParams.get("oauth_state_id")) {
        fail("This bank sign in could not be found. Go back to Linked banks and start again.");
        return;
      }
      try {
        await loadLink();
        if (cancelled) return;
        if (Date.now() >= expiresAt) {
          await clear();
          fail(EXPIRED_MESSAGE);
          return;
        }
        handler = window.Plaid!.create({
          token,
          receivedRedirectUri: window.location.href,
          onSuccess: async (publicToken) => {
            if (cancelled || completed) return;
            completed = true;
            setBusy(true);
            try {
              const r = await completePlaidReturn(id, publicToken);
              if (r.destination) {
                destroy();
                window.location.replace(r.destination);
                return;
              }
              fail(r.expired ? EXPIRED_MESSAGE : r.error ?? "That bank sign in did not finish. Try again.");
            } catch {
              fail("That bank sign in did not finish. Go back to Linked banks and check your banks before trying again.");
            }
            destroy();
          },
          onExit: async (err) => {
            if (cancelled || completed) return;
            completed = true;
            await clear();
            destroy();
            if (cancelled) return;
            const code = err && typeof err === "object" && "error_code" in err ? (err as { error_code?: unknown }).error_code : null;
            if (code === "INVALID_LINK_TOKEN") {
              fail(EXPIRED_MESSAGE);
              return;
            }
            const path = targets[0]!.href;
            if (err) {
              window.location.replace(path + "?" + new URLSearchParams({ error: "That bank sign in did not finish. Try again." }).toString());
            } else {
              window.location.replace(path);
            }
          },
        });
        handler.open();
      } catch {
        destroy();
        fail("The bank sign in could not load. Check your connection and reload this page, or go back to Linked banks.");
      }
    }

    void start();
    return () => {
      cancelled = true;
      destroy();
    };
  }, [id, token, expiresAt, targets]);

  return (
    <div className="card" style={{ fontSize: 16 }}>
      {error ? (
        <p role="alert" className="bad" style={{ fontSize: 16 }}>
          {error}
        </p>
      ) : (
        <p role="status" style={{ fontSize: 16 }}>
          {busy ? "Linking your bank..." : "Finishing your bank sign in..."}
        </p>
      )}
      {!busy ? <BackLinks targets={targets} /> : null}
    </div>
  );
}

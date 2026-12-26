"use client";

import { useActionState } from "react";
import type { NewSiteState } from "./actions";

export function NewSiteForm({ action, budgets }: { action: (s: NewSiteState, f: FormData) => Promise<NewSiteState>; budgets: { id: string; label: string }[] }) {
  const [state, run, pending] = useActionState(action, {});
  if (state.key) {
    return (
      <div className="card">
        <h3>Site key for {state.name}</h3>
        <p>Copy this key into the plugin's settings in WordPress (Settings, then Living Budget). It is shown only this once.</p>
        <p>
          <code style={{ wordBreak: "break-all" }}>{state.key}</code>
        </p>
        <p className="muted">Lost it? Disconnect the site and make a new key.</p>
        <p>
          <a href="">Done</a>
        </p>
      </div>
    );
  }
  return (
    <form action={run} className="card">
      <h3>Connect a WordPress site</h3>
      {state.error ? <p className="error" role="alert">{state.error}</p> : null}
      <label>
        Site name
        <input name="name" required maxLength={120} placeholder="My store" />
      </label>
      <label>
        Site address
        <input name="url" required type="url" placeholder="https://shop.example.com" />
      </label>
      <label>
        Budget to show
        <select name="budget" defaultValue={budgets[0]?.id ?? ""}>
          <option value="">None yet</option>
          {budgets.map((b) => (
            <option key={b.id} value={b.id}>
              {b.label}
            </option>
          ))}
        </select>
      </label>
      <label className="row">
        <input type="checkbox" name="decide" /> Let this site's admins accept or decline suggestions in WordPress
      </label>
      <button type="submit" disabled={pending}>
        Make a site key
      </button>
    </form>
  );
}

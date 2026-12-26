"use client";

import { useState } from "react";
import type { Trigger } from "@livingbudget/core";
import { saveAutomationAction } from "../actions";

/** What an automation is called, what starts it, and who it is for. */
export function AutomationForm({ id, name, trigger: t0, value, segmentId, triggers, segments, off }: { id: string | null; name: string; trigger: Trigger; value: string; segmentId: string; triggers: Record<Trigger, string>; segments: { id: string; name: string }[]; off?: boolean }) {
  const [trigger, setTrigger] = useState<Trigger>(t0);
  return (
    <form className="stack ce-form" action={saveAutomationAction.bind(null, id)}>
      <fieldset disabled={off} style={{ border: 0, padding: 0, margin: 0, display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 10 }}>
        <label>
          Name
          <input name="name" defaultValue={name} required maxLength={80} />
        </label>
        <label>
          Starts when
          <select name="trigger" value={trigger} onChange={(e) => setTrigger(e.target.value as Trigger)}>
            {Object.entries(triggers).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {trigger === "tag" ? (
          <label>
            Which tag
            <input name="tag" defaultValue={t0 === "tag" ? value : ""} required maxLength={40} />
          </label>
        ) : null}
        {trigger === "quiet" ? (
          <label>
            Days without coming back
            <input name="days" type="number" min={1} max={999} defaultValue={t0 === "quiet" ? value : "30"} required />
          </label>
        ) : null}
        <label>
          Only for
          <select name="segmentId" defaultValue={segmentId}>
            <option value="">Everyone</option>
            {segments.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        {off ? null : <button type="submit">{id ? "Save" : "Add automation"}</button>}
      </fieldset>
    </form>
  );
}

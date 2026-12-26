"use client";

import { useState } from "react";
import type { SegmentField, SegmentRule } from "@livingbudget/core";
import { saveSegmentAction } from "../actions";

const FIELDS: Record<SegmentField, { name: string; is: string; not: string }> = {
  kind: { name: "How we know them", is: "is", not: "is not" },
  plan: { name: "Plan", is: "is", not: "is not" },
  workspace: { name: "Kind of budget", is: "is", not: "is not" },
  interest: { name: "Asked to hear about", is: "is", not: "is not" },
  joined: { name: "Joined", is: "in the last (days)", not: "more than (days) ago" },
  seen: { name: "Last came back", is: "in the last (days)", not: "not in the last (days)" },
  tag: { name: "Tag", is: "is", not: "is not" },
  got: { name: "Got an email", is: "got", not: "did not get" },
  opened: { name: "Opened an email", is: "opened", not: "did not open" },
  clicked: { name: "Clicked in an email", is: "clicked in", not: "did not click in" },
};

type Choices = Record<SegmentField, Record<string, string> | "days" | "tag" | "email">;
const start = (c: Choices, field: SegmentField): string => {
  const x = c[field];
  return x === "days" ? "30" : x === "tag" ? "" : x === "email" ? "any" : Object.keys(x)[0]!;
};

export function SegmentForm({ id, name: n0, match: m0, rules: r0, choices, tags, emails }: { id: string | null; name: string; match: "all" | "any"; rules: SegmentRule[]; choices: Choices; tags: string[]; emails: { key: string; name: string }[] }) {
  const [name, setName] = useState(n0);
  const [match, setMatch] = useState(m0);
  const [rules, setRules] = useState<SegmentRule[]>(r0.length ? r0 : [{ field: "kind", op: "is", value: "account" }]);
  const set = (at: number, r: Partial<SegmentRule>) => setRules((x) => x.map((y, i) => (i === at ? { ...y, ...r } : y)));
  return (
    <form className="card" action={saveSegmentAction.bind(null, id)}>
      <input type="hidden" name="payload" value={JSON.stringify({ name, match, rules })} />
      <label style={{ maxWidth: 420 }}>
        Name
        <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} />
      </label>
      <label style={{ maxWidth: 420, margin: "12px 0" }}>
        People who fit
        <select value={match} onChange={(e) => setMatch(e.target.value as "all" | "any")}>
          <option value="all">all of these rules</option>
          <option value="any">any of these rules</option>
        </select>
      </label>
      {rules.map((r, at) => {
        const c = choices[r.field];
        return (
          <div className="ce-rule" key={at}>
            <label>
              Rule {at + 1}
              <select value={r.field} onChange={(e) => set(at, { field: e.target.value as SegmentField, value: start(choices, e.target.value as SegmentField) })}>
                {(Object.keys(FIELDS) as SegmentField[]).map((k) => (
                  <option key={k} value={k}>
                    {FIELDS[k].name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="ce-sr">How</span>
              <select value={r.op} onChange={(e) => set(at, { op: e.target.value as "is" | "not" })}>
                <option value="is">{FIELDS[r.field].is}</option>
                <option value="not">{FIELDS[r.field].not}</option>
              </select>
            </label>
            <label>
              <span className="ce-sr">{c === "days" ? "Days" : c === "tag" ? "Tag" : "Choice"}</span>
              {c === "days" ? (
                <input type="number" min={1} max={9999} required value={r.value} onChange={(e) => set(at, { value: e.target.value })} />
              ) : c === "tag" ? (
                <input list="ce-tags" required maxLength={40} value={r.value} onChange={(e) => set(at, { value: e.target.value })} />
              ) : (
                <select value={r.value} onChange={(e) => set(at, { value: e.target.value })}>
                  {c === "email" ? <option value="any">any email</option> : null}
                  {(c === "email" ? emails.map((x) => [x.key, x.name] as const) : Object.entries(c)).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              )}
            </label>
            {rules.length > 1 ? (
              <button type="button" className="plain" onClick={() => setRules((x) => x.filter((_, i) => i !== at))} aria-label={`Remove rule ${at + 1}`}>
                Remove
              </button>
            ) : null}
          </div>
        );
      })}
      <datalist id="ce-tags">
        {tags.map((t) => (
          <option key={t} value={t} />
        ))}
      </datalist>
      <div className="ce-actions">
        <button type="submit">Save segment</button>
        {rules.length < 10 ? (
          <button type="button" className="plain" onClick={() => setRules((x) => [...x, { field: "plan", op: "is", value: "free" }])}>
            Add a rule
          </button>
        ) : null}
      </div>
    </form>
  );
}

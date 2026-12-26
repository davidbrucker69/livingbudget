"use client";

import { useEffect, useRef, useState } from "react";
import { DEFAULT_WHY, checkEmail, renderEmail, mergeName, type Block, type EmailWords } from "@livingbudget/core/src/email-blocks.js";
import { autosaveAction, editorAction } from "./actions";

// The email editor: a list of blocks on the left, the real email on the right (made by the
// same function that makes the one people get), saved by itself a moment after typing stops.

const NAMES: Record<Block["t"], string> = { heading: "Heading", text: "Words", list: "List", button: "Button", image: "Picture", divider: "Line" };
// The first text block in the email is the intro; any later text block is a paragraph.
// This is only the name shown in the editor. The saved block type stays "text".
const blockName = (blocks: readonly Block[], at: number): string => {
  const b = blocks[at]!;
  if (b.t !== "text") return NAMES[b.t];
  return blocks.findIndex((x) => x.t === "text") === at ? "Intro" : "Paragraph";
};
const BLANK: Record<Block["t"], Block> = {
  heading: { t: "heading", text: "" },
  text: { t: "text", text: "" },
  list: { t: "list", ordered: false, items: [] },
  button: { t: "button", label: "", url: "/app" },
  image: { t: "image", src: "", alt: "", url: "" },
  divider: { t: "divider" },
};

interface Item {
  id: number;
  b: Block;
}
interface Fields extends Omit<EmailWords, "blocks"> {
  name: string;
  segmentId: string;
  delayDays: string;
}

export interface EditorProps {
  id: string;
  kind: "campaign" | "step" | "template";
  initial: EmailWords & { name: string; segmentId: string | null; delayDays: number | null };
  segments: { id: string; name: string; people: number }[];
  everyone: number;
  /** For a step: "after they open an account" or "after the email before it". */
  delayAfter?: string;
  appUrl: string;
  canSend: boolean;
}

export function Editor({ id, kind, initial, segments, everyone, delayAfter, appUrl, canSend }: EditorProps) {
  const [f, setF] = useState<Fields>({ name: initial.name, subject: initial.subject, subjectB: initial.subjectB, preview: initial.preview, why: initial.why, segmentId: initial.segmentId ?? "", delayDays: String(initial.delayDays ?? 0) });
  const nextId = useRef(initial.blocks.length);
  const [items, setItems] = useState<Item[]>(initial.blocks.map((b, i) => ({ id: i, b })));
  const [removed, setRemoved] = useState<{ item: Item; at: number; name: string } | null>(null);
  const [phone, setPhone] = useState(false);
  const [saved, setSaved] = useState("All changes saved");
  const [origin, setOrigin] = useState(appUrl);
  useEffect(() => setOrigin(window.location.origin), []);

  const words: EmailWords = { ...f, blocks: items.map((i) => i.b) };
  const body = JSON.stringify({ ...words, name: f.name, segmentId: f.segmentId, delayDays: Number(f.delayDays || 0) });
  const last = useRef(body);
  useEffect(() => {
    if (body === last.current) return;
    setSaved("Saving…");
    const t = setTimeout(async () => {
      const r = await autosaveAction(id, JSON.parse(body) as Record<string, unknown>).catch(() => ({ error: "Not saved. Check your connection." }));
      if (!r.error) last.current = body;
      setSaved(r.error ?? "All changes saved");
    }, 1200);
    return () => clearTimeout(t);
  }, [body, id]);

  const set = (k: keyof Fields) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const change = (at: number, b: Block) => setItems((x) => x.map((i, n) => (n === at ? { ...i, b } : i)));
  const move = (at: number, by: number) =>
    setItems((x) => {
      const out = [...x];
      const [i] = out.splice(at, 1);
      out.splice(at + by, 0, i!);
      return out;
    });
  const remove = (at: number) => {
    setRemoved({ item: items[at]!, at, name: blockName(items.map((i) => i.b), at) });
    setItems(items.filter((_, n) => n !== at));
  };

  const html = renderEmail(words, { appUrl: origin, name: "Dana", unsubscribeUrl: "#" }).html;
  const checks = checkEmail(words, appUrl);
  const to = segments.find((s) => s.id === f.segmentId);

  return (
    <form action={editorAction.bind(null, id)}>
      <input type="hidden" name="payload" value={body} />
      <div className="ce-bar">
        {kind === "campaign" ? (
          <button type="submit" name="do" value="review">
            Review and send
          </button>
        ) : null}
        <button type="submit" name="do" value="test" className="plain" disabled={!canSend}>
          Send me a test
        </button>
        <button type="submit" name="do" value="save" className="plain">
          Save
        </button>
        {kind === "template" ? null : (
          <button type="submit" name="do" value="template" className="plain">
            Save as template
          </button>
        )}
        <span className="ce-saved" role="status">
          {saved}
        </span>
      </div>
      <div className="ce-edit">
        <div className="ce-fields">
          <label>
            Name, for your list only
            <input value={f.name} onChange={set("name")} maxLength={120} />
          </label>
          {kind === "campaign" ? (
            <label>
              Send to
              <select value={f.segmentId} onChange={set("segmentId")}>
                <option value="">Everyone ({everyone})</option>
                {segments.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.people})
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {kind === "step" ? (
            <label>
              Days to wait {delayAfter}
              <input type="number" min={0} max={365} value={f.delayDays} onChange={set("delayDays")} />
            </label>
          ) : null}
          <label>
            Subject
            <input value={f.subject} onChange={set("subject")} maxLength={200} />
          </label>
          <label>
            Preview words, shown next to the subject
            <input value={f.preview} onChange={set("preview")} maxLength={250} />
          </label>
          <details open={Boolean(f.subjectB || f.why)}>
            <summary>Try a second subject, or change why they get it</summary>
            <div className="ce-fields" style={{ marginTop: 12 }}>
              <label>
                Second subject. Half the people get each one, and the report shows which was opened more.
                <input value={f.subjectB} onChange={set("subjectB")} maxLength={200} />
              </label>
              <label>
                Why they are getting it, at the bottom of the email
                <input value={f.why} onChange={set("why")} placeholder={DEFAULT_WHY} maxLength={300} />
              </label>
            </div>
          </details>
          {items.map(({ id: key, b }, at) => {
            const name = blockName(items.map((i) => i.b), at);
            return (
            <fieldset className="ce-block" key={key}>
              <div className="ce-block-head">
                <strong>{name}</strong>
                <button type="button" className="plain" onClick={() => move(at, -1)} disabled={at === 0} aria-label={`Move ${name} up`}>
                  ↑
                </button>
                <button type="button" className="plain" onClick={() => move(at, 1)} disabled={at === items.length - 1} aria-label={`Move ${name} down`}>
                  ↓
                </button>
                <button type="button" className="plain" onClick={() => remove(at)} aria-label={`Remove ${name}`}>
                  Remove
                </button>
              </div>
              <BlockFields b={b} name={name} set={(x) => change(at, x)} />
            </fieldset>
            );
          })}
          {removed ? (
            <p className="note admin-note" role="status">
              <span>{removed.name} removed.</span>
              <button
                type="button"
                className="plain"
                onClick={() => {
                  setItems((x) => [...x.slice(0, removed.at), removed.item, ...x.slice(removed.at)]);
                  setRemoved(null);
                }}
              >
                Undo
              </button>
            </p>
          ) : null}
          <div>
            <p style={{ margin: "0 0 8px" }}>Add to the email</p>
            <div className="ce-add">
              {(Object.keys(NAMES) as Block["t"][]).map((t) => (
                <button key={t} type="button" className="plain" onClick={() => setItems((x) => [...x, { id: nextId.current++, b: BLANK[t] }])}>
                  {NAMES[t]}
                </button>
              ))}
            </div>
          </div>
          <p className="muted">
            Type {"{first name}"} to put in their first name, **two stars** for bold, and [words](/app) for a link. The mailing address and unsubscribe link are added to every email.
          </p>
        </div>
        <div className={`ce-preview${phone ? " is-phone" : ""}`}>
          <div className="ce-actions" style={{ marginBottom: 10 }}>
            <button type="button" className={phone ? "plain" : undefined} aria-pressed={!phone} onClick={() => setPhone(false)}>
              Computer
            </button>
            <button type="button" className={phone ? undefined : "plain"} aria-pressed={phone} onClick={() => setPhone(true)}>
              Phone
            </button>
            {kind === "campaign" ? <span className="muted">To {to ? to.name : "Everyone"}</span> : null}
          </div>
          <p className="ce-line">
            <strong>{mergeName(f.subject, "Dana") || "No subject yet"}</strong>
            <span className="muted">{mergeName(f.preview, "Dana")}</span>
          </p>
          <iframe title="The email" sandbox="" srcDoc={`<body style="margin:0;padding:20px">${html}</body>`} />
          {checks.length ? (
            <ul className="ce-checks" style={{ marginTop: 12 }}>
              {checks.map((c) => (
                <li key={c.message} className={c.level === "stop" ? "bad" : "muted"}>
                  {c.message}
                </li>
              ))}
            </ul>
          ) : (
            <p className="good">Ready to send.</p>
          )}
        </div>
      </div>
    </form>
  );
}

function BlockFields({ b, name, set }: { b: Block; name: string; set: (b: Block) => void }) {
  switch (b.t) {
    case "heading":
      return <input aria-label="Heading" value={b.text} onChange={(e) => set({ ...b, text: e.target.value })} maxLength={200} />;
    case "text":
      return <textarea aria-label={name} value={b.text} onChange={(e) => set({ ...b, text: e.target.value })} maxLength={5000} />;
    case "list":
      return <ListFields b={b} set={set} />;
    case "button":
      return (
        <>
          <label>
            Words on the button
            <input value={b.label} onChange={(e) => set({ ...b, label: e.target.value })} maxLength={80} />
          </label>
          <label>
            Where it goes: a page such as /app, or an https address
            <input value={b.url} onChange={(e) => set({ ...b, url: e.target.value })} maxLength={1000} />
          </label>
        </>
      );
    case "image":
      return <ImageFields b={b} set={set} />;
    case "divider":
      return null;
  }
}

function ListFields({ b, set }: { b: Block & { t: "list" }; set: (b: Block) => void }) {
  // The box keeps blank lines while typing; the email leaves them out.
  const [text, setText] = useState(b.items.join("\n"));
  return (
    <>
      <label>
        One item on each line
        <textarea
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            set({ ...b, items: e.target.value.split("\n").map((x) => x.trim()).filter(Boolean) });
          }}
        />
      </label>
      <label className="check">
        <input type="checkbox" checked={b.ordered} onChange={(e) => set({ ...b, ordered: e.target.checked })} />
        Number them
      </label>
    </>
  );
}

function ImageFields({ b, set }: { b: Block & { t: "image" }; set: (b: Block) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // The upload finishes later, so it must use the block as it is then.
  const now = useRef(b);
  now.current = b;
  const upload = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      const form = new FormData();
      form.set("file", file);
      const r = (await (await fetch("/admin/campaigns/images", { method: "POST", body: form })).json()) as { url?: string; error?: string };
      if (r.url) set({ ...now.current, src: r.url });
      else setError(r.error ?? "The picture did not upload.");
    } catch {
      setError("The picture did not upload. Try again.");
    }
    setBusy(false);
  };
  return (
    <>
      <label>
        {busy ? "Uploading…" : b.src ? "Change the picture" : "Pick a PNG, JPG or GIF, up to 2 MB"}
        <input type="file" accept="image/png,image/jpeg,image/gif" disabled={busy} onChange={(e) => void upload(e.target.files?.[0])} />
      </label>
      {error ? <p className="error" role="alert">{error}</p> : null}
      <label>
        What it shows, for people who cannot see it
        <input value={b.alt} onChange={(e) => set({ ...b, alt: e.target.value })} maxLength={200} />
      </label>
      <label>
        Link (optional)
        <input value={b.url} onChange={(e) => set({ ...b, url: e.target.value })} placeholder="/app" maxLength={1000} />
      </label>
    </>
  );
}

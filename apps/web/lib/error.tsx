import { Message } from "./message";

const first = (v?: string | string[]) => (Array.isArray(v) ? v[0] : v);

export function ErrorNote({ error }: { error?: string | string[] }) {
  const e = first(error);
  return e ? <Message kind="error" text={e.slice(0, 300)} stamp={Date.now()} /> : null;
}

/** What an action did, such as "Name saved." Words that are always on the page stay a plain note. */
export function StatusNote({ note }: { note?: string | string[] }) {
  const n = first(note);
  return n ? <Message kind="note" text={n.slice(0, 500)} stamp={Date.now()} /> : null;
}

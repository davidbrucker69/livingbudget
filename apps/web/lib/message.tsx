"use client";

import { useEffect, useRef } from "react";

/**
 * The line that says how something went, after a page comes back from an action. A screen reader
 * only speaks up when something tells it to, so the keyboard moves to the message, which reads it
 * out and starts the next Tab beside it. `stamp` is new on every answer, so the same message twice
 * in a row is read twice.
 */
export function Message({ kind, text, stamp }: { kind: "error" | "note"; text: string; stamp: number }) {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => ref.current?.focus(), [text, stamp]);
  return (
    <p ref={ref} className={kind} role={kind === "error" ? "alert" : "status"} tabIndex={-1}>
      {text}
    </p>
  );
}

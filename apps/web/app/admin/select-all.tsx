"use client";

import { useEffect, useRef, useState } from "react";

const boxes = (el: HTMLElement | null) => [...(el?.closest("form")?.querySelectorAll<HTMLInputElement>('input[type="checkbox"][name="id"]') ?? [])];

/** Select every row on this page, with a live count. */
export function SelectAll() {
  const ref = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState(0);
  const count = () => {
    const all = boxes(ref.current);
    const n = all.filter((b) => b.checked).length;
    setPicked(n);
    if (ref.current) {
      ref.current.checked = n > 0 && n === all.length;
      ref.current.indeterminate = n > 0 && n < all.length;
    }
  };
  useEffect(() => {
    const form = ref.current?.closest("form");
    count();
    form?.addEventListener("change", count);
    return () => form?.removeEventListener("change", count);
  }, []);
  return (
    <label className="admin-check">
      <input
        ref={ref}
        type="checkbox"
        onChange={(e) => {
          for (const b of boxes(e.currentTarget)) b.checked = e.currentTarget.checked;
        }}
      />
      <span aria-live="polite">{picked ? `${picked} selected` : "Select all"}</span>
    </label>
  );
}

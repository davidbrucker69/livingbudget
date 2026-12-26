"use client";

import { useEffect, useState } from "react";

/** A submit button for something that cannot be taken back: the first press asks, the second does it. */
export function ConfirmButton({ label, ask, name, value }: { label: string; ask: string; name: string; value: string }) {
  const [sure, setSure] = useState(false);
  useEffect(() => {
    if (!sure) return;
    const t = setTimeout(() => setSure(false), 6000);
    return () => clearTimeout(t);
  }, [sure]);
  return (
    <button
      type="submit"
      className="danger"
      name={name}
      value={value}
      onClick={(e) => {
        if (sure) return;
        e.preventDefault();
        setSure(true);
      }}
    >
      {sure ? ask : label}
    </button>
  );
}

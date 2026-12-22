"use client";

import { useState } from "react";

export function CopyUrlButton({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);

  async function onCopy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      const input = document.createElement("textarea");
      input.value = url;
      input.setAttribute("readonly", "");
      input.style.position = "absolute";
      input.style.left = "-9999px";
      document.body.appendChild(input);
      input.select();
      document.execCommand("copy");
      document.body.removeChild(input);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  }

  return (
    <button
      type="button"
      onClick={onCopy}
      className="lp-btn-ink is-lg"
      style={{
        minHeight: 48,
        padding: "0 24px",
        fontSize: 16,
        fontWeight: 600,
        backgroundColor: "#0f5132",
        color: "#ffffff",
        border: "none",
        cursor: "pointer",
        whiteSpace: "nowrap",
      }}
      aria-live="polite"
    >
      {copied ? "Copied server URL" : "Copy server URL"}
    </button>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";

const SITE_URL = "https://livingbudget.com";
const COPIED_MS = 2500;

/** Copy text to the clipboard, with a textarea fallback when the Clipboard API is unavailable. */
async function copyText(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to the textarea fallback.
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.top = "0";
    area.style.left = "-9999px";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

function ShareIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false" className="ed-share-icon">
      <circle cx="18" cy="5" r="3" fill="none" stroke="currentColor" strokeWidth="2" />
      <circle cx="6" cy="12" r="3" fill="none" stroke="currentColor" strokeWidth="2" />
      <circle cx="18" cy="19" r="3" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function LinkIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false" className="ed-share-icon">
      <path
        d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false" className="ed-share-icon">
      <path d="m5 12.5 4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export interface VideoShareButtonProps {
  slug: string;
  title: string;
  /** Visible label. Defaults to "Share". */
  label?: string;
  /** "share" tries the device share sheet first; "copy" always copies the link. */
  mode?: "share" | "copy";
  className?: string;
}

/**
 * Share a Living Budget video by its permanent link https://livingbudget.com/watch/<slug>.
 * On devices with a share sheet (phones, Safari, Edge) it opens that sheet.
 * Everywhere else it copies the link and shows "Link copied" for 2.5 seconds.
 */
export function VideoShareButton({ slug, title, label = "Share", mode = "share", className }: VideoShareButtonProps) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const url = SITE_URL + "/watch/" + slug;

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  function flashCopied() {
    setFailed(false);
    setCopied(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), COPIED_MS);
  }

  async function onClick() {
    if (mode === "share" && typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({ title, text: title + " from Living Budget", url });
        return;
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
        // Share sheet unavailable or refused: fall back to copying the link.
      }
    }
    const ok = await copyText(url);
    if (ok) flashCopied();
    else setFailed(true);
  }

  const classes = ["ed-share-btn", copied ? "is-copied" : "", className ?? ""].filter(Boolean).join(" ");

  return (
    <span className="ed-share-wrap">
      <button
        type="button"
        className={classes}
        onClick={onClick}
        data-share-slug={slug}
        data-share-mode={mode}
        aria-label={copied ? "Link copied: " + url : label + ": " + title}
      >
        {copied ? <CheckIcon /> : mode === "copy" ? <LinkIcon /> : <ShareIcon />}
        <span aria-live="polite">{copied ? "Link copied" : label}</span>
      </button>
      {failed ? (
        <span className="ed-share-fallback" role="status">
          Copy this link: {url}
        </span>
      ) : null}
    </span>
  );
}

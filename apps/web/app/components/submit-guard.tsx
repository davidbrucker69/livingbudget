"use client";

import { useEffect } from "react";

/**
 * Double-submit protection for the app's forms. Once a form is on its way, its submit buttons
 * are marked busy (aria-disabled, dimmed, and further clicks and submits ignored) until the
 * server action's request finishes, whether it moved to another page or came back to this one.
 * The buttons are not disabled outright, because a disabled submitter is left out of the form
 * data and some actions read the button's name and value.
 */
export function SubmitGuard() {
  useEffect(() => {
    const BUSY = "data-submitting";
    const releaseAll = () => {
      for (const form of document.querySelectorAll<HTMLFormElement>(`form[${BUSY}]`)) {
        form.removeAttribute(BUSY);
        for (const b of form.querySelectorAll<HTMLElement>("[data-guarded]")) {
          b.removeAttribute("aria-disabled");
          b.removeAttribute("data-guarded");
        }
      }
    };
    const onSubmit = (e: SubmitEvent) => {
      const form = e.target;
      if (!(form instanceof HTMLFormElement)) return;
      if (form.hasAttribute(BUSY)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }
      // Mark busy after this event has been handled, so the first submit goes through in full.
      setTimeout(() => {
        form.setAttribute(BUSY, "");
        for (const b of form.querySelectorAll<HTMLElement>('button:not([type]), button[type="submit"], input[type="submit"]')) {
          b.setAttribute("aria-disabled", "true");
          b.setAttribute("data-guarded", "");
        }
      }, 0);
    };
    const onClick = (e: MouseEvent) => {
      const b = (e.target as Element | null)?.closest?.("[data-guarded]");
      if (b) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    };
    // Server actions are sent with fetch. When that request settles, the form can be used again.
    const nativeFetch = window.fetch;
    const guardedFetch: typeof window.fetch = async (...args) => {
      const init = args[1];
      const method = (init?.method ?? (args[0] instanceof Request ? args[0].method : "GET")).toUpperCase();
      try {
        return await nativeFetch(...args);
      } finally {
        if (method === "POST") setTimeout(releaseAll, 0);
      }
    };
    window.fetch = guardedFetch;
    document.addEventListener("submit", onSubmit, true);
    document.addEventListener("click", onClick, true);
    // Back/forward cache restores the old page; let its forms be sent again.
    window.addEventListener("pageshow", releaseAll);
    return () => {
      if (window.fetch === guardedFetch) window.fetch = nativeFetch;
      document.removeEventListener("submit", onSubmit, true);
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("pageshow", releaseAll);
    };
  }, []);
  return null;
}

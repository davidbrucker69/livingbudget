"use client";

import { useEffect, useState } from "react";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

/** Registers the service worker once the page has loaded (production only). */
export function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    const go = () => void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    if (document.readyState === "complete") go();
    else window.addEventListener("load", go, { once: true });
  }, []);
  return null;
}

/** "Install the app" on phones and computers that offer it, and the steps on an iPhone or iPad. */
export function InstallApp() {
  const [evt, setEvt] = useState<InstallEvent | null>(null);
  const [ios, setIos] = useState(false);
  const [done, setDone] = useState(false);
  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (standalone) {
      setDone(true);
      return;
    }
    setIos(/iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
    const on = (e: Event) => {
      e.preventDefault();
      setEvt(e as InstallEvent);
    };
    const installed = () => setDone(true);
    window.addEventListener("beforeinstallprompt", on);
    window.addEventListener("appinstalled", installed);
    return () => {
      window.removeEventListener("beforeinstallprompt", on);
      window.removeEventListener("appinstalled", installed);
    };
  }, []);
  if (done) return null;
  if (evt) {
    return (
      <p className="install-app">
        <button
          type="button"
          className="plain"
          onClick={async () => {
            await evt.prompt();
            const r = await evt.userChoice;
            if (r.outcome === "accepted") setDone(true);
            setEvt(null);
          }}
        >
          Install the app
        </button>{" "}
        <span className="muted">Open Living Budget from your home screen or dock.</span>
      </p>
    );
  }
  if (ios) {
    return (
      <p className="install-app muted">
        To add Living Budget to your home screen, tap Share, then Add to Home Screen.
      </p>
    );
  }
  return null;
}

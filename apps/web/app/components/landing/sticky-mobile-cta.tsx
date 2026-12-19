"use client";

import { useEffect, useState } from "react";
import { TRIAL_CTA } from "@/lib/offer";

export function StickyMobileCta({ href }: { href: string }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const hero = document.querySelector(".ed-hero");
    if (!hero) return;
    const io = new IntersectionObserver(
      ([entry]) => setVisible(!entry?.isIntersecting),
      { threshold: 0.08 },
    );
    io.observe(hero);
    return () => io.disconnect();
  }, []);

  if (!visible) return null;
  return (
    <div className="ed-sticky-cta" role="region" aria-label="Start a trial">
      <a href={href} className="lp-btn-ink is-full">
        {TRIAL_CTA}
      </a>
    </div>
  );
}

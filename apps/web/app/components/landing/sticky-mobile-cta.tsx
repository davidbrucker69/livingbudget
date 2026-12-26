"use client";

import { useEffect, useState } from "react";

export function StickyMobileCta({ href, label }: { href: string; label: string }) {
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
    <div className="ed-sticky-cta" role="region" aria-label="Get started">
      <a href={href} className="lp-btn-ink is-full">
        {label}
      </a>
    </div>
  );
}

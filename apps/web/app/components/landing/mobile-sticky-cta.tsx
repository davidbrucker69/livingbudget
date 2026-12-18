"use client";

import { useEffect, useState } from "react";

export function MobileStickyCta() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const heroCta = document.querySelector("[data-hero-cta]");
    const pricingCta = document.querySelector("[data-pricing-cta]");
    const finalCta = document.querySelector("[data-final-cta]");
    if (!heroCta) return;

    let heroInView = true;
    let pricingInView = false;
    let finalInView = false;

    const update = () => {
      setVisible(!heroInView && !pricingInView && !finalInView);
    };

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.target === heroCta) heroInView = entry.isIntersecting;
          if (entry.target === pricingCta) pricingInView = entry.isIntersecting;
          if (entry.target === finalCta) finalInView = entry.isIntersecting;
        }
        update();
      },
      { threshold: 0.1 }
    );

    observer.observe(heroCta);
    if (pricingCta) observer.observe(pricingCta);
    if (finalCta) observer.observe(finalCta);

    return () => observer.disconnect();
  }, []);

  if (!visible) return null;

  return (
    <div className="lp-mobile-sticky" role="region" aria-label="Start free">
      <a href="/signup" className="lp-btn-primary is-full">
        Start free
      </a>
    </div>
  );
}

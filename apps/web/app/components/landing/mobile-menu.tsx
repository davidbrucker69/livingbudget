"use client";

import { useRef } from "react";

// Phone-width menu in the landing header (/, /personal, /business). The desktop nav links are
// hidden under 760px, so this lists the same links, including Videos. Picking a link closes it.
const LINKS = [
  { href: "#how-it-works", label: "How it works" },
  { href: "#videos", label: "Videos" },
  { href: "#pricing", label: "Pricing" },
  { href: "#faq", label: "FAQ" },
  { href: "/about", label: "About" },
];

export function MobileMenu() {
  const ref = useRef<HTMLDetailsElement>(null);
  return (
    <details className="lp-menu" ref={ref}>
      <summary className="lp-menu-button">Menu</summary>
      <div className="lp-menu-panel">
        {LINKS.map((link) => (
          <a
            key={link.href}
            href={link.href}
            onClick={() => {
              if (ref.current) ref.current.open = false;
            }}
          >
            {link.label}
          </a>
        ))}
      </div>
    </details>
  );
}

"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import type { Locale } from "@/lib/i18n";
import { localeOfPath } from "@/lib/locale-path";

const SKIP: Record<"en" | Locale, string> = {
  en: "Skip to main content",
  es: "Saltar al contenido principal",
  fr: "Aller au contenu principal",
  de: "Zum Hauptinhalt springen",
  pt: "Ir para o conteúdo principal",
};

/**
 * The page's <html>, in the language the page is written in, with the link that lets keyboard
 * users pass the header. It reads the path here because the root layout is shared by every page
 * and asking for the request there would stop them all being built ahead of time.
 */
export function HtmlShell({ className, children }: { className: string; children: ReactNode }) {
  const lang = localeOfPath(usePathname());
  return (
    <html lang={lang} className={className}>
      <body>
        <a className="skip-link" href="#main">
          {SKIP[lang]}
        </a>
        {children}
      </body>
    </html>
  );
}

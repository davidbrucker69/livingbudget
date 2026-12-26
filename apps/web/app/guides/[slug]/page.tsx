import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { marked } from "marked";
import { GuideGate } from "@/app/guides/guide-gate";
import { LegalShell } from "@/app/components/legal-shell";
import { GUIDES, GUIDES_CHECKED, GUIDES_CHECKED_TEXT, guideBySlug, guideMarkdown, guideUrl } from "@/lib/guides";

export const dynamicParams = false;

export function generateStaticParams() {
  return GUIDES.map((g) => ({ slug: g.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const g = guideBySlug((await params).slug);
  if (!g) return {};
  const url = guideUrl(g.slug);
  return {
    title: `${g.title} | Living Budget`,
    description: g.description,
    alternates: { canonical: url },
    openGraph: { title: g.title, description: g.description, url, siteName: "Living Budget", type: "article" },
  };
}

// On a phone each row becomes its own block, so every cell carries its column's name.
function phoneTables(html: string): string {
  return html.replace(/<table>[\s\S]*?<\/table>/g, (table) => {
    const heads = [...table.matchAll(/<th(?:\s[^>]*)?>([\s\S]*?)<\/th>/g)].map((m) => m[1]!.replace(/<[^>]+>/g, "").replaceAll('"', "&quot;"));
    const rows = table.replace(/<tr>[\s\S]*?<\/tr>/g, (row) => {
      let i = 0;
      return row.replace(/<td/g, () => `<td data-label="${heads[i++] ?? ""}"`);
    });
    return `<div class="guide-table">${rows}</div>`;
  });
}

// The checklists are for reading, not ticking. A disabled box would be read out as a control with no name.
function drawnCheckboxes(html: string): string {
  return html.replace(/<input [^>]*type="checkbox"[^>]*>/g, '<span class="guide-box" aria-hidden="true"></span>');
}

export default async function GuidePage({ params }: { params: Promise<{ slug: string }> }) {
  const g = guideBySlug((await params).slug);
  if (!g) notFound();
  // Our own files, never anything a visitor typed.
  const [, ...rest] = guideMarkdown(g.slug).split("\n");
  const html = drawnCheckboxes(phoneTables(await marked.parse(rest.join("\n"))));
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: g.title,
    description: g.description,
    url: guideUrl(g.slug),
    datePublished: GUIDES_CHECKED,
    dateModified: GUIDES_CHECKED,
    inLanguage: "en-US",
    author: { "@type": "Organization", name: "Living Budget", url: "https://livingbudget.com" },
  };
  return (
    <LegalShell>
      <GuideGate>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
        <p>
          <a href="/guides">All guides</a>
        </p>
        <h1>{g.title}</h1>
        <p className="legal-updated">United States only. Facts last checked {GUIDES_CHECKED_TEXT}.</p>
        <div className="guide-body" dangerouslySetInnerHTML={{ __html: html }} />
      </GuideGate>
    </LegalShell>
  );
}

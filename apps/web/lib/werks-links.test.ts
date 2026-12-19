import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LandingPage } from "../app/components/landing/landing-page";
import AboutPage from "../app/about/page";
import WatchPage from "../app/watch/[slug]/page";
import { ALL_VIDEOS } from "./videos";

const WERKS_HREF = "https://werksforyou.com";

/** Visible body markup only: drop scripts (JSON-LD), styles, and tags. */
function visibleText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, "");
}

function count(text: string, needle: string): number {
  return text.split(needle).length - 1;
}

/** Every anchor that points at werksforyou.com, with its attributes and inner HTML. */
function werksAnchors(html: string): { attrs: string; inner: string }[] {
  const out: { attrs: string; inner: string }[] = [];
  const re = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const attrs = m[1] ?? "";
    if (attrs.includes('href="' + WERKS_HREF + '"')) out.push({ attrs, inner: m[2] ?? "" });
  }
  return out;
}

function expectEveryMentionLinked(html: string, page: string) {
  const mentions = count(visibleText(html), "Werks For You");
  expect(mentions, page + " mentions Werks For You").toBeGreaterThan(0);
  const anchors = werksAnchors(html);
  const linked = anchors.reduce((sum, a) => sum + count(a.inner.replace(/<[^>]+>/g, ""), "Werks For You"), 0);
  expect(linked, page + " linked mentions").toBe(mentions);
  for (const a of anchors) {
    expect(a.attrs, page).toContain('target="_blank"');
    expect(a.attrs, page).toContain('rel="noopener noreferrer"');
  }
  // No nested anchors anywhere on the page.
  for (const a of html.match(/<a\b[^>]*>[\s\S]*?<\/a>/gi) ?? []) {
    expect(count(a, "<a"), page + " nested anchor").toBe(1);
  }
  expect(visibleText(html)).not.toMatch(/\bWerks\b(?! For You)/);
}

async function renderWatch(slug: string): Promise<string> {
  const element = await WatchPage({ params: Promise.resolve({ slug }) });
  return renderToStaticMarkup(element);
}

describe("Werks For You links", () => {
  it("links every visible Werks For You mention on the Business page", () => {
    const html = renderToStaticMarkup(createElement(LandingPage, { audience: "business", path: "/business" }));
    expectEveryMentionLinked(html, "/business");
    // Callout badge and Open link, two callout sentences, trust strip, FAQ, demo caption, demo transcript.
    expect(werksAnchors(html).length).toBeGreaterThanOrEqual(8);
  });

  it("links every visible Werks For You mention on the About page", () => {
    expectEveryMentionLinked(renderToStaticMarkup(createElement(AboutPage)), "/about");
  });

  it("links every visible Werks For You mention on every /watch page, including the More videos cards", async () => {
    for (const video of ALL_VIDEOS) {
      const html = await renderWatch(video.slug);
      if (visibleText(html).includes("Werks For You")) {
        expectEveryMentionLinked(html, "/watch/" + video.slug);
      }
    }
    const business = await renderWatch("business");
    expectEveryMentionLinked(business, "/watch/business");
    const personalWatch = await renderWatch("personal");
    // The Personal share page lists the Business demo under More videos, and that caption links too.
    expect(werksAnchors(personalWatch).length).toBeGreaterThanOrEqual(1);
  });

  it("keeps Werks off the Personal pages", async () => {
    const home = renderToStaticMarkup(createElement(LandingPage, { audience: "personal", path: "/" }));
    const personal = renderToStaticMarkup(createElement(LandingPage, { audience: "personal", path: "/personal" }));
    expect(home).not.toMatch(/Werks/);
    expect(personal).not.toMatch(/Werks/);
  });
});

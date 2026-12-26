import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import sitemap from "../app/sitemap";
import { ALL_VIDEOS, getVideoBySlug, watchUrl } from "./videos";

const EXPECTED: Record<string, string> = {
  "video-personal-demo": "personal",
  "video-business-demo": "business",
  "video-personal-and-business": "personal-and-business",
  "video-locked-bills": "locked-bills",
  "video-version-history": "version-history",
  "video-you-decide": "you-decide",
};

const SLOTS = "apps/web/app/components/landing/video-slots.tsx";
const SHARE = "apps/web/app/components/landing/video-share-button.tsx";
const WATCH = "apps/web/app/watch/[slug]/page.tsx";
const SHELL = "apps/web/app/components/app-shell.tsx";

describe("video share slugs", () => {
  it("gives each of the 6 videos its permanent short slug", () => {
    expect(ALL_VIDEOS).toHaveLength(6);
    for (const video of ALL_VIDEOS) {
      expect(video.slug, video.id).toBe(EXPECTED[video.id]);
      expect(video.slug).toMatch(/^[a-z]+(-[a-z]+)*$/);
    }
    expect(new Set(ALL_VIDEOS.map((v) => v.slug)).size).toBe(6);
  });

  it("looks videos up by slug and returns undefined for unknown slugs", () => {
    for (const slug of Object.values(EXPECTED)) {
      expect(getVideoBySlug(slug)?.slug).toBe(slug);
      expect(watchUrl(slug)).toBe("https://livingbudget.com/watch/" + slug);
    }
    expect(getVideoBySlug("nope")).toBeUndefined();
  });
});

describe("/watch/[slug] share pages", () => {
  const page = readFileSync(WATCH, "utf8");

  it("statically generates all 6 slugs and returns notFound for unknown slugs", () => {
    expect(existsSync(WATCH)).toBe(true);
    expect(page).toContain("export function generateStaticParams()");
    expect(page).toContain("ALL_VIDEOS.map((video) => ({ slug: video.slug }))");
    expect(page).toContain("export const dynamicParams = false");
    expect(page).toContain("if (!video) notFound()");
  });

  it("renders the player, Share video, Copy link, start free CTA, transcript, and other videos", () => {
    expect(page).toMatch(/<video controls playsInline preload="metadata" poster=\{video\.poster\}/);
    expect(page).toContain('label="Share video"');
    expect(page).toContain('label="Copy link" mode="copy"');
    expect(page).toContain("{FREE_CTA}");
    expect(page).toContain('label: "See Personal"');
    expect(page).toContain('label: "See Business"');
    expect(page).toContain("{video.transcript}");
    expect(page).toContain("More Living Budget videos");
  });

  it("sets canonical, Open Graph video, and Twitter card metadata", () => {
    expect(page).toContain("alternates: { canonical: url }");
    expect(page).toContain('type: "video.other"');
    expect(page).toContain('type: "video/mp4", width: 1920, height: 1080');
    expect(page).toContain('card: "summary_large_image"');
  });

  it("uses one marketing header and footer, with no app shell frame on /watch", () => {
    const shell = readFileSync(SHELL, "utf8");
    expect(shell).toContain('path.startsWith("/watch/")');
    expect(page.match(/<header/g)).toHaveLength(1);
    expect(page.match(/<footer/g)).toHaveLength(1);
    expect(page).toContain('href="/about"');
  });

  it("lists all 6 /watch URLs in the sitemap", () => {
    const urls = sitemap().map((entry) => entry.url);
    for (const slug of Object.values(EXPECTED)) {
      expect(urls).toContain("https://livingbudget.com/watch/" + slug);
    }
  });
});

describe("Share button on every video card", () => {
  const slots = readFileSync(SLOTS, "utf8");
  const share = readFileSync(SHARE, "utf8");

  it("puts a Share button and an Open share page link on each video card", () => {
    expect(slots).toContain("<VideoShareButton slug={video.slug} title={video.title} />");
    expect(slots).toContain("Open share page");
    expect(slots).toContain("<VideoFrame video={demo} kind=\"main\" />");
    expect(slots).toContain("SNIPPETS.map((clip)");
  });

  it("uses the device share sheet when available and otherwise copies the watch link", () => {
    expect(share.startsWith('"use client"')).toBe(true);
    expect(share).toContain('typeof navigator.share === "function"');
    expect(share).toContain("navigator.share({ title");
    expect(share).toContain('error.name === "AbortError"');
    expect(share).toContain("navigator.clipboard.writeText(text)");
    expect(share).toContain('document.execCommand("copy")');
    expect(share).toContain('SITE_URL + "/watch/" + slug');
    expect(share).toContain('"Link copied"');
    expect(share).toContain("2500");
  });

  it("styles the Share button at 16px or larger with a 44px tap target", () => {
    const css = readFileSync("apps/web/app/landing.css", "utf8");
    const block = css.slice(css.indexOf(".ed-share-btn {"), css.indexOf("}", css.indexOf(".ed-share-btn {")));
    expect(block).toContain("min-height: 44px");
    expect(block).toContain("font-size: 16px");
    expect(block).toContain("border-radius: 10px");
  });

  it("keeps public copy free of em and en dashes and standalone Werks", () => {
    for (const file of [SLOTS, SHARE, WATCH]) {
      const text = readFileSync(file, "utf8");
      expect(text, file).not.toMatch(/[\u2013\u2014]/);
      expect(text, file).not.toMatch(/\bWerks\b(?! For You)/);
    }
    const personal = getVideoBySlug("personal")!;
    expect(personal.transcript + personal.caption + JSON.stringify(personal.schema)).not.toMatch(/Werks/);
  });
});

describe("watch page trial CTA contrast", () => {
  it("uses white text on the forest emerald trial button", () => {
    const css = readFileSync("apps/web/app/landing.css", "utf8");
    expect(css).toContain(".lp-root a.watch-cta:hover {\n  color: #ffffff;");
  });
});

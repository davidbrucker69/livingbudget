import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { assistantListings, listingUrl } from "../lib/assistant-listings";
import { CONNECT_STEPS, ConnectAssistants } from "../app/app/[tenant]/assistants/connect-assistants";

const ROOT = resolve(import.meta.dirname, "../../..");
const render = (env: Record<string, string | undefined>) => renderToStaticMarkup(createElement(ConnectAssistants, { listings: assistantListings(env) }));
const anchors = (html: string) => [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)].map((m) => ({ attrs: m[1] ?? "", text: (m[2] ?? "").replace(/<[^>]+>/g, "") }));

describe("assistant listing addresses", () => {
  it("reads CHATGPT_LISTING_URL and CLAUDE_LISTING_URL, and treats missing or blank as not set", () => {
    expect(assistantListings({})).toEqual([
      { id: "chatgpt", name: "ChatGPT", url: null },
      { id: "claude", name: "Claude", url: null },
    ]);
    expect(assistantListings({ CHATGPT_LISTING_URL: "  ", CLAUDE_LISTING_URL: "" }).every((l) => l.url === null)).toBe(true);
  });

  it("accepts only a full https address and never guesses one", () => {
    expect(listingUrl("https://example.test/listing")).toBe("https://example.test/listing");
    expect(listingUrl(" https://example.test/a ")).toBe("https://example.test/a");
    for (const bad of ["http://example.test/listing", "javascript:alert(1)", "example.test", "/relative", "ftp://example.test"]) {
      expect(listingUrl(bad), bad).toBeNull();
    }
  });

  it("sets each assistant on its own", () => {
    const [chatgpt, claude] = assistantListings({ CLAUDE_LISTING_URL: "https://example.test/claude" });
    expect(chatgpt?.url).toBeNull();
    expect(claude?.url).toBe("https://example.test/claude");
  });
});

describe("Connected assistants: connect buttons", () => {
  it("with no listing addresses, names each assistant and says its listing is waiting on approval", () => {
    const html = render({});
    expect(anchors(html)).toHaveLength(0);
    expect(html).toContain("ChatGPT");
    expect(html).toContain("Claude");
    expect(html).toContain("The ChatGPT listing is waiting on approval.");
    expect(html).toContain("The Claude listing is waiting on approval.");
    expect(html).not.toContain(CONNECT_STEPS);
  });

  it("with listing addresses, shows a Connect button for each that opens the listing in a new tab", () => {
    const html = render({ CHATGPT_LISTING_URL: "https://example.test/chatgpt-listing", CLAUDE_LISTING_URL: "https://example.test/claude-listing" });
    const links = anchors(html);
    expect(links.map((a) => a.text)).toEqual(["Connect to ChatGPT", "Connect to Claude"]);
    expect(links[0]?.attrs).toContain('href="https://example.test/chatgpt-listing"');
    expect(links[1]?.attrs).toContain('href="https://example.test/claude-listing"');
    for (const a of links) {
      expect(a.attrs).toContain('target="_blank"');
      expect(a.attrs).toContain('rel="noopener noreferrer"');
      expect(a.attrs).toContain("btn-connect");
    }
    expect(html).toContain("Click Connect there, sign in to Living Budget, and tap Allow.");
    expect(html).not.toContain("waiting on approval");
  });

  it("with only one listing address, shows that button and the other assistant's waiting note", () => {
    const html = render({ CHATGPT_LISTING_URL: "https://example.test/chatgpt-listing" });
    expect(anchors(html).map((a) => a.text)).toEqual(["Connect to ChatGPT"]);
    expect(html).toContain("The Claude listing is waiting on approval.");
    expect(html).toContain(CONNECT_STEPS);
  });

  it("the page keeps the manual setup address, the connections list, and the disconnect control", () => {
    const page = readFileSync(resolve(ROOT, "apps/web/app/app/[tenant]/assistants/page.tsx"), "utf8");
    expect(page).toContain("<ConnectAssistants listings={assistantListings()} />");
    expect(page).toContain("<code>{resourceUrl()}</code>");
    expect(page).toContain("listAssistantConnections(tx, c)");
    expect(page).toContain("revokeAssistant.bind(null, tenant)");
    expect(page).toContain("End this connection");
  });

  it("uses plain copy: no dashes, no Werks mention, no guessed listing address", () => {
    for (const rel of [
      "apps/web/app/app/[tenant]/assistants/page.tsx",
      "apps/web/app/app/[tenant]/assistants/connect-assistants.tsx",
      "apps/web/lib/assistant-listings.ts",
    ]) {
      const text = readFileSync(resolve(ROOT, rel), "utf8");
      expect(text, rel).not.toMatch(/[\u2014\u2013]/);
      expect(text, rel).not.toMatch(/werks/i);
    }
    const lib = readFileSync(resolve(ROOT, "apps/web/lib/assistant-listings.ts"), "utf8");
    expect(lib).not.toMatch(/https:\/\/(chatgpt|claude|chat\.openai)/);
  });
});

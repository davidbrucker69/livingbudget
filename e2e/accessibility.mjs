// Accessibility in a browser: an automated WCAG A and AA scan of the public and signed-in pages at
// computer and phone sizes, then the things a scan can't see: page titles, the skip link, where the
// keyboard goes after a message, video captions, and nothing off the side of a phone.
// A clean run is not a claim of ADA compliance; it keeps what was fixed from slipping back.
//
//   DATABASE_OWNER_URL=... BASE_URL=http://localhost:3100 node e2e/accessibility.mjs

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { chromium } from "playwright-core";

const base = (process.env.BASE_URL ?? "http://localhost:3100").replace(/\/$/, "");
const host = new URL(process.env.DATABASE_OWNER_URL ?? "").hostname;
assert.ok(["localhost", "127.0.0.1"].includes(host), "This test writes to the database, so it only runs against a local one.");
const axe = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
const page = await context.newPage();
page.setDefaultTimeout(15_000);
const step = (s) => console.log(`- ${s}`);
const problems = [];

async function look(path, width) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto(base + path);
  await page.evaluate(() => document.querySelectorAll("main details").forEach((d) => (d.open = true)));
  await page.evaluate(axe);
  const found = await page.evaluate(async () => {
    const r = await globalThis.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] });
    return { bad: r.violations.map((v) => `${v.id}: ${v.nodes[0].html.slice(0, 160)}`), wide: document.documentElement.scrollWidth - innerWidth, cut: [...document.querySelectorAll("header a, header button, header summary")].filter((e) => e.checkVisibility() && e.getBoundingClientRect().right > innerWidth + 1).map((e) => e.textContent.trim()) };
  });
  const name = path.replace(/[0-9a-f-]{36}/g, "ID");
  for (const b of found.bad) problems.push(`${name} at ${width}: ${b}`);
  for (const c of found.cut) problems.push(`${name} at ${width}: "${c}" in the header is cut off`);
  if (found.wide > 1) problems.push(`${name} at ${width}: ${found.wide}px wider than the screen`);
}
/** How the outline of a box to type in stands out from the page behind it. */
const outline = (selector) =>
  page.locator(selector).first().evaluate((e) => {
    const light = (c) => {
      const [r, g, b] = c.match(/[\d.]+/g).map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    return 1.05 / (light(getComputedStyle(e).borderTopColor) + 0.05);
  });
const focused = () => page.evaluate(() => document.activeElement?.textContent?.trim());

try {
  for (const path of ["/", "/personal", "/business", "/watch/personal", "/signup?plan=free", "/signin", "/forgot", "/help", "/about", "/tools/budget-checkup", "/answers", "/guides", "/es"])
    for (const width of [1280, 320]) await look(path, width);
  step("scanned the public pages");

  for (const [path, lang] of [["/", "en"], ["/es", "es"], ["/fr/personal", "fr"], ["/de/business", "de"], ["/pt/answers", "pt"]]) {
    await page.goto(base + path);
    assert.equal(await page.getAttribute("html", "lang"), lang, path);
  }
  step("each page says which language it is in");

  await page.goto(base);
  await page.keyboard.press("Tab");
  assert.equal(await focused(), "Skip to main content");
  await page.keyboard.press("Enter");
  assert.equal(await page.evaluate(() => document.activeElement?.id), "main");
  step("the skip link goes past the header");

  const guide = "/guides/before-you-call";
  const shows = (selector) => page.locator(selector).isVisible();
  assert.match(await (await fetch(base + guide)).text(), /class="guide-body"/, "search engines can read the guide");
  await page.goto(base + guide);
  assert.deepEqual([await shows(".guide-gate-ask"), await shows(".guide-body")], [true, false]);
  await page.keyboard.press("Escape");
  assert.equal(await shows(".guide-body"), false);
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "I understand" }).focus();
  await page.keyboard.press("Enter");
  await page.waitForSelector(".guide-body");
  assert.equal(await shows(".guide-gate-ask"), false);
  assert.equal(await page.evaluate(() => document.activeElement?.tagName), "H1");
  for (const path of ["/guides", guide]) {
    await page.goto(base + path);
    assert.equal(await shows(".guide-gate-ask"), false, `${path} asks only once`);
    for (const width of [1280, 320]) await look(path, width);
  }
  step("the guides ask for I understand once, by keyboard");

  await page.goto(`${base}/watch/personal`);
  const cues = await page.locator("video").evaluate(
    (v) =>
      new Promise((done, fail) => {
        const track = v.querySelector("track");
        track.addEventListener("load", () => done(track.track.cues.length));
        track.addEventListener("error", () => fail(new Error("captions did not load")));
        track.track.mode = "showing";
      }),
  );
  assert.ok(cues > 10);
  step("the player loads its captions");

  for (let i = 0; i < 2; i++) {
    if (i === 0) await page.goto(`${base}/signin`);
    await page.fill("input[name=email]", `nobody${Date.now()}@example.test`);
    await page.fill("input[name=password]", "not the password");
    await page.click("button[type=submit]");
    // The second time the words are the same, and the keyboard still moves back to them.
    await page.waitForFunction(() => document.activeElement?.getAttribute("role") === "alert");
  }
  assert.match(await focused(), /do not match/);
  assert.ok((await outline("input[name=email]")) >= 3);
  step("a failed sign in is read out, both times");

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`${base}/signup?plan=free`);
  for (const [k, v] of Object.entries({ name: "Made Up", email: `a11y${Date.now()}@example.test`, password: "a long test password", postalCode: "66062", workspace: "Test Household" })) await page.fill(`input[name=${k}]`, v);
  await page.check("input[name=terms]");
  await page.click("button[type=submit]");
  await page.waitForURL(/\/app\/[0-9a-f-]+\/setup/);
  const home = new URL(page.url()).pathname.replace(/\/setup$/, "");
  const id = home.split("/").pop();
  await page.click('button:text-is("Start")');
  await page.check("text=I want to pay off debt");
  await page.click("text=Save and continue");
  await page.waitForURL(/step=goals/);
  // Next puts the new title in just after the address changes.
  await page.waitForFunction(() => document.title.startsWith("Goals: set up your plan"));
  await page.goto(`${base}${home}/setup?step=bills`);
  await page.click("text=+ Rent or mortgage");
  await page.click("text=+ Electric");
  await page.getByLabel("Amount").first().fill("1,450");
  await page.getByLabel("Amount").nth(1).fill("abc");
  await page.click("text=Save and continue");
  await page.waitForSelector("[aria-invalid=true]");
  assert.deepEqual(await page.evaluate(() => [document.activeElement.value, document.getElementById(document.activeElement.getAttribute("aria-describedby")).textContent]), ["abc", '"abc" does not read as an amount. Type it like 1,234.56.']);
  await page.getByLabel("Amount").nth(1).fill("90");
  assert.equal(await page.locator("[aria-invalid=true]").count(), 0);
  await page.click("text=Save and continue");
  await page.waitForSelector("[aria-invalid=true]");
  assert.equal(await page.evaluate(() => document.activeElement.type), "date");
  await page.getByRole("button", { name: /^Remove/ }).last().click();
  assert.match(await focused(), /Add another bill/);
  step("a setup message goes to the box that needs fixing");

  execFileSync("psql", [process.env.DATABASE_OWNER_URL, "-qc", `UPDATE entitlements SET plan = 'personal_paid' WHERE tenant_id = '${id}'`]);
  const titles = new Map();
  for (const p of ["", "/transactions", "/bills", "/debts", "/goals", "/forecast", "/rules", "/people", "/billing", "/settings", "/import", "/alerts", "/banks", "/assistants", "/wordpress", "/setup?step=bills"]) {
    for (const width of [1280, 320]) await look(home + p, width);
    const title = await page.title();
    assert.ok(!titles.has(title), `${p || "home"} and ${titles.get(title) || "home"} share the title "${title}"`);
    titles.set(title, p);
  }
  for (const width of [1280, 320]) await look("/account", width);
  step("scanned the signed-in pages; each has its own title");

  await page.goto(`${base}${home}/settings`);
  assert.ok((await outline("main input:not([type=hidden])")) >= 3);
  assert.deepEqual(problems, []);
  console.log("Accessibility checks passed.");
} catch (e) {
  if (problems.length) console.log(problems.join("\n"));
  await page.screenshot({ path: "e2e-failure.png", fullPage: true }).catch(() => {});
  throw e;
} finally {
  await browser.close();
}

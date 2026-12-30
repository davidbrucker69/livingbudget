// Website basics in a real browser against a running app (BASE_URL): help, page not found,
// guessed addresses, security headers, show password, names, and the wrong password limit.
//
//   BASE_URL=http://localhost:3100 node e2e/website-basics.mjs

import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const base = (process.env.BASE_URL ?? "http://localhost:3100").replace(/\/$/, "");
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const step = (s) => console.log(`- ${s}`);
const email = `basics${Date.now()}@example.test`;
const password = "a long test password";

try {
  for (const [from, to] of [["/login?next=%2Faccount", "/signin?next=%2Faccount"], ["/sign-up", "/signup"], ["/forgot-password", "/forgot"], ["/pricing", "/#pricing"], ["/faq", "/#faq"], ["/contact", "/help"], ["/support", "/help"]]) {
    const r = await page.request.get(`${base}${from}`, { maxRedirects: 0 });
    assert.equal(r.status(), 307, from);
    assert.equal(r.headers().location, to, from);
  }
  step("guessed addresses go to the right page");

  for (const path of ["/", "/signin", "/help"]) {
    const h = (await page.request.get(`${base}${path}`)).headers();
    assert.equal(h["x-frame-options"], "DENY", path);
    assert.match(h["content-security-policy"] ?? "", /frame-ancestors 'none'/, path);
    assert.match(h["content-security-policy"] ?? "", /script-src /, path);
    assert.match(h["content-security-policy"] ?? "", /https:\/\/cdn\.plaid\.com/, path);
    assert.equal(h["x-content-type-options"], "nosniff", path);
    assert.ok(h["strict-transport-security"] && h["referrer-policy"] && h["permissions-policy"], path);
  }
  step("security headers are on every page checked");

  {
    const returnPath = "/plaid/oauth-return?oauth_state_id=e2e-test";
    await page.goto(base + returnPath);
    await page.waitForURL(/\/signin\?next=/);
    assert.equal(new URL(page.url()).searchParams.get("next"), returnPath);
    const h = (await page.request.get(base + returnPath, { maxRedirects: 0 })).headers();
    assert.match(h["content-security-policy"] ?? "", /https:\/\/cdn\.plaid\.com/);
    assert.match(h["cache-control"] ?? "", /no-store/);
    assert.equal(h["referrer-policy"], "no-referrer");
    step("the bank sign in return page asks a signed out visitor to sign in");
  }

  const lost = await page.goto(`${base}/no-such-page`);
  assert.equal(lost.status(), 404);
  await page.waitForSelector("text=We can't find that page");
  await page.click(".error-page a:text-is('Help')");
  await page.waitForSelector("h1:text-is('Help and contact')");
  step("a bad link shows a friendly page that leads to help");

  await page.goto(`${base}/signup?plan=free`);
  await page.fill("input[name=name]", "Made Up");
  await page.fill("input[name=email]", email);
  await page.fill("input[name=password]", password);
  await page.check("label:has-text('Show password') input");
  assert.equal(await page.getAttribute("input[name=password]", "type"), "text");
  assert.equal(await page.inputValue("input[name=password]"), password);
  await page.fill("input[name=postalCode]", "66062");
  await page.fill("input[name=workspace]", "First Name");
  await page.check("input[name=terms]");
  await page.click("button[type=submit]");
  await page.waitForURL(/\/app\/[0-9a-f-]+/);
  const tenantUrl = /^.*\/app\/[0-9a-f-]+/.exec(page.url())[0];
  step("show password works on signup");

  await page.goto(`${tenantUrl}/settings`);
  for (const t of ["Help", "Privacy", "Terms", "support@livingbudget.com"]) assert.ok(await page.isVisible(`footer a:text-is('${t}')`), t);
  await page.fill("input[name=name]", "Second Name");
  await page.click("button:text-is('Save name')");
  await page.waitForURL(/note=/);
  await page.goto(`${base}/app`);
  await page.waitForSelector("a:text-is('Second Name')");
  await page.goto(`${base}/account`);
  await page.click("text=Change your name");
  await page.fill("input[name=name]", "New Person");
  await page.click("button:text-is('Save name')");
  await page.waitForSelector("strong:text-is('New Person')");
  step("renamed the household and the person; help and legal links are in the footer");

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(base + "/plaid/oauth-return?oauth_state_id=e2e-test");
  await page.waitForURL(/\/bank-two-step\?/);
  assert.equal(new URL(page.url()).searchParams.get("plaidReturn"), "/plaid/oauth-return?oauth_state_id=e2e-test");
  await page.setViewportSize({ width: 1280, height: 900 });
  step("the bank sign in return page asks for two-step sign in");

  await page.context().clearCookies();
  const enter = async (pw) => {
    await page.goto(`${base}/signin`);
    await page.fill("input[name=email]", email);
    await page.fill("input[name=password]", pw);
    await Promise.all([page.waitForURL(/error=|\/app/), page.click("button[type=submit]")]);
    return (await page.textContent("body")) ?? "";
  };
  for (let i = 0; i < 10; i++) assert.match(await enter("not the password"), /do not match/);
  assert.match(await enter(password), /Too many sign in tries/);
  step("ten wrong passwords, then even the right one waits");
  console.log("Website basics acceptance passed.");
} catch (e) {
  await page.screenshot({ path: "e2e-failure.png", fullPage: true }).catch(() => {});
  console.error(e);
  process.exitCode = 1;
} finally {
  await browser.close();
}

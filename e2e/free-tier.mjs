// Phase 1 acceptance in a real browser against a running app (BASE_URL): a Free household
// signs up, sets up, imports a file (twice: nothing is added the second time), runs the
// checkup, accepts a suggestion and sees the new version, all without paying. Made up data.
//
//   BASE_URL=http://localhost:3100 node e2e/free-tier.mjs
// Uses the Chrome at CHROME_PATH (default /usr/bin/google-chrome).

import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const base = (process.env.BASE_URL ?? "http://localhost:3100").replace(/\/$/, "");
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const step = (s) => console.log(`- ${s}`);

try {
  await page.goto(`${base}/signup?plan=personal&billing=monthly`);
  await page.fill("input[name=name]", "Made Up");
  await page.fill("input[name=email]", `e2e${Date.now()}@example.test`);
  await page.fill("input[name=password]", "a long test password");
  await page.fill("input[name=postalCode]", "66062");
  await page.fill("input[name=workspace]", "Test Household");
  await page.check("input[name=terms]");
  await page.click("button[type=submit]");
  await page.waitForURL(/\/app\/[0-9a-f-]+/);
  const tenantUrl = page.url().split("?")[0].replace(/\/billing$/, "");
  step("signed up, chose Personal, and made a household");

  await page.goto(tenantUrl);
  await page.fill("input[name=name][placeholder=Checking]", "Checking");
  await page.click("text=Add account");
  await page.waitForSelector("text=Import a bank file");
  for (const [n, k] of [["Salary", "income"], ["Rent", "fixed_bill"], ["Groceries", "variable"]]) {
    await page.fill("input[placeholder=Groceries]", n);
    await page.selectOption("select[name=kind]", k);
    await page.click("text=Add category");
    await page.waitForSelector(`td:text-is("${n}")`);
  }
  await page.fill("input[name=year]", "2026");
  const labels = await page.$$eval("form.stack label", (ls) => ls.map((l) => l.textContent ?? ""));
  const names = labels.filter((t) => t.includes("($ per month)")).map((t) => t.replace(" ($ per month)", "").trim());
  const want = { Salary: "5,000.00", Rent: "1,500.00", Groceries: "800.00" };
  const inputs = await page.$$("form.stack input[name^='plan:']");
  for (let i = 0; i < inputs.length; i++) await inputs[i].fill(want[names[i]] ?? "");
  await page.click("text=Start the budget");
  await page.waitForURL(/budget\//);
  const budgetUrl = page.url().split("?")[0];
  step("set up accounts, categories and a 2026 budget");

  const rows = ["Date,Description,Amount"];
  for (const m of ["09", "10", "11"]) {
    rows.push(`${m}/01/2026,ACME PAYROLL,5000.00`, `${m}/02/2026,Landlord LLC,-1500.00`, `${m}/05/2026,KROGER #123,-400.00`, `${m}/19/2026,KROGER #123,-530.00`);
  }
  const file = { name: "checking.csv", mimeType: "text/csv", buffer: Buffer.from(rows.join("\n")) };
  const importOnce = async () => {
    await page.goto(`${tenantUrl}/import`);
    await page.setInputFiles("input[name=file]", file);
    await page.click("main button[type=submit]");
    await page.waitForURL(/note=/);
    return (await page.textContent(".note")) ?? "";
  };
  const first = await importOnce();
  assert.match(first, /Added 12,/, `first import should add 12: ${first}`);
  const again = await importOnce();
  assert.match(again, /Added 0, already there 12,/, `second import should add nothing: ${again}`);
  step("imported a file; the same file again added nothing");

  await page.goto(`${budgetUrl}?month=2026-12`);
  await page.click("text=Run a checkup now");
  await page.waitForURL(/note=/);
  const suggestions = await page.$$eval(".card strong", (s) => s.map((x) => x.textContent ?? ""));
  assert.ok(suggestions.some((s) => /Groceries/.test(s)), `checkup should suggest Groceries: ${suggestions.join(" | ")}`);
  step(`checkup suggested: ${suggestions.join(", ")}`);

  const versionsBefore = await page.$$eval("td", (t) => t.filter((x) => /^Version \d+$/.test(x.textContent ?? "")).length);
  await page.click("button[value=accept] >> nth=0");
  // The checkup already left a note in the address, so wait for this one.
  await page.waitForURL(/note=Accepted/);
  await page.goto(`${budgetUrl}?month=2026-12`);
  const versionsAfter = await page.$$eval("td", (t) => t.filter((x) => /^Version \d+$/.test(x.textContent ?? "")).length);
  assert.equal(versionsAfter, versionsBefore + 1, "accepting should add exactly one version");
  step("accepted a suggestion; exactly one new version");

  // Downloads: the checkup's PDF report, the budget as Excel and CSV, and the transactions.
  const fetchLink = async (href) => {
    const r = await page.request.get(new URL(href, base).toString());
    assert.equal(r.status(), 200, `${href} should download`);
    return { type: r.headers()["content-type"] ?? "", disposition: r.headers()["content-disposition"] ?? "", body: await r.body() };
  };
  const pdfHref = await page.getAttribute("a:text-is('PDF report') >> nth=0", "href");
  const pdf = await fetchLink(pdfHref);
  assert.equal(pdf.type, "application/pdf");
  assert.equal(pdf.body.subarray(0, 5).toString(), "%PDF-");
  const xlsx = await fetchLink(await page.getAttribute("a:text-is('Excel (.xlsx)')", "href"));
  assert.match(xlsx.disposition, /\.xlsx"/);
  assert.equal(xlsx.body.subarray(0, 2).toString(), "PK");
  const planCsv = (await fetchLink(await page.getAttribute("a:text-is('Plan by month (.csv)')", "href"))).body.toString();
  assert.match(planCsv, /Groceries,Spending,800\.00/);
  await page.goto(`${tenantUrl}/transactions?month=2026-11`);
  const txCsv = (await fetchLink(await page.getAttribute("a:text-is('CSV') >> nth=0", "href"))).body.toString();
  assert.match(txCsv, /2026-11-19,KROGER #123,Checking,Groceries,-530\.00/);
  step("downloaded the checkup PDF, the budget as Excel and CSV, and a month of transactions");

  await page.goto(`${tenantUrl}/billing`);
  const billingText = (await page.textContent("main")) ?? "";
  assert.ok(billingText.includes("30-day"), "billing page should explain the 30-day trial");
  assert.ok(!billingText.includes("Free is free forever"), "billing page should not sell a Free forever tier");
  step("still unpaid until checkout, trial copy is shown");

  // Sign out is in the header of every signed in page.
  for (const url of [`${base}/app`, tenantUrl, `${tenantUrl}/settings`, budgetUrl]) {
    await page.goto(url);
    assert.ok(await page.isVisible("header.top button:text-is('Sign out')"), `no Sign out on ${url}`);
  }
  await page.goto(`${base}/account`);
  assert.ok(await page.isVisible("main button:text-is('Sign out')"), "My account should have its own Sign out");
  await page.goto(`${base}/logout`);
  assert.equal(page.url(), `${base}/account`, "opening /logout shows the button and signs no one out");
  const cross = await page.request.post(`${base}/signout`, { headers: { "sec-fetch-site": "cross-site" }, maxRedirects: 0 });
  assert.equal(cross.headers().location, "/account", "another site cannot sign someone out");
  const old = await page.context().cookies();
  await page.goto(`${base}/app`);
  await page.click("header.top button:text-is('Sign out')");
  await page.waitForSelector("text=You are signed out.");
  await page.goto(`${base}/account`);
  assert.match(page.url(), /\/signin\?next=/, "after signing out, My account should ask for sign in");
  await page.context().addCookies(old);
  await page.goto(`${base}/account`);
  assert.match(page.url(), /\/signin\?next=/, "the old session should be over on the server too");
  step("signed out from the header; the session is over");
  console.log("Trial signup acceptance passed.");
} catch (e) {
  await page.screenshot({ path: "e2e-failure.png", fullPage: true }).catch(() => {});
  console.error(e);
  process.exitCode = 1;
} finally {
  await browser.close();
}

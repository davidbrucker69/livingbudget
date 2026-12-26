// Guided setup in a browser on the Free plan: answer every step, take a reality check option,
// finish, and find the budget, bills and debts in place. Made up data only.
//
//   BASE_URL=http://localhost:3100 node e2e/setup-wizard.mjs

import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const base = (process.env.BASE_URL ?? "http://localhost:3100").replace(/\/$/, "");
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
page.setDefaultTimeout(15_000);
const step = (s) => console.log(`- ${s}`);
const row = (n) => page.locator("fieldset").nth(n);
const fill = (n, label, value) => row(n).getByLabel(label).first().fill(value);
const next = async (to) => {
  await page.click("text=Save and continue");
  await page.waitForURL(new RegExp(`step=${to}`));
};
const inDays = (n) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

try {
  await page.goto(`${base}/signup?plan=free`);
  for (const [k, v] of Object.entries({ name: "Made Up", email: `setup${Date.now()}@example.test`, password: "a long test password", postalCode: "66062", workspace: "Test Household" })) await page.fill(`input[name=${k}]`, v);
  await page.check("input[name=terms]");
  await page.click("button[type=submit]");
  // Free asks for no card: signup opens the guided setup, not checkout or billing.
  await page.waitForURL(/\/app\/[0-9a-f-]+\/setup/);
  const home = page.url().split("?")[0].replace(/\/setup$/, "");
  await page.click('button:text-is("Start")');
  await page.check("text=I want to pay off debt");
  await next("goals");
  await page.click("text=+ Save for something");
  await fill(0, "What are you saving", "Emergency money");
  await fill(0, "How much", "1,200");
  await fill(0, "By when", inDays(200));
  await fill(0, "Why does", "So a flat tire is not a crisis.");
  await next("income");
  await page.click("text=+ Add pay");
  await fill(0, "Amount each time", "1,800");
  await fill(0, "Next payday", inDays(7));
  await next("bills");
  await page.click("text=+ Rent or mortgage");
  await fill(0, "Amount", "1,450");
  await fill(0, "Next due date", inDays(10));
  await next("spending");
  await page.click("text=+ Groceries");
  await fill(0, "A month", "750");
  await next("personal");
  await page.getByLabel("Money for you").fill("60");
  await next("debts");
  await page.click("text=+ Add a debt");
  await fill(0, "Name", "Visa");
  await fill(0, "You owe", "4,200");
  await fill(0, "Yearly rate", "24.99");
  await fill(0, "Required", "126");
  await fill(0, "Next due", inDays(15));
  await page.getByLabel("Extra you could").fill("1,600");
  await next("check");
  step("answered every question");

  assert.match(await page.innerText("main"), /a month more than comes in/);
  await page.click("text=extra a month toward debt instead of");
  await page.waitForSelector("text=It fits");
  step("took the reality check's option, and the plan fits");

  await page.click('a:text-is("Continue")');
  await page.waitForURL(/step=settings/);
  await next("review");
  await page.click("text=Put this plan in place");
  await page.waitForURL(/setup\/done/);
  const done = await page.innerText("main");
  assert.match(done, /Three things to do this week/);
  assert.match(done, /So a flat tire is not a crisis/);
  await page.goto(`${home}/bills`);
  const bills = await page.innerText("main");
  assert.match(bills, /Rent or mortgage \$1,450\.00/);
  assert.match(bills, /Visa \$126\.00/);
  await page.goto(`${home}/debts`);
  assert.match(await page.innerText("main"), /\$4,200\.00 in all/);
  assert.match(await page.innerText("main"), /debt free in [A-Z][a-z]+ \d{4}/);
  await page.goto(`${home}/forecast`);
  assert.match(await page.innerText("main"), /This month and next[\s\S]*Personal plan shows the next 12 months/);
  step("the budget, bills, debt and reason are in place, and Free forecasts this month and next");
  console.log("Setup wizard passed.");
} catch (e) {
  await page.screenshot({ path: "e2e-failure.png", fullPage: true }).catch(() => {});
  throw e;
} finally {
  await browser.close();
}

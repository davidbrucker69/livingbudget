// Guided setup for a business in a browser: three made up companies answer every step, one from
// scratch with prices that are too low, one seasonal with debt, one starting from its books.
//
// Business plans start with a paid trial, and there is no payment here, so each company's plan
// is switched on in the test database (DATABASE_OWNER_URL) after signup.
//
//   DATABASE_OWNER_URL=... BASE_URL=http://localhost:3100 node e2e/business-setup.mjs
//
// SHOTS=<folder> also keeps a picture of every screen.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chromium } from "playwright-core";

const base = (process.env.BASE_URL ?? "http://localhost:3100").replace(/\/$/, "");
const host = new URL(process.env.DATABASE_OWNER_URL ?? "").hostname;
assert.ok(["localhost", "127.0.0.1"].includes(host), "This test writes to the database, so it only runs against a local one.");
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const stepDone = (s) => console.log(`- ${s}`);
const inDays = (n) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
let page;

async function company(name, viewport) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: process.env.SHOTS ? 2 : 1 });
  page = await context.newPage();
  page.setDefaultTimeout(15_000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`${base}/signup?mode=business&plan=business`);
  for (const [k, v] of Object.entries({ name: "Made Up", email: `biz${Date.now()}@example.test`, password: "a long test password", postalCode: "66062", workspace: name })) await page.fill(`input[name=${k}]`, v);
  await page.check("input[name=terms]");
  await page.click("button[type=submit]");
  await page.waitForURL(/\/app\/[0-9a-f-]{36}/);
  const id = /\/app\/([0-9a-f-]{36})/.exec(page.url())[1];
  const home = `${base}/app/${id}`;
  await page.goto(`${home}/setup`);
  assert.match(await page.innerText("main"), /needs a Business plan/);
  execFileSync("psql", [process.env.DATABASE_OWNER_URL, "-qc", `UPDATE entitlements SET plan = 'business_paid' WHERE tenant_id = '${id}'`]);
  let n = 0;
  const slug = name.toLowerCase().replace(/\W+/g, "-");
  const look = async (what) => {
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(wide <= 1, `${what} is ${wide}px wider than the screen`);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${slug}-${String(++n).padStart(2, "0")}-${what}.png`, fullPage: true });
  };
  const row = (legend) => page.locator("fieldset").filter({ has: page.locator("legend", { hasText: legend }) }).last();
  const fill = (legend, label, value) => row(legend).getByLabel(label).first().fill(value);
  const pick = (legend, label, value) => row(legend).getByLabel(label).first().selectOption(value);
  const next = async (to) => {
    await look(new URL(page.url()).searchParams.get("step") ?? "situation");
    await page.click("text=Save and continue");
    await page.waitForURL(new RegExp(`step=${to}`));
  };
  const text = () => page.innerText("main");
  const finish = async () => {
    await page.waitForURL(/step=settings/);
    await next("review");
    await look("review");
    await page.click("text=Put this plan in place");
    await page.waitForURL(/setup\/done/);
    await look("done");
  };
  await page.goto(home);
  await look("home");
  await page.click("text=Start setup");
  await page.click('button:text-is("Start")');
  await page.waitForSelector("text=Pick everything that fits");
  return { home, id, look, row, fill, pick, next, text, finish, close: async () => (assert.deepEqual(errors, []), context.close()) };
}

try {
  // 1. Just starting, and the prices do not cover the plan.
  let b = await company("Bright Porch Cleaning", { width: 1280, height: 900 });
  await page.check("text=We are just starting");
  await page.check("text=Our prices may be too low");
  await b.next("goals");
  await page.getByRole("button", { name: /steady|payroll|worry/i }).first().click();
  await page.getByLabel(/Why does/).first().fill("So the van payment is never a surprise.");
  await b.next("books");
  await b.look("books");
  await page.click("text=I will type my numbers");
  await page.waitForURL(/step=sales/);
  await page.click("text=+ Add a kind of work");
  await b.fill("Kind of work 1", "Sales for the year", "96,000");
  await b.row("Kind of work 1").getByLabel("Materials for the year").fill("9,600");
  await page.getByLabel("Kind of work, or what you sell").fill("House cleaning");
  await b.next("crew");
  await page.click("text=+ Add a job");
  await page.getByLabel("Job", { exact: true }).fill("Cleaner");
  await page.getByLabel("Pay an hour, each").fill("18");
  await page.getByLabel("Hours a year, each").fill("1,800");
  await page.getByLabel(/on top of wages/).fill("10");
  await page.getByLabel("Next payday").fill(inDays(6));
  await b.next("overhead");
  await page.click("text=+ Business insurance");
  await b.fill("Business insurance", "Amount each time", "250");
  await b.next("owner");
  await page.getByLabel("Amount each time").fill("2,000");
  await page.getByLabel("How often").selectOption("biweekly");
  await page.getByLabel(/Percent of sales/).fill("8");
  await b.next("cash");
  await page.getByLabel("Cash in the bank").fill("4,000");
  await page.getByLabel("Customers pay you").selectOption("7");
  await b.next("debts");
  await b.next("changes");
  await b.next("check");
  await b.look("check");
  // 96,000 less 9,600, 35,640 of crew, 3,000 of overhead and 52,000 of your pay is 4,240 short.
  assert.match(await b.text(), /4\.5% more would cover it/);
  await page.click("text=/Plan on prices .* higher/");
  await page.waitForSelector("text=It works");
  await page.click("text=/Plan on prices .* higher/");
  await page.waitForFunction(() => !/Plan on prices/.test(document.querySelector("main").innerText));
  await b.look("check-after");
  await page.click('a:text-is("Continue")');
  await b.finish();
  assert.match(await b.text(), /So the van payment is never a surprise/);
  await page.click("text=The plan for Bright Porch Cleaning");
  await page.waitForSelector("text=Profit for the year");
  await b.look("plan");
  assert.match(await b.text(), /8(\.\d+)?% of sales/);
  await b.close();
  stepDone("a new company raised its prices to a plan that works and pays its owner");

  // 2. Seasonal, with debt, on a phone.
  b = await company("Green Acre Lawns", { width: 390, height: 844 });
  await page.check("text=Our sales are seasonal");
  await page.check("text=The business carries debt");
  await page.check("text=We are behind on taxes or vendors");
  await b.next("goals");
  await page.click("text=+ Save for something");
  await page.getByLabel(/What are you saving/).fill("Winter cushion");
  await page.getByLabel(/How much/).fill("6,000");
  await page.getByLabel(/By when/).fill(inDays(300));
  await page.getByLabel(/Why does/).fill("So January does not scare me.");
  await b.next("books");
  await page.click("text=I will type my numbers");
  await page.waitForURL(/step=sales/);
  await page.click("text=+ Add a kind of work");
  await page.getByLabel("Kind of work, or what you sell").fill("Mowing");
  await page.getByLabel("Sales for the year").fill("240,000");
  await page.getByLabel("Materials for the year").fill("36,000");
  await page.check("text=Some months are much busier");
  for (const [m, v] of [["March", "10,000"], ["April", "25,000"], ["May", "35,000"], ["June", "35,000"], ["July", "35,000"], ["August", "35,000"], ["September", "30,000"], ["October", "20,000"], ["November", "15,000"]]) await page.getByLabel(m, { exact: true }).fill(v);
  assert.match(await b.text(), /add up to \$240,000\.00/);
  await b.next("crew");
  await page.click("text=+ Add a job");
  await page.getByLabel("Job", { exact: true }).fill("Crew member");
  await page.getByLabel("How many people").fill("2");
  await page.getByLabel("Pay an hour, each").fill("20");
  await page.getByLabel("Hours a year, each").fill("1,500");
  await page.getByLabel(/on top of wages/).fill("12.5");
  await page.check("text=Crew hours go up and down");
  await b.next("overhead");
  await page.click("text=+ Rent");
  await b.fill("Rent", "Amount each time", "1,500");
  await b.fill("Rent", "Next due", inDays(9));
  await b.next("owner");
  await page.getByLabel("Amount each time").fill("2,000");
  await b.next("cash");
  await page.getByLabel("Cash in the bank").fill("9,000");
  await page.getByLabel("Customers owe you").fill("3,000");
  await page.getByLabel("You owe vendors").fill("1,200");
  await page.getByLabel("Customers pay you").selectOption("30");
  await page.getByLabel("Each payment").fill("2,500");
  await b.next("debts");
  for (const [i, [kind, name, owed, rate, min]] of [["equipment", "Mower loan", "14,000", "8.5", "450"], ["tax", "Payroll taxes past due", "5,000", "8", "300"]].entries()) {
    await page.click("text=/\\+ Add a(nother)? debt/");
    const f = page.locator("fieldset.setup-row").nth(i);
    await f.getByLabel("Name").fill(name);
    await f.getByLabel("Kind").selectOption(kind);
    await f.getByLabel("You owe").fill(owed);
    await f.getByLabel("Yearly rate").fill(rate);
    await f.getByLabel("Required").fill(min);
    await f.getByLabel("Next due").fill(inDays(12 + i));
    if (kind === "tax") await f.getByLabel("This one is past due").check();
  }
  await page.getByLabel("Extra you could").fill("200");
  await b.next("check");
  await b.look("check");
  assert.match(await b.text(), /The year works, but cash runs short/);
  assert.match(await b.text(), /Cash could run short around/);
  await page.click('a:text-is("Continue")');
  await b.finish();
  assert.match(await b.text(), /when cash could run short/);
  assert.match(await b.text(), /\$300\.00 payment on Payroll taxes past due/);
  await page.goto(`${b.home}/forecast`);
  await b.look("forecast");
  const low = /The lowest point is (\S+)/.exec(await b.text())[1];
  await page.selectOption("select[name=days]", "0");
  await page.click("text=Try it");
  await page.waitForSelector("text=nothing is saved");
  assert.notEqual(/The lowest point is (\S+)/.exec(await b.text())[1], low);
  await b.look("forecast-try");
  await page.goto(`${b.home}/forecast`);
  await page.fill("input[name=cash]", "30,000");
  await page.fill("input[name=receivable]", "3,000");
  await page.fill("input[name=payable]", "0");
  await page.click('button:text-is("Update")');
  await page.waitForSelector("text=Cash updated.");
  assert.match(await b.text(), /Cash \$30,000\.00/);
  await page.goto(`${b.home}/debts`);
  await b.look("debts");
  assert.match(await b.text(), /\$19,000\.00 in all/);
  await page.goto(`${b.home}/goals`);
  await b.look("goals");
  await page.goto(b.home);
  await b.look("home-after");
  await b.close();
  stepDone("a seasonal company saw its slow months coming, on a phone");

  // 3. Starting from the books.
  b = await company("Maple Street Electric", { width: 1280, height: 900 });
  await page.check("text=We are growing or hiring");
  await b.next("goals");
  await page.getByRole("button", { name: /steady|payroll|worry/i }).first().click();
  await page.getByLabel(/Why does/).first().fill("Six families count on us.");
  await b.next("books");
  const now = new Date();
  const heads = Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 12 + i, 15)).toLocaleString("en-US", { month: "short", year: "numeric", timeZone: "UTC" }));
  const line = (name, v) => `${name},${heads.map(() => v).join(",")}`;
  const csv = [`,${heads.join(",")}`, line("Income", ""), line("Service sales", "40000.00"), line("Cost of Goods Sold", ""), line("Materials", "11000.00"), line("Subcontractors", "3000.00"), line("Expenses", ""), line("Office rent", "2200.00"), line("Software", "310.50"), line("Payroll expenses", "9000.00")].join("\n");
  await page.setInputFiles("input[name=file]", { name: "pl.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await page.click("text=Load my books");
  await page.waitForSelector("text=Your books are loaded");
  await b.look("books-loaded");
  await page.click('a:text-is("Continue")');
  await page.waitForURL(/step=sales/);
  assert.equal(await page.getByLabel("Sales for the year").first().inputValue(), "480000.00");
  await b.next("crew");
  await b.next("overhead");
  assert.match(await page.locator("main").innerHTML(), /Office rent/);
  await b.next("owner");
  if (!(await page.getByLabel("Amount each time").inputValue())) await page.getByLabel("Amount each time").fill("5,000");
  await b.next("cash");
  await page.getByLabel("Cash in the bank").fill("35,000");
  await b.next("debts");
  await b.next("changes");
  await page.click("text=+ Add a change");
  await page.getByLabel(/What is changing/).fill("New electrician");
  await page.getByLabel("Amount").fill("4,500");
  await page.getByLabel("On", { exact: true }).fill(inDays(60));
  await b.next("check");
  await b.look("check");
  assert.match(await b.text(), /It works/);
  await page.click('a:text-is("Continue")');
  await b.finish();
  await page.goto(`${b.home}/setup`);
  assert.match(await b.text(), /Go through your setup again/);
  await page.click("text=Start from my current plan");
  await page.waitForSelector("text=This plan is for Maple Street Electric");
  await b.close();
  stepDone("a growing company started from its books");
  console.log("Business setup passed.");
} catch (e) {
  await page?.screenshot({ path: "e2e-failure.png", fullPage: true }).catch(() => {});
  throw e;
} finally {
  await browser.close();
}

#!/usr/bin/env node
/**
 * Rebuild the six Living Budget marketing videos and poster thumbnails
 * in the Main Street look. Uses the narration tracks in scripts/marketing-video/audio when present.
 *
 * Usage: node scripts/marketing-video/render.mjs
 */
import { chromium } from "playwright-core";
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync, copyFileSync, existsSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const OUT_DIR = join(ROOT, "apps/web/public/videos");
const WORK = "/tmp/lb-render/work";
const FONT = join(ROOT, "scripts/marketing-video/fonts/Nunito-var.ttf");
const ICON = join(ROOT, "apps/web/public/icon.svg");
const STREET = join(ROOT, "apps/web/public/street.svg");
const CHROME = process.env.CHROME_PATH || "/usr/bin/google-chrome";
const BACKUP = "/tmp/lb-render/original-videos";

const VIDEOS = [
  {
    id: "livingbudget-personal-demo",
    duration: 56.649,
    posterScene: "p-intro",
    scenes: [
      { id: "p-intro", until: 8.513 },
      { id: "p-import", until: 16.340 },
      { id: "p-checkup", until: 26.453 },
      { id: "p-decide", until: 32.288 },
      { id: "p-version", until: 41.741 },
      { id: "p-price", until: 50.003 },
      { id: "p-trial", until: 52.338 },
      { id: "p-outro", until: 56.649 },
    ],
  },
  {
    id: "livingbudget-business-demo",
    duration: 75.984,
    posterScene: "b-intro",
    scenes: [
      { id: "b-intro", until: 10.598 },
      { id: "b-setup", until: 18.954 },
      { id: "b-checkup", until: 28.775 },
      { id: "b-decide", until: 36.799 },
      { id: "b-price", until: 53.132 },
      { id: "b-werks", until: 67.639 },
      { id: "b-trial", until: 71.051 },
      { id: "b-outro", until: 75.984 },
    ],
  },
  {
    id: "snippet-1-personal-and-business",
    duration: 33.726,
    posterScene: "s1-split",
    scenes: [
      { id: "s1-split", until: 10.347 },
      { id: "s1-biz", until: 21.919 },
      { id: "s1-trial", until: 25.331 },
      { id: "s1-outro", until: 33.726 },
    ],
  },
  {
    id: "snippet-2-locked-bills",
    duration: 24.796,
    posterScene: "s2-locked",
    scenes: [
      { id: "s2-locked", until: 7.371 },
      { id: "s2-adjust", until: 18.057 },
      { id: "s2-trial", until: 20.392 },
      { id: "s2-outro", until: 24.796 },
    ],
  },
  {
    id: "snippet-3-version-history",
    duration: 19.039,
    posterScene: "s3-history",
    scenes: [
      { id: "s3-history", until: 7.285 },
      { id: "s3-v2", until: 12.414 },
      { id: "s3-trial", until: 14.749 },
      { id: "s3-outro", until: 19.039 },
    ],
  },
  {
    id: "snippet-4-you-decide",
    duration: 23.206,
    posterScene: "s4-math",
    scenes: [
      { id: "s4-math", until: 8.530 },
      { id: "s4-decide", until: 16.547 },
      { id: "s4-trial", until: 18.882 },
      { id: "s4-outro", until: 23.206 },
    ],
  },
];

function run(cmd, args) {
  const r = spawnSync(cmd, args, { stdio: "inherit" });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(" ")} failed`);
}

function css() {
  return `
@font-face { font-family: Nunito; src: url("./Nunito-var.ttf") format("truetype"); font-weight: 100 900; font-style: normal; }
* { box-sizing: border-box; }
html, body { margin: 0; width: 1920px; height: 1080px; overflow: hidden; }
body { font-family: Nunito, sans-serif; font-weight: 700; }
.slide { width: 1920px; height: 1080px; position: relative; overflow: hidden; }
.personal { background: #fff8f1; color: #3d1645; }
.business { background: #f4f7f7; color: #1e293b; }
.bar { display: flex; align-items: center; justify-content: space-between; padding: 22px 56px; min-height: 104px; }
.personal .bar { background: #0a5f5b; border-bottom: 3px solid #083f3d; color: #fff8f1; }
.business .bar { background: #0a5f5b; border-bottom: 3px solid #083f3d; color: #fff8f1; }
.brand { display: flex; align-items: center; gap: 16px; }
.brand img { width: 64px; height: 64px; border-radius: 16px; display: block; }
.brand-name { font-size: 36px; font-weight: 900; letter-spacing: -0.03em; }
.pending { font-size: 22px; font-weight: 800; padding: 8px 16px; border-radius: 999px; border: 2px solid currentColor; }
.chip { font-size: 24px; font-weight: 900; padding: 10px 18px; border-radius: 999px; }
.personal .chip { background: #fff8f1; color: #0a5f5b; }
.business .chip { background: #fff8f1; color: #0a5f5b; }
.right-label { font-size: 26px; font-weight: 800; }
.wrap { padding: 36px 64px 88px; }
.kicker { display: inline-block; font-size: 24px; font-weight: 900; letter-spacing: 0.04em; text-transform: uppercase; padding: 10px 18px; border-radius: 999px; margin-bottom: 18px; }
.personal .kicker { background: #c93426; color: #fff; }
.business .kicker { background: #0a5f5b; color: #fff8f1; }
h1 { margin: 0 0 18px; font-size: 72px; line-height: 1.05; font-weight: 900; letter-spacing: -0.035em; }
h2 { margin: 0 0 16px; font-size: 52px; line-height: 1.08; font-weight: 900; letter-spacing: -0.03em; }
.lead { font-size: 32px; line-height: 1.35; font-weight: 700; max-width: 1600px; }
.personal .lead { color: #4a2a50; }
.business .lead { color: #334155; }
.foot { position: absolute; left: 64px; right: 64px; bottom: 28px; display: flex; justify-content: space-between; font-size: 26px; font-weight: 800; z-index: 2; }
.personal .foot { color: #3d1645; }
.business .foot { color: #1e293b; }
.street { position: absolute; left: 0; right: 0; bottom: 0; width: 1920px; height: 250px; object-fit: cover; object-position: 50% 100%; }
.grid2 { display: grid; grid-template-columns: 0.92fr 1.18fr; gap: 32px; align-items: start; }
.cards { display: grid; grid-template-columns: repeat(3, 1fr); gap: 24px; margin-top: 24px; }
.card { border-radius: 22px; padding: 28px; min-height: 300px; }
.personal .card { background: #fff; border: 3px solid #3d1645; }
.business .card { background: #1e293b; color: #fff8f1; border: 3px solid #0a5f5b; }
.card h3 { margin: 0 0 12px; font-size: 36px; font-weight: 900; }
.card p { margin: 0; font-size: 28px; line-height: 1.35; font-weight: 700; }
.note { margin-top: 14px; padding: 16px 20px; border-radius: 16px; font-size: 28px; font-weight: 800; }
.personal .note { background: #fff; border-left: 10px solid #0a5f5b; }
.business .note { background: #0a5f5b; color: #fff8f1; }
.app { border-radius: 22px; overflow: hidden; background: #fff; }
.personal .app { border: 3px solid #3d1645; }
.business .app { border: 3px solid #0a5f5b; color: #1e293b; }
.app-top { display: flex; justify-content: space-between; align-items: center; padding: 16px 22px; font-size: 22px; font-weight: 800; }
.personal .app-top { background: #e7f1f0; }
.business .app-top { background: #e7f1f0; }
.tabs { display: flex; gap: 8px; }
.tab { padding: 8px 14px; border-radius: 10px; border: 2px solid #3d1645; background: #fff; }
.business .tab { border-color: #0a5f5b; }
.tab.on { background: #0a5f5b; color: #fff8f1; border-color: #0a5f5b; }
.app-body { display: grid; grid-template-columns: 280px 1fr; min-height: 460px; }
.side { border-right: 2px solid #c5d4d3; padding: 16px; }
.ver { padding: 14px; border-radius: 12px; margin-bottom: 10px; font-size: 22px; font-weight: 800; background: #fff8f1; }
.business .ver { background: #f4f7f7; }
.ver.on { background: #0a5f5b; color: #fff8f1; }
.mainp { padding: 18px 22px 22px; }
.mainp h3 { margin: 0 0 8px; font-size: 30px; }
.row { display: flex; justify-content: space-between; gap: 16px; padding: 14px 0; font-size: 28px; font-weight: 800; border-top: 2px solid #c5d4d3; }
.tag { font-size: 18px; font-weight: 900; padding: 4px 10px; border-radius: 999px; margin-left: 10px; }
.tag.lock { background: #e6f4f2; color: #0a5f5b; }
.tag.over { background: #fff8f1; color: #a3241a; border: 2px solid #a3241a; }
.tag.ok { background: #e6f4f2; color: #0a5f5b; }
.btns { display: flex; gap: 14px; padding-top: 16px; }
.btn { min-height: 64px; padding: 12px 22px; border-radius: 14px; font-size: 26px; font-weight: 900; display: inline-flex; align-items: center; }
.btn.accept { background: #c93426; color: #fff; }
.btn.outline { background: #fff; color: #3d1645; border: 3px solid #3d1645; }
.price { font-size: 56px; font-weight: 900; color: #0a5f5b; }
.business .card .price { color: #fff8f1; font-size: 48px; }
.save { display: inline-block; margin-top: 12px; background: #0a5f5b; color: #fff8f1; padding: 10px 16px; border-radius: 999px; font-size: 24px; font-weight: 900; }
.cta { display: inline-flex; align-items: center; min-height: 78px; padding: 16px 28px; border-radius: 16px; background: #c93426; color: #fff; font-size: 34px; font-weight: 900; margin: 18px 0; }
.outro { display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center; height: calc(1080px - 104px); padding: 20px 80px 220px; }
.outro h1 { font-size: 84px; }
.outro .slogan { font-size: 48px; line-height: 1.2; font-weight: 900; max-width: 1500px; }
.personal .outro .slogan { color: #0a5f5b; }
.business.outro-slide { background: #0a5f5b; color: #fff8f1; }
.business.outro-slide .bar { background: #083f3d; }
.business.outro-slide .slogan, .business.outro-slide .lead, .business.outro-slide .foot { color: #fff8f1; }
.split { display: grid; grid-template-columns: 1fr 1fr; height: 1080px; }
.split .pane { padding: 36px 40px 40px; }
.split .pane.p { background: #fff8f1; color: #3d1645; }
.split .pane.b { background: #0a5f5b; color: #fff8f1; }
.split h2 { font-size: 44px; }
.split .lead { font-size: 26px; }
.split .pane.b .lead { color: #fff8f1; }
.split .price { font-size: 40px; }
.split .pane.b .price { color: #fff8f1; }
.split .pane.p .kicker { background: #c93426; color: #fff; }
.split .pane.b .kicker { background: #fff8f1; color: #0a5f5b; }
.mini { margin-top: 22px; background: #fff; color: #1e293b; border-radius: 18px; padding: 18px 20px; }
.split .pane.p .mini { border: 3px solid #3d1645; }
.split .pane.b .mini { border: 3px solid #083f3d; }
.mini .row { font-size: 24px; }
.werks { background: #1e293b; color: #fff8f1; border-radius: 24px; padding: 36px 40px; margin-top: 24px; }
.werks p { font-size: 32px; line-height: 1.35; font-weight: 700; }
.steps { display: flex; gap: 16px; flex-wrap: wrap; margin: 8px 0 20px; }
.step { padding: 12px 18px; border-radius: 999px; font-size: 26px; font-weight: 900; background: #fff; border: 3px solid #3d1645; }
.business .step { border-color: #0a5f5b; }
.step.on { background: #0a5f5b; color: #fff8f1; border-color: #0a5f5b; }
.pills { display: flex; gap: 16px; margin: 8px 0 22px; }
.pill { padding: 16px 20px; border-radius: 16px; font-size: 26px; font-weight: 900; }
.pill.dark { background: #1e293b; color: #fff8f1; }
.pill.hot { background: #c93426; color: #fff; }
`;
}

function header(theme, chip, right) {
  return `<div class="bar">
    <div class="brand">
      <img src="./icon.svg" alt="">
      <div class="brand-name">Living Budget</div>
      <div class="pending">Patent pending</div>
      ${chip ? `<div class="chip">${chip}</div>` : ""}
    </div>
    <div class="right-label">${right}</div>
  </div>`;
}

function foot(left) {
  return `<div class="foot"><span>${left}</span><span>livingbudget.com</span></div>`;
}

function page(theme, body, extraClass = "") {
  return `<!doctype html><html><head><meta charset="utf-8"><style>${css()}</style></head>
  <body><div class="slide ${theme} ${extraClass}">${body}</div></body></html>`;
}

function personalApp(opts) {
  const version = opts.version || "Version 3";
  const total = opts.total || "$2,865.00";
  const groceries = opts.groceries || `$800.00 to $930.00`;
  const gtag = opts.gtag ?? `<span class="tag over">Over by $130.00/mo</span>`;
  const buttons = opts.buttons
    ? `<div class="btns"><div class="btn accept">Accept $930.00</div><div class="btn outline">Change</div><div class="btn outline">Decline</div></div>`
    : "";
  const intro = opts.compact
    ? ""
    : `<h3>Try a live example: a monthly checkup</h3>
        <p class="lead" style="font-size:22px;margin-bottom:8px">Groceries ran $130.00 over plan. See how Living Budget proposes an update and lets you decide.</p>`;
  return `<div class="app">
    <div class="app-top"><div class="tabs"><div class="tab on">Personal</div><div class="tab">Business</div></div><div>${version}</div></div>
    <div class="app-body">
      <div class="side">
        <div class="ver">Version 1 · Jan 1<br>Starting plan<br>$2,985.00/mo</div>
        <div class="ver ${opts.v2 ? "on" : ""}">Version 2 · Mar 14<br>Groceries adjusted<br>$3,115.00/mo</div>
        <div class="ver ${opts.v3 ? "on" : ""}">Version 3 · Jun 2<br>Car fund raised<br>$3,180.00/mo</div>
      </div>
      <div class="mainp">
        ${intro}
        <div class="row"><span>Rent <span class="tag lock">Fixed bill</span></span><span>$1,850.00</span></div>
        <div class="row"><span>Groceries ${gtag}</span><span>${groceries}</span></div>
        ${opts.car ? `<div class="row"><span>Car maintenance ${opts.carTag || ""}</span><span>${opts.car}</span></div>` : ""}
        <div class="row"><span>Utilities <span class="tag ok">On track</span></span><span>$215.00</span></div>
        <div class="row"><span>Monthly total</span><span>${total}</span></div>
        ${buttons}
      </div>
    </div>
  </div>`;
}

function businessApp(opts) {
  return `<div class="app">
    <div class="app-top"><div class="tabs"><div class="tab">Personal</div><div class="tab on">Business</div></div><div>${opts.version}</div></div>
    <div class="app-body">
      <div class="side">
        <div class="ver ${opts.v === 1 ? "on" : ""}">Version 1 · Jan 1<br>Operating baseline<br>$12,450.00/mo</div>
        <div class="ver ${opts.v === 2 ? "on" : ""}">Version 2 · Apr 6<br>Fuel rate updated<br>$12,840.00/mo</div>
        <div class="ver ${opts.v === 3 ? "on" : ""}">Version 3 · Jul 19<br>Supplier increase<br>$13,590.00/mo</div>
      </div>
      <div class="mainp">
        <h3>${opts.title}</h3>
        <p class="lead" style="font-size:22px;margin-bottom:8px">${opts.blurb}</p>
        <div class="row"><span>Shop overhead <span class="tag lock">Fixed bill</span></span><span>$4,200.00</span></div>
        <div class="row"><span>Crew fuel ${opts.fuelTag || ""}</span><span>${opts.fuel}</span></div>
        <div class="row"><span>Materials ${opts.matTag || ""}</span><span>${opts.materials}</span></div>
        <div class="row"><span>Monthly total</span><span>${opts.total}</span></div>
      </div>
    </div>
  </div>`;
}

const SCENES = {
  "p-intro": () =>
    page(
      "personal",
      `${header("personal", "Personal", "Household Budget Walkthrough")}
      <div class="wrap">
        <div class="kicker">Why static household budgets break</div>
        <h1>Stop fighting a household budget from January.</h1>
        <p class="lead">Grocery prices shift. Bills drift. A static spreadsheet stops telling the truth about your home.</p>
        <p class="lead" style="margin-top:22px">Living Budget. Built for Life.</p>
      </div>
      <img class="street" src="./street.svg" alt="">`,
    ),
  "p-import": () =>
    page(
      "personal",
      `${header("personal", "Personal", "Bring your numbers")}
      <div class="wrap">
        <div class="kicker">Start with your real spending</div>
        <h2>Import files or sync your accounts.</h2>
        <div class="cards">
          <div class="card"><h3>CSV and Excel</h3><p>Upload up to 12 months of household spreadsheet exports.</p></div>
          <div class="card"><h3>Bank files</h3><p>Import OFX, QFX, and QIF statements directly.</p></div>
          <div class="card"><h3>Bank and card sync</h3><p>Sync 2 bank or card accounts on Personal.</p></div>
        </div>
      </div>
      ${foot("Start from what you really spend.")}`,
    ),
  "p-checkup": () =>
    page(
      "personal",
      `${header("personal", "Personal", "Monthly Checkup")}
      <div class="wrap grid2">
        <div>
          <div class="kicker">Monthly checkup</div>
          <h2>Spot drift with the exact math.</h2>
          <div class="note">Groceries ran $130.00/mo over plan</div>
          <div class="note">Proposed update: $800.00 to $930.00</div>
          <div class="note">Rent stays untouched at $1,850.00</div>
        </div>
        ${personalApp({ buttons: true })}
      </div>
      ${foot("Nothing changes without your OK.")}`,
    ),
  "p-decide": () =>
    page(
      "personal",
      `${header("personal", "Personal", "You Decide")}
      <div class="wrap grid2">
        <div>
          <div class="kicker">You decide</div>
          <h2>Nothing changes without your OK.</h2>
          <div class="note">Accept $930.00 to adopt the new average</div>
          <div class="note">Change to type your own number</div>
          <div class="note">Decline to keep $800.00</div>
        </div>
        ${personalApp({ buttons: true })}
      </div>
      ${foot("Accept, Change, or Decline.")}`,
    ),
  "p-version": () =>
    page(
      "personal",
      `${header("personal", "Personal", "Dated Version History")}
      <div class="wrap grid2">
        <div>
          <div class="kicker">Dated version history</div>
          <h2>New version saved. Rent stays locked.</h2>
          <div class="note">Version 2 saved. Earlier versions stay intact</div>
          <div class="note">Groceries updated to $930.00</div>
          <div class="note">Rent locked at $1,850.00. Utilities $215.00</div>
        </div>
        ${personalApp({
          version: "Version 2",
          v2: true,
          total: "$3,115.00",
          groceries: "$930.00",
          gtag: `<span class="tag ok">Updated</span>`,
          car: "$120.00",
        })}
      </div>
      ${foot("Earlier months stay measured against their version.")}`,
    ),
  "p-price": () =>
    page(
      "personal",
      `${header("personal", "Personal", "Personal Plan")}
      <div class="wrap grid2">
        <div>
          <div class="kicker">Personal plan</div>
          <h2>Personal Plan</h2>
          <div class="price">$4.99/mo or $48.00/yr</div>
          <p class="lead" style="margin-top:16px">2 linked bank or card accounts included. +$1.00/mo per extra account.</p>
          <div class="save">Save $11.88 when paying for the year</div>
        </div>
        ${personalApp({ compact: true, version: "Version 3", v3: true, total: "$3,180.00", groceries: "$930.00", gtag: `<span class="tag ok">Updated</span>`, car: "$185.00", carTag: `<span class="tag ok">Updated</span>` })}
      </div>
      ${foot("Personal pricing stays simple.")}`,
    ),
  "p-trial": () =>
    page(
      "personal",
      `${header("personal", "Personal", "livingbudget.com")}
      <div class="wrap">
        <div class="kicker">Also available for business budgets</div>
        <h1>Start free at livingbudget.com</h1>
        <div class="cta">Start free</div>
        <p class="lead">No card needed. Upgrade anytime.</p>
      </div>
      <img class="street" src="./street.svg" alt="">`,
    ),
  "p-outro": () =>
    page(
      "personal",
      `${header("personal", "Personal", "livingbudget.com")}
      <div class="outro">
        <h1>Living Budget.</h1>
        <p class="slogan">Because your budget should keep up with real life.</p>
        <p class="lead" style="margin-top:28px">livingbudget.com</p>
      </div>
      <img class="street" src="./street.svg" alt="">`,
    ),

  "b-intro": () =>
    page(
      "business",
      `${header("business", "Business", "Business Budget Walkthrough")}
      <div class="wrap">
        <div class="kicker">Why static company budgets fall behind</div>
        <h1>Your annual company budget falls out of date.</h1>
        <p class="lead">Fuel, materials, and supplier costs move. A static plan written in January stops matching your books.</p>
        <div class="cards">
          <div class="card"><h3>Fuel</h3><p>Crew fuel moves when routes and prices change.</p></div>
          <div class="card"><h3>Materials</h3><p>Supplier prices can jump after the January plan.</p></div>
          <div class="card"><h3>Overhead</h3><p>Shop overhead stays locked while operating costs move.</p></div>
        </div>
      </div>
      ${foot("An operating budget that updates itself, with your OK.")}`,
    ),
  "b-setup": () =>
    page(
      "business",
      `${header("business", "Business", "Get Started")}
      <div class="wrap">
        <div class="kicker">Get started</div>
        <h2>Start from your real numbers.</h2>
        <p class="lead">12-month ledger import or guided business setup.</p>
        <div style="margin-top:22px">${businessApp({
          v: 1,
          version: "Version 1",
          title: "Version 1 · Jan 1",
          blurb: "Annual operating plan built from 12 months of ledger history.",
          fuel: "$1,850.00",
          materials: "$6,400.00",
          total: "$12,450.00/mo",
        })}</div>
      </div>`,
    ),
  "b-checkup": () =>
    page(
      "business",
      `${header("business", "Business", "Living Checkup")}
      <div class="wrap">
        <div class="kicker">Living checkup</div>
        <h2>Sales and overhead, checked against your books.</h2>
        <div class="pills"><div class="pill dark">Shop overhead locked $4,200.00</div><div class="pill hot">Crew fuel +$390.00 to $2,240.00</div></div>
        ${businessApp({
          v: 2,
          version: "Version 2",
          title: "Version 2 · Apr 6",
          blurb: "Diesel and route expansion moved 90-day crew fuel to $2,240.00/mo.",
          fuel: "$2,240.00",
          fuelTag: `<span class="tag ok">Updated</span>`,
          materials: "$6,400.00",
          total: "$12,840.00/mo",
        })}
      </div>`,
    ),
  "b-decide": () =>
    page(
      "business",
      `${header("business", "Business", "You Decide")}
      <div class="wrap">
        <div class="kicker">You decide</div>
        <h2>You decide. Every update saves a dated version.</h2>
        <p class="lead">Accept. Change. Decline.</p>
        <div class="steps"><div class="step">Version 1</div><div class="step">Version 2</div><div class="step on">Version 3</div></div>
        ${businessApp({
          v: 3,
          version: "Version 3",
          title: "Version 3 · Jul 19",
          blurb: "Materials raised to $7,150.00 after supplier price hikes crossed the threshold.",
          fuel: "$2,240.00",
          materials: "$7,150.00",
          matTag: `<span class="tag ok">Updated</span>`,
          total: "$13,590.00/mo",
        })}
      </div>`,
    ),
  "b-price": () =>
    page(
      "business",
      `${header("business", "Business", "Business Plans")}
      <div class="wrap">
        <div class="kicker">Business plans</div>
        <h2>Business plans for one company or many.</h2>
        <div class="cards" style="grid-template-columns: 1fr 1fr;">
          <div class="card"><h3>Business Single Entity</h3><p class="price">$29.00/mo</p><p>or $278.00/yr</p><p style="margin-top:16px">One operating company with its own living budget.</p><div class="save">Save $70.00 when paying for the year</div></div>
          <div class="card"><h3>Business Multi-Entity</h3><p class="price">$59.00/mo</p><p>or $566.00/yr</p><p style="margin-top:16px">Separate living budgets per entity. Consolidated oversight without mixing books.</p><div class="save">Save $142.00 when paying for the year</div></div>
        </div>
      </div>
      ${foot("Divisions and entities stay on their own books.")}`,
    ),
  "b-werks": () =>
    page(
      "business",
      `${header("business", "Business", "Included with Werks For You")}
      <div class="wrap">
        <div class="kicker">Included free with Werks For You</div>
        <h2>Living Budget for Business comes free with Werks For You</h2>
        <p class="lead">werksforyou.com</p>
        <div class="werks">
          <p>Run your whole business in one place: estimates, jobs, scheduling, invoicing, payments, payroll, and books.</p>
          <p style="margin-top:16px">Built by an owner who runs one.</p>
        </div>
      </div>
      ${foot("Living Budget for Business is included free.")}`,
    ),
  "b-trial": () =>
    page(
      "business",
      `${header("business", "Business", "livingbudget.com")}
      <div class="wrap">
        <div class="kicker">Also available for personal budgets</div>
        <h1>Start your 30-day free trial at livingbudget.com</h1>
        <div class="cta">Start your 30-day free trial</div>
        <p class="lead">Card on file. Rolls into your chosen plan after 30 days. Cancel anytime.</p>
      </div>
      ${foot("Patent pending.")}`,
    ),
  "b-outro": () =>
    page(
      "business",
      `${header("business", "Business", "livingbudget.com")}
      <div class="outro">
        <h1>Living Budget.</h1>
        <p class="slogan">Your costs change. Your budget should too.</p>
        <p class="lead" style="margin-top:28px">livingbudget.com</p>
      </div>`,
      "outro-slide",
    ),

  "s1-split": () =>
    page(
      "personal",
      `<div class="split">
        <div class="pane p">
          <div class="brand" style="margin-bottom:18px"><img src="./icon.svg" alt=""><div class="brand-name">Living Budget</div><div class="pending">Patent pending</div></div>
          <div class="kicker">Personal mode</div>
          <h2>Warm household checkup.</h2>
          <p class="lead">Rent stays locked at $1,850.00. Groceries can update from $800.00 to $930.00.</p>
          <div class="price" style="margin-top:16px">$4.99/mo or $48.00/yr</div>
          <div class="mini">
            <div class="row"><span>Rent <span class="tag lock">Fixed bill</span></span><span>$1,850.00</span></div>
            <div class="row"><span>Groceries <span class="tag over">Over by $130.00/mo</span></span><span>$930.00</span></div>
            <div class="row"><span>Utilities</span><span>$215.00</span></div>
          </div>
        </div>
        <div class="pane b">
          <div class="brand" style="margin-bottom:18px"><img src="./icon.svg" alt=""><div class="brand-name">Living Budget</div><div class="pending">Patent pending</div></div>
          <div class="kicker">Business mode</div>
          <h2>Crisp operating checkup.</h2>
          <p class="lead">Shop overhead stays locked at $4,200.00 while fuel and materials move.</p>
          <div class="price" style="margin-top:16px">$29.00/mo or $59.00/mo</div>
          <div class="mini">
            <div class="row"><span>Shop overhead <span class="tag lock">Fixed bill</span></span><span>$4,200.00</span></div>
            <div class="row"><span>Crew fuel <span class="tag ok">Updated</span></span><span>$2,240.00</span></div>
            <div class="row"><span>Materials</span><span>$6,400.00</span></div>
          </div>
        </div>
      </div>`,
    ),
  "s1-biz": () =>
    page(
      "business",
      `${header("business", "Business", "Business Mode")}
      <div class="wrap">
        <div class="kicker">Single or Multi-Entity</div>
        <h2>Built for growing companies.</h2>
        <div class="cards" style="grid-template-columns: 1fr 1fr;">
          <div class="card"><h3>Single Entity</h3><p class="price">$29.00/mo</p><p>or $278.00/yr</p></div>
          <div class="card"><h3>Multi-Entity</h3><p class="price">$59.00/mo</p><p>or $566.00/yr</p></div>
        </div>
      </div>
      ${foot("One system for home and business.")}`,
    ),
  "s1-trial": () =>
    page(
      "personal",
      `${header("personal", "", "livingbudget.com")}
      <div class="wrap">
        <div class="kicker">Personal and Business plans</div>
        <h1>Start your 30-day free trial at livingbudget.com</h1>
        <div class="cta">Start your 30-day free trial</div>
        <p class="lead">Card on file. Rolls into your chosen paid plan after 30 days. Cancel anytime.</p>
      </div>
      ${foot("Patent pending.")}`,
    ),
  "s1-outro": () =>
    page(
      "personal",
      `<div class="split">
        <div class="pane p" style="display:flex;flex-direction:column;justify-content:center">
          <div class="brand" style="margin-bottom:24px"><img src="./icon.svg" alt=""><div class="brand-name">Living Budget</div></div>
          <h2>Living Budget.</h2>
          <p class="lead">Because your budget should keep up with real life.</p>
        </div>
        <div class="pane b" style="display:flex;flex-direction:column;justify-content:center">
          <div class="brand" style="margin-bottom:24px"><img src="./icon.svg" alt=""><div class="brand-name">Living Budget</div></div>
          <h2>Living Budget.</h2>
          <p class="lead">Your costs change. Your budget should too.</p>
        </div>
      </div>`,
    ),

  "s2-locked": () =>
    page(
      "personal",
      `${header("personal", "", "Locked Fixed Bills")}
      <div class="wrap grid2">
        <div>
          <div class="kicker">Fixed bills protected</div>
          <h2>Fixed bills stay locked.</h2>
          <div class="note">Rent stays locked at $1,850.00</div>
          <div class="note">Mortgage, leases, and fixed notes never drift</div>
        </div>
        ${personalApp({ buttons: true })}
      </div>
      ${foot("Fixed bills stay untouched.")}`,
    ),
  "s2-adjust": () =>
    page(
      "personal",
      `${header("personal", "", "Locked Fixed Bills")}
      <div class="wrap grid2">
        <div>
          <div class="kicker">Variable categories adjust</div>
          <h2>Only flexible spending updates.</h2>
          <div class="note">Groceries adjusts: $800.00 to $930.00</div>
          <div class="note">Rent stays untouched at $1,850.00</div>
        </div>
        ${personalApp({
          version: "Version 2",
          v2: true,
          total: "$3,115.00",
          groceries: "$930.00",
          gtag: `<span class="tag ok">Updated</span>`,
          car: "$120.00",
        })}
      </div>
      ${foot("Only flexible categories propose an update.")}`,
    ),
  "s2-trial": () =>
    page(
      "personal",
      `${header("personal", "", "livingbudget.com")}
      <div class="wrap">
        <div class="kicker">Fixed bills stay locked</div>
        <h1>Start free at livingbudget.com</h1>
        <div class="cta">Start free</div>
        <p class="lead">No card needed. Upgrade anytime.</p>
      </div>
      ${foot("Patent pending.")}`,
    ),
  "s2-outro": () => SCENES["p-outro"](),

  "s3-history": () =>
    page(
      "personal",
      `${header("personal", "", "Dated Version History")}
      <div class="wrap">
        <div class="kicker">Clean audit trail</div>
        <h2>Never overwrite your budget history.</h2>
        <div class="steps"><div class="step on">Version 1 (Jan 1)</div><div class="step">Version 2 (Mar 14)</div><div class="step">Version 3 (Jun 2)</div><div class="step">Version 4</div></div>
        ${personalApp({ version: "Version 1", total: "$2,985.00", groceries: "$800.00", gtag: "", car: "$120.00" })}
      </div>`,
    ),
  "s3-v2": () =>
    page(
      "personal",
      `${header("personal", "", "Dated Version History")}
      <div class="wrap">
        <div class="kicker">Dated versions</div>
        <h2>Every accepted update stamps a new version.</h2>
        <div class="steps"><div class="step">Version 1</div><div class="step on">Version 2 (Mar 14)</div><div class="step">Version 3</div><div class="step">Version 4</div></div>
        ${personalApp({
          version: "Version 2",
          v2: true,
          total: "$3,115.00",
          groceries: "$930.00",
          gtag: `<span class="tag ok">Updated</span>`,
          car: "$120.00",
        })}
      </div>`,
    ),
  "s3-trial": () =>
    page(
      "personal",
      `${header("personal", "", "livingbudget.com")}
      <div class="wrap">
        <div class="kicker">Complete audit trail</div>
        <h1>Start free at livingbudget.com</h1>
        <div class="cta">Start free</div>
        <p class="lead">No card needed. Upgrade anytime.</p>
      </div>
      ${foot("Patent pending.")}`,
    ),
  "s3-outro": () => SCENES["p-outro"](),

  "s4-math": () =>
    page(
      "personal",
      `${header("personal", "", "You Stay In Control")}
      <div class="wrap grid2">
        <div>
          <div class="kicker">Proposed update</div>
          <h2>Clear math. Zero surprises.</h2>
          <div class="note">Groceries averaged $930.00/mo over 3 months</div>
          <div class="note">Up $130.00/mo from your $800.00 plan</div>
        </div>
        ${personalApp({ buttons: true })}
      </div>
      ${foot("The exact math stays attached.")}`,
    ),
  "s4-decide": () =>
    page(
      "personal",
      `${header("personal", "", "You Stay In Control")}
      <div class="wrap">
        <div class="kicker">You decide</div>
        <h2>Nothing changes until you click.</h2>
        <p class="lead">Accept $930.00. Change to your own number. Decline.</p>
        <div class="cards" style="grid-template-columns: 1fr 1fr;">
          <div class="card"><h3>Change</h3><p>Type your own amount, then save it.</p></div>
          <div class="card"><h3>Decline</h3><p>Keep $800.00. Living Budget remembers your choice.</p></div>
        </div>
      </div>
      ${foot("You decide every change.")}`,
    ),
  "s4-trial": () =>
    page(
      "personal",
      `${header("personal", "", "livingbudget.com")}
      <div class="wrap">
        <div class="kicker">You decide every change</div>
        <h1>Start free at livingbudget.com</h1>
        <div class="cta">Start free</div>
        <p class="lead">No card needed. Upgrade anytime.</p>
      </div>
      ${foot("Patent pending.")}`,
    ),
  "s4-outro": () => SCENES["p-outro"](),
};

async function renderScenes(page) {
  const ids = new Set(VIDEOS.flatMap((v) => v.scenes.map((s) => s.id)));
  for (const id of ids) {
    const htmlPath = join(WORK, `${id}.html`);
    const pngPath = join(WORK, `${id}.png`);
    writeFileSync(htmlPath, SCENES[id]());
    await page.goto("file://" + htmlPath, { waitUntil: "networkidle" });
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all(
        [...document.images].map((img) =>
          img.complete ? Promise.resolve() : new Promise((resolve) => {
            img.onload = img.onerror = resolve;
          }),
        ),
      );
    });
    const ready = await page.evaluate(() => document.fonts.check("900 72px Nunito"));
    if (!ready) throw new Error("Nunito did not load for " + id);
    const clipped = await page.evaluate(() =>
      [...document.querySelectorAll("h1,h2,h3,p,span,.row,.btn,.note,.kicker,.price,.save,.cta,.foot,.slogan,.lead,.card")]
        .map((el) => {
          const r = el.getBoundingClientRect();
          return r.height > 0 && r.bottom > 1081 ? `${el.tagName}:${(el.textContent || "").trim().slice(0, 40)}:${Math.round(r.bottom)}` : "";
        })
        .filter(Boolean),
    );
    if (clipped.length) throw new Error("Scene content clips below 1080px: " + id + " " + clipped.join(" | "));
    await page.screenshot({ path: pngPath, type: "png" });
    console.log("rendered", id);
  }
}

function encodeVideo(video) {
  const audio = join(WORK, `${video.id}.m4a`);
  // Narration rebuilt December 26, 2026 (same Ava voice, 9% faster). Falls back to the shipped track.
  const newAudio = join(ROOT, "scripts/marketing-video/audio", `${video.id}.m4a`);
  if (existsSync(newAudio)) copyFileSync(newAudio, audio);
  else {
    const srcMp4 = join(BACKUP, `${video.id}.mp4`);
    run("ffmpeg", ["-y", "-v", "error", "-i", srcMp4, "-vn", "-c:a", "copy", audio]);
  }

  const concat = [];
  let prev = 0;
  for (const scene of video.scenes) {
    const dur = Math.max(0.2, scene.until - prev);
    const clip = join(WORK, `${video.id}-${scene.id}.mp4`);
    run("ffmpeg", [
      "-y", "-v", "error",
      "-loop", "1", "-i", join(WORK, `${scene.id}.png`),
      "-t", dur.toFixed(3),
      "-r", "30",
      "-c:v", "libx264", "-pix_fmt", "yuv420p", "-tune", "stillimage", "-crf", "20",
      clip,
    ]);
    concat.push(`file '${clip}'`);
    prev = scene.until;
  }
  const list = join(WORK, `${video.id}.txt`);
  writeFileSync(list, concat.join("\n") + "\n");
  const silent = join(WORK, `${video.id}-silent.mp4`);
  run("ffmpeg", ["-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", list, "-c", "copy", silent]);
  const out = join(WORK, `${video.id}.mp4`);
  run("ffmpeg", [
    "-y", "-v", "error",
    "-i", silent, "-i", audio,
    "-c:v", "copy", "-c:a", "copy",
    "-shortest", "-movflags", "+faststart",
    out,
  ]);
  copyFileSync(out, join(OUT_DIR, `${video.id}.mp4`));
  run("ffmpeg", [
    "-y", "-v", "error",
    "-i", join(WORK, `${video.posterScene}.png`),
    "-q:v", "3",
    join(OUT_DIR, `${video.id}-poster.jpg`),
  ]);
  console.log("encoded", video.id);
}

async function main() {
  if (!existsSync(FONT)) throw new Error("Nunito font missing: " + FONT);
  rmSync(WORK, { recursive: true, force: true });
  mkdirSync(WORK, { recursive: true });
  mkdirSync(BACKUP, { recursive: true });
  copyFileSync(FONT, join(WORK, "Nunito-var.ttf"));
  copyFileSync(ICON, join(WORK, "icon.svg"));
  copyFileSync(STREET, join(WORK, "street.svg"));
  for (const video of VIDEOS) {
    const src = join(OUT_DIR, `${video.id}.mp4`);
    const bak = join(BACKUP, `${video.id}.mp4`);
    if (!existsSync(bak)) copyFileSync(src, bak);
  }
  const browser = await chromium.launch({
    executablePath: CHROME,
    args: ["--no-sandbox", "--disable-gpu", "--font-render-hinting=none", "--allow-file-access-from-files"],
  });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  try {
    await renderScenes(page);
  } finally {
    await browser.close();
  }
  const only = process.argv.slice(2);
  for (const video of VIDEOS) {
    if (video.id === "livingbudget-personal-demo") continue;
    if (only.length && !only.includes(video.id)) continue;
    encodeVideo(video);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

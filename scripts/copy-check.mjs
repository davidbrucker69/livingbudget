#!/usr/bin/env node
// Public copy guard (spec §1.4): the only patent wording allowed in anything
// user-facing is "Patent pending" (German pages: "Patent angemeldet"). Fails on registered/trademark symbols, other
// patent wording, and anything shaped like a patent application serial number.
// The real numbers are deliberately not listed here; the pattern catches them.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, extname } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
const SCAN_DIRS = ["apps", "packages", "plugins", "docs"];
const SKIP_DIRS = new Set(["node_modules", "dist", ".next", "coverage", ".turbo"]);
const TEXT_EXT = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".json", ".md", ".mdx", ".html", ".css", ".php", ".txt", ".yml", ".yaml", ".sql", ".po", ".pot"]);

const RULES = [
  { name: "registered symbol", re: /\u00AE|&reg;|\(R\)/g },
  { name: "trademark symbol", re: /\u2122|&trade;|\(TM\)/gi },
  { name: "\"patented\"", re: /\bpatented\b/gi },
  { name: "patent wording other than \"Patent pending\"", re: /\bpatent(?!\s+(?:pending|angemeldet)\b)(?:s|ed)?\b/gi },
  { name: "patent application serial number", re: /(?<![\d.,])\d{2}\s?\/\s?\d{3},?\d{3}(?![\d,.])/g },
];

function* walk(dir) {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return;
  }
  for (const e of entries) {
    if (SKIP_DIRS.has(e)) continue;
    const p = join(dir, e);
    const s = statSync(p);
    if (s.isDirectory()) yield* walk(p);
    else if (TEXT_EXT.has(extname(e))) yield p;
  }
}

const problems = [];
for (const d of SCAN_DIRS) {
  for (const file of walk(join(ROOT, d))) {
    const lines = readFileSync(file, "utf8").split("\n");
    lines.forEach((line, i) => {
      for (const r of RULES) {
        r.re.lastIndex = 0;
        if (r.re.test(line)) problems.push(`${relative(ROOT, file)}:${i + 1}: ${r.name}`);
      }
    });
  }
}

if (problems.length) {
  console.error("Public copy check failed. Only \"Patent pending\" is allowed.\n" + problems.join("\n"));
  process.exit(1);
}
console.log("Public copy check passed.");

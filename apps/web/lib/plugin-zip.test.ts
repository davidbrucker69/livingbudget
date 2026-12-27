import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { pluginVersion, pluginZip } from "./plugin-zip";

const DIR = "plugins/wordpress/living-budget";
const read = (f: string) => readFileSync(join(DIR, f), "utf8");

describe("WordPress plugin package", () => {
  it("makes a sound zip with one living-budget folder, the same every time", () => {
    const zip = pluginZip(DIR);
    expect(pluginZip(DIR).equals(zip)).toBe(true);
    const tmp = mkdtempSync(join(tmpdir(), "lbwp-"));
    writeFileSync(join(tmp, "p.zip"), zip);
    expect(execFileSync("unzip", ["-t", join(tmp, "p.zip")], { encoding: "utf8" })).toContain("No errors detected");
    execFileSync("unzip", ["-q", join(tmp, "p.zip"), "-d", tmp]);
    execFileSync("diff", ["-r", DIR, join(tmp, "living-budget")]);
  });

  it("states one version everywhere", () => {
    const v = pluginVersion(DIR);
    expect(read("readme.txt")).toContain(`Stable tag: ${v}\n`);
    expect(read("readme.txt")).toContain(`= ${v} =`);
    expect(read("living-budget.php")).toContain(`define( 'LBWP_VERSION', '${v}' );`);
    expect(read("blocks/budget/index.asset.php")).toContain(`'${v}'`);
  });

  it("keeps to WordPress.org's readme limits and our copy rules", () => {
    const readme = read("readme.txt");
    const short = readme.split("\n\n")[1]!.trim();
    expect(short.length).toBeLessThanOrEqual(150);
    expect(/^Tags: (.*)$/m.exec(readme)![1]!.split(",").length).toBeLessThanOrEqual(5);
    expect(readme).toContain("== External services ==");
    for (const f of ["readme.txt", "living-budget.php", "includes/class-lbwp-admin.php", "includes/class-lbwp-widget.php"]) {
      expect(read(f), f).not.toMatch(/[\u2013\u2014]|Werks/);
    }
  });
  it("gives the plugin its own page, different from the author's", () => {
    const php = read("living-budget.php");
    expect(php).toMatch(/^ \* Plugin URI:\s+https:\/\/livingbudget\.com\/wordpress$/m);
    expect(php).toMatch(/^ \* Author URI:\s+https:\/\/livingbudget\.com$/m);
  });
});

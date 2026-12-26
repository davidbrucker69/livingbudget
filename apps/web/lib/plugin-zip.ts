import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { crc32, deflateRawSync } from "node:zlib";

// The WordPress plugin as the zip people upload to WordPress, made from plugins/wordpress at
// build time so the download always matches the code. The same files give the same zip.

export const PLUGIN_SLUG = "living-budget";

function* files(dir: string, under = ""): Generator<string> {
  const entries = readdirSync(join(dir, under), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1));
  for (const e of entries) {
    if (e.name.startsWith(".")) continue;
    const p = under ? `${under}/${e.name}` : e.name;
    if (e.isDirectory()) yield* files(dir, p);
    else yield p;
  }
}

/** A fixed date in every entry (January 1, 2027), so a rebuild changes nothing. */
const DOS_DATE = ((2027 - 1980) << 9) | (1 << 5) | 1;

export function pluginZip(dir: string): Buffer {
  const body: Buffer[] = [];
  const index: Buffer[] = [];
  let at = 0;
  for (const path of files(dir)) {
    const data = readFileSync(join(dir, path));
    const packed = deflateRawSync(data, { level: 9 });
    const name = Buffer.from(`${PLUGIN_SLUG}/${path}`);
    // The fields the entry and the index share: version, flags (UTF-8 names), deflate, date, sizes.
    const shared = Buffer.alloc(26);
    shared.writeUInt16LE(20, 0);
    shared.writeUInt16LE(0x0800, 2);
    shared.writeUInt16LE(8, 4);
    shared.writeUInt16LE(DOS_DATE, 8);
    shared.writeUInt32LE(crc32(data), 10);
    shared.writeUInt32LE(packed.length, 14);
    shared.writeUInt32LE(data.length, 18);
    shared.writeUInt16LE(name.length, 22);
    body.push(Buffer.from("PK\x03\x04", "latin1"), shared, name, packed);
    const rest = Buffer.alloc(14);
    rest.writeUInt32LE((0o100644 << 16) >>> 0, 6);
    rest.writeUInt32LE(at, 10);
    // Made by Unix, so the file permissions above are kept.
    index.push(Buffer.from("PK\x01\x02\x14\x03", "latin1"), shared, rest, name);
    at += 30 + name.length + packed.length;
  }
  const count = index.length / 4;
  const list = Buffer.concat(index);
  const end = Buffer.alloc(22);
  end.write("PK\x05\x06", 0, "latin1");
  end.writeUInt16LE(count, 8);
  end.writeUInt16LE(count, 10);
  end.writeUInt32LE(list.length, 12);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...body, list, end]);
}

/** The version in the plugin's header. */
export function pluginVersion(dir: string): string {
  const v = /^ \* Version:\s+(\S+)$/m.exec(readFileSync(join(dir, `${PLUGIN_SLUG}.php`), "utf8"))?.[1];
  if (!v) throw new Error("The plugin has no version");
  return v;
}

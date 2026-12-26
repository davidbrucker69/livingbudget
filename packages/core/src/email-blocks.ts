import { escapeHtml, EMAIL_LOGO_HTML } from "@livingbudget/connectors/src/mail.js";

// The words of a campaign email as a list of blocks, and how they turn into HTML and plain
// text. Pure and free of server code, so the editor's preview in the browser and the email
// that goes out are made by the same function.

/** The business mailing address that US law requires in marketing email. */
export const MAILING_ADDRESS = "Living Budget, 15720 S Keeler St, Suite 100, Olathe, KS 66062";
export const DEFAULT_WHY = "You are getting this because you have a Living Budget account or joined our news list.";

export type Block =
  | { t: "heading"; text: string }
  | { t: "text"; text: string }
  | { t: "list"; ordered: boolean; items: string[] }
  | { t: "button"; label: string; url: string }
  | { t: "image"; src: string; alt: string; url: string }
  | { t: "divider" };

export interface EmailWords {
  subject: string;
  subjectB: string;
  preview: string;
  blocks: Block[];
  /** Why the person gets it; empty means DEFAULT_WHY. */
  why: string;
}

const MAX_BLOCKS = 60;
const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\r\n?/g, "\n").slice(0, max) : "");
/** Subjects, names and labels sit on one line. */
export const oneLine = (v: unknown, max: number) => str(v, max * 2).replace(/\s+/g, " ").trim().slice(0, max);

/** Keep only known blocks and fields from saved or submitted data. */
export function cleanBlocks(raw: unknown): Block[] {
  if (!Array.isArray(raw)) return [];
  const out: Block[] = [];
  for (const b of raw.slice(0, MAX_BLOCKS) as Record<string, unknown>[]) {
    switch (b?.t) {
      case "heading":
        out.push({ t: "heading", text: oneLine(b.text, 200) });
        break;
      case "text":
        out.push({ t: "text", text: str(b.text, 5000) });
        break;
      case "list":
        out.push({ t: "list", ordered: b.ordered === true, items: (Array.isArray(b.items) ? b.items : []).slice(0, 30).map((i) => oneLine(i, 1000)).filter(Boolean) });
        break;
      case "button":
        out.push({ t: "button", label: oneLine(b.label, 80), url: oneLine(b.url, 1000) });
        break;
      case "image":
        out.push({ t: "image", src: oneLine(b.src, 1000), alt: oneLine(b.alt, 200), url: oneLine(b.url, 1000) });
        break;
      case "divider":
        out.push({ t: "divider" });
        break;
    }
  }
  return out;
}

/** A link as a full https address: a path on the site ("/app") or an https address. Null when it is neither. */
export function fullUrl(url: string, appUrl: string): string | null {
  const base = appUrl.replace(/\/$/, "");
  if (/^\/(?!\/)[^\s\\]*$/.test(url)) return `${base}${url}`;
  try {
    const u = new URL(url);
    return u.protocol === "https:" && !u.username ? u.href : null;
  } catch {
    return null;
  }
}

/** Put the first name in. With no name, "Hi {first name}," becomes "Hi,". */
export function mergeName(s: string, name: string | null): string {
  const first = (name ?? "").trim().split(/\s+/)[0]!.slice(0, 40);
  return first ? s.replace(/\{first name\}/gi, () => first) : s.replace(/ ?\{first name\}/gi, "");
}

const LINK = /\[([^\]\n]+)\]\(([^)\s]+)\)/g;

export interface RenderOptions {
  appUrl: string;
  name: string | null;
  unsubscribeUrl: string;
  /** Turns a link into its counted address. Left out for previews and tests. */
  track?: (url: string) => string;
  /** The address of the picture that counts opens. */
  openUrl?: string;
}

const INK = "#3d1645";
const MUTED = "#6a5069";

export function renderEmail(w: EmailWords, o: RenderOptions): { html: string; text: string } {
  const link = (url: string) => {
    const full = fullUrl(url, o.appUrl);
    return full ? (o.track ? o.track(full) : full) : null;
  };
  const merge = (s: string) => mergeName(s, o.name);
  // **bold** and [words](link), after everything else is escaped.
  const inline = (s: string) => {
    let out = "";
    let at = 0;
    const plain = (x: string) => escapeHtml(merge(x)).replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>").replace(/\n/g, "<br>");
    for (const m of s.matchAll(LINK)) {
      const href = link(m[2]!);
      out += plain(s.slice(at, m.index)) + (href ? `<a href="${escapeHtml(href)}" style="color:#0a5f5b">${plain(m[1]!)}</a>` : plain(m[1]!));
      at = m.index + m[0].length;
    }
    return out + plain(s.slice(at));
  };
  const flat = (s: string) => merge(s.replace(LINK, (_, words: string, url: string) => `${words} (${fullUrl(url, o.appUrl) ?? url})`).replace(/\*\*([^*\n]+)\*\*/g, "$1"));

  const html: string[] = [];
  const text: string[] = [];
  for (const b of w.blocks) {
    if (b.t === "heading") {
      if (!b.text) continue;
      html.push(`<h2 style="font-size:22px;line-height:1.3;margin:24px 0 12px;color:${INK}">${inline(b.text)}</h2>`);
      text.push(flat(b.text));
    } else if (b.t === "text") {
      for (const p of b.text.split(/\n{2,}/).map((x) => x.trim()).filter(Boolean)) {
        html.push(`<p style="margin:0 0 16px">${inline(p)}</p>`);
        text.push(flat(p));
      }
    } else if (b.t === "list") {
      if (!b.items.length) continue;
      const tag = b.ordered ? "ol" : "ul";
      html.push(`<${tag} style="margin:0 0 16px;padding-left:24px">${b.items.map((i) => `<li style="margin-bottom:8px">${inline(i)}</li>`).join("")}</${tag}>`);
      text.push(b.items.map((i, n) => `${b.ordered ? `${n + 1}.` : "-"} ${flat(i)}`).join("\n"));
    } else if (b.t === "button") {
      const href = link(b.url);
      if (!href || !b.label) continue;
      html.push(
        `<p style="margin:24px 0"><a href="${escapeHtml(href)}" style="display:inline-block;background:#c93426;color:#ffffff;font-size:18px;font-weight:600;line-height:24px;padding:12px 24px;border-radius:8px;text-decoration:none">${escapeHtml(merge(b.label))}</a></p>`,
      );
      text.push(`${merge(b.label)}: ${fullUrl(b.url, o.appUrl)}`);
    } else if (b.t === "image") {
      const src = fullUrl(b.src, o.appUrl);
      if (!src) continue;
      const img = `<img src="${escapeHtml(src)}" alt="${escapeHtml(b.alt)}" width="560" style="display:block;width:100%;max-width:560px;height:auto;border:0;border-radius:8px">`;
      const href = b.url ? link(b.url) : null;
      html.push(`<p style="margin:0 0 16px">${href ? `<a href="${escapeHtml(href)}">${img}</a>` : img}</p>`);
      if (b.alt) text.push(href ? `${b.alt}: ${fullUrl(b.url, o.appUrl)}` : b.alt);
    } else {
      html.push(`<hr style="border:0;border-top:1px solid #c5d4d3;margin:24px 0">`);
      text.push("----------");
    }
  }
  const why = w.why || DEFAULT_WHY;
  text.push(`${why}\nUnsubscribe from news emails: ${o.unsubscribeUrl}\nPatent pending. ${MAILING_ADDRESS}`);
  return {
    text: text.join("\n\n"),
    html: [
      w.preview ? `<div style="display:none;max-height:0;overflow:hidden">${escapeHtml(merge(w.preview))}</div>` : "",
      `<div style="font-family:system-ui,-apple-system,'Segoe UI',sans-serif;font-size:16px;line-height:1.6;color:${INK};max-width:560px;margin:0 auto">`,
      EMAIL_LOGO_HTML,
      ...html,
      `<p style="color:${MUTED};font-size:14px;margin:32px 0 0">${escapeHtml(why)} <a href="${escapeHtml(o.unsubscribeUrl)}" style="color:${MUTED}">Unsubscribe from news emails</a><br>Patent pending. ${escapeHtml(MAILING_ADDRESS)}</p>`,
      o.openUrl ? `<img src="${escapeHtml(o.openUrl)}" alt="" width="1" height="1" style="display:block;border:0">` : "",
      `</div>`,
    ].join(""),
  };
}

export interface CheckItem {
  /** "stop" keeps it from being sent; "look" is advice. */
  level: "stop" | "look";
  message: string;
}

/** Words the layouts below hold open for the writer. An email with one left in cannot go out. */
const FILLER = ["Say one thing here.", "**First update.** What it does for people.", "**Second update.** What it does for people.", "Here is one thing you can do this week.", "First step.", "Second step.", "Third step."];

/** What to fix before an email goes out. */
export function checkEmail(w: EmailWords, appUrl: string): CheckItem[] {
  const out: CheckItem[] = [];
  const stop = (message: string) => out.push({ level: "stop", message });
  const look = (message: string) => out.push({ level: "look", message });
  if (!w.subject.trim()) stop("Add a subject.");
  if (!w.blocks.some((b) => (b.t === "text" && b.text.trim()) || (b.t === "list" && b.items.length))) stop("Add some words to the email.");
  for (const b of w.blocks) {
    if (b.t === "button") {
      if (!b.label) stop("A button has no words on it.");
      if (!fullUrl(b.url, appUrl)) stop(`The button "${b.label || "with no words"}" needs a link: a page such as /app, or an https address.`);
    } else if (b.t === "image") {
      if (!fullUrl(b.src, appUrl)) stop("A picture is missing. Add one, or remove that block.");
      else if (!b.alt) look("A picture has no description, for people who cannot see it.");
      if (b.url && !fullUrl(b.url, appUrl)) stop("A picture's link needs a page such as /app, or an https address.");
    } else {
      const words = b.t === "list" ? b.items.join("\n") : b.t === "divider" ? "" : b.text;
      for (const m of words.matchAll(LINK)) if (!fullUrl(m[2]!, appUrl)) stop(`The link on "${m[1]}" needs a page such as /app, or an https address.`);
    }
  }
  const left = w.blocks.flatMap((b) => (b.t === "list" ? b.items : b.t === "text" ? b.text.split("\n") : [])).find((x) => FILLER.includes(x.trim()));
  if (left) stop(`Write your own words in place of "${left.trim().replaceAll("**", "")}"`);
  const all = [w.subject, w.subjectB, w.preview, w.why, JSON.stringify(w.blocks)].join("\n");
  // The house copy rules, same as the site's copy check.
  if (/\bpatent(?!\s+pending\b)\w*/i.test(all) || /[\u00AE\u2122]/.test(all)) stop('Say "Patent pending" and nothing else about it, with no trademark or registered signs.');
  if (/\u2014/.test(all)) look("There is a long dash in the words. Living Budget copy does not use them.");
  if (/\{(?!first name\})[^}\n"]{0,30}\}/i.test([w.subject, w.subjectB, w.preview, ...w.blocks.map((b) => ("text" in b ? b.text : b.t === "list" ? b.items.join("\n") : ""))].join("\n"))) look("Something in { } is not filled in. Only {first name} is.");
  if (w.subject.length > 60) look("The subject is over 60 letters, so phones may cut it off.");
  if (!w.preview.trim()) look("Add preview words: the line people see next to the subject.");
  return out;
}

/** A starting point for a new email. */
export const STARTERS: { id: string; name: string; about: string; words: Pick<EmailWords, "subject" | "preview" | "blocks"> }[] = [
  {
    id: "letter",
    name: "Simple letter",
    about: "A short note with one button.",
    words: {
      subject: "",
      preview: "",
      blocks: [
        { t: "text", text: "Hi {first name}," },
        { t: "text", text: "Say one thing here." },
        { t: "button", label: "Open my budget", url: "/app" },
        { t: "text", text: "Questions? Reply to this email.\n\nLiving Budget. Built for Life." },
      ],
    },
  },
  {
    id: "news",
    name: "What is new",
    about: "A picture, a headline and a few updates.",
    words: {
      subject: "What is new in Living Budget",
      preview: "",
      blocks: [
        { t: "image", src: "/opengraph-image", alt: "Living Budget", url: "/" },
        { t: "heading", text: "What is new" },
        { t: "text", text: "Hi {first name}," },
        { t: "list", ordered: false, items: ["**First update.** What it does for people.", "**Second update.** What it does for people."] },
        { t: "button", label: "See it", url: "/app" },
        { t: "divider" },
        { t: "text", text: "Living Budget. Built for Life." },
      ],
    },
  },
  {
    id: "steps",
    name: "Tips in steps",
    about: "Numbered steps to do one thing.",
    words: {
      subject: "",
      preview: "",
      blocks: [
        { t: "text", text: "Hi {first name}," },
        { t: "text", text: "Here is one thing you can do this week." },
        { t: "list", ordered: true, items: ["First step.", "Second step.", "Third step."] },
        { t: "button", label: "Run a checkup", url: "/app" },
        { t: "text", text: "Living Budget. Built for Life." },
      ],
    },
  },
];

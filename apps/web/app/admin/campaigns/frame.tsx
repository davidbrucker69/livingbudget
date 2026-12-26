import type { ReactNode } from "react";
import { ErrorNote } from "@/lib/error";
import { mailer } from "@/lib/services";
import { AdminNav } from "../nav";
import "./campaigns.css";

const TABS: [string, string][] = [
  ["/admin/campaigns", "Emails"],
  ["/admin/campaigns/automations", "Automations"],
  ["/admin/campaigns/audience", "Audience"],
  ["/admin/campaigns/segments", "Segments"],
  ["/admin/campaigns/templates", "Templates"],
];

export const mailReady = () => mailer().live && (process.env.LB_SEAL_KEY ?? "").trim().length >= 32;

/** The heading, menus and messages every campaign page shares. A list page shows its own messages (with undo), so it passes no query. */
export function CampaignFrame({ title, tab, action, query, children }: { title: string; tab: string; action?: ReactNode; query?: { note?: string | string[]; error?: string | string[] }; children: ReactNode }) {
  const note = [query?.note ?? []].flat()[0];
  return (
    <>
      <div className="ce-head">
        <h1>{title}</h1>
        {action}
      </div>
      <AdminNav current="/admin/campaigns" />
      <nav className="admin-filters" aria-label="Campaign emails">
        {TABS.map(([href, label]) => (
          <a key={href} href={href} aria-current={href === tab ? "page" : undefined}>
            {label}
          </a>
        ))}
      </nav>
      <ErrorNote error={query?.error} />
      {note ? (
        <p className="note" role="status">
          {note.slice(0, 500)}
        </p>
      ) : null}
      {mailReady() ? null : <p className="muted">Email or unsubscribe links are not set up on this server, so nothing can be sent.</p>}
      {children}
    </>
  );
}

export const percent = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : "0%");
export const count = (n: number, one: string, many: string) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

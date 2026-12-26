import { adminSignOutAction } from "./actions";

const LINKS: [string, string][] = [
  ["/admin", "Overview"],
  ["/admin/users", "People"],
  ["/admin/workspaces", "Workspaces and billing"],
  ["/admin/campaigns", "Campaign emails"],
  ["/admin/health", "System health"],
  ["/admin/audit", "Admin log"],
];

export function AdminNav({ current }: { current: string }) {
  return (
    <nav className="admin-nav" aria-label="Admin">
      {LINKS.map(([href, label]) => (
        <a key={href} href={href} aria-current={href === current ? "page" : undefined}>
          {label}
        </a>
      ))}
      <form action={adminSignOutAction} className="admin-signout">
        <button type="submit" className="link">
          Leave admin
        </button>
      </form>
    </nav>
  );
}

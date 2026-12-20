import type { Metadata } from "next";
import type { ReactNode } from "react";

// Each admin page checks access itself (see lib/admin.ts), so this layout shows nothing of its own.
export const metadata: Metadata = {
  title: "Admin | Living Budget",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <div className="admin">{children}</div>;
}

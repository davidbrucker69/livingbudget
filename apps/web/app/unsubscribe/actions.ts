"use server";

import { redirect } from "next/navigation";
import { unsubscribe } from "@livingbudget/core";
import { sql } from "@/lib/server";

export async function unsubscribeAction(f: FormData) {
  const r = await unsubscribe(sql(), String(f.get("t") ?? ""));
  redirect(r ? `/unsubscribe?${new URLSearchParams({ done: r.kind, name: r.tenantName.slice(0, 80) }).toString()}` : "/unsubscribe?bad=1");
}

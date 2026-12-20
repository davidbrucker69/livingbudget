"use server";

import { redirect } from "next/navigation";
import { finishEmailLink } from "@livingbudget/core";
import { sql } from "@/lib/server";
import { mailer } from "@/lib/services";

export async function verifyEmailAction(f: FormData) {
  const r = await finishEmailLink(sql(), mailer(), String(f.get("t") ?? ""));
  redirect(r ? `/verify?done=${r.kind}` : "/verify?bad=1");
}

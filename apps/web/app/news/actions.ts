"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { LbError, newsConfirm, newsSignup } from "@livingbudget/core";
import { sql } from "@/lib/server";
import { appUrl, mailer } from "@/lib/services";

export async function newsSignupAction(f: FormData) {
  let to = "/news?sent=1";
  // Only a program fills in the hidden box.
  if (!f.get("website")) {
    try {
      await newsSignup(sql(), mailer(), { email: String(f.get("email") ?? ""), name: String(f.get("name") ?? ""), ip: (await headers()).get("x-real-ip") }, appUrl());
    } catch (e) {
      if (!(e instanceof LbError)) console.error("news signup failed", { error: (e as Error).message });
      to = `/news?error=${encodeURIComponent(e instanceof LbError ? e.message : "That did not work just now. Try again in a few minutes.")}`;
    }
  }
  redirect(to);
}

export async function newsConfirmAction(f: FormData) {
  redirect((await newsConfirm(sql(), String(f.get("t") ?? ""))) ? "/news/confirm?done=1" : "/news/confirm?bad=1");
}

"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createTenant, finishPasswordReset, myTenants, notifyNewSignup, RATE_LIMIT_MESSAGE, RATE_LIMITS, recordSignupInterest, requestPasswordReset, requirePostalCode, finishTwoStepSignIn, sendEmailConfirmation, signIn, signInStep, signUp, startCheckout } from "@livingbudget/core";
import { intervalOf, publicBilling, publicPlan, wantsFree } from "@livingbudget/connectors";
import { enforceLimit, ipLimitKey, limitSignedInKind, visitorIp } from "@/lib/rate-limit";
import { messageOf, requireUser, safeNext, setSession, sql } from "@/lib/server";
import { appUrl, mailer, stripe } from "@/lib/services";

const text = (f: FormData, k: string) => String(f.get(k) ?? "");

export type { SignUpValues } from "@/lib/signup-values";
import { signupValues as keptSignupValues, type SignUpValues } from "@/lib/signup-values";

export interface SignUpState {
  error?: string;
  values?: SignUpValues;
}

function signupValues(f: FormData): SignUpValues {
  return keptSignupValues((k) => f.get(k));
}

function signupBack(f: FormData, message: string): SignUpState {
  // Return the error with what the visitor typed (never the password), so the form is not cleared.
  return { error: message, values: signupValues(f) };
}

export async function signUpAction(_prev: SignUpState, f: FormData): Promise<SignUpState> {
  const email = text(f, "email");
  const password = text(f, "password");
  const plan = publicPlan(text(f, "plan"));
  const free = !plan && wantsFree(text(f, "plan"));
  const billing = publicBilling(text(f, "billing")) ?? "monthly";
  const interest = text(f, "interest");
  let postalCode = "";
  let createdId: string | null = null;
  // Joining from an invite: agree to the terms before the account is made.
  // Starting on Free does too: the household is made right away.
  if (!plan && (free || safeNext(text(f, "next"))?.startsWith("/invite?")) && f.get("terms") !== "on") {
    return signupBack(f, "Agree to the Terms of Service and Privacy Policy to continue.");
  }
  try {
    postalCode = requirePostalCode(text(f, "postalCode"));
    // Count before the slow password hash and the confirmation mail.
    const ip = ipLimitKey(await visitorIp());
    if (ip) await enforceLimit("signup_ip", ip, RATE_LIMITS.signup.ip, RATE_LIMITS.signup.windowSeconds);
    // A taken email gets the same answer as a new one; the sign in below then decides.
    // Only a new login gets an id back, so only a new login sends the signup emails.
    createdId = await signUp(sql(), { email, name: text(f, "name") || null, password, postalCode, requirePostalCode: true });
  } catch (e) {
    return signupBack(f, e instanceof Error && e.message === RATE_LIMIT_MESSAGE ? RATE_LIMIT_MESSAGE : messageOf(e));
  }
  if (createdId) {
    // Best effort: never blocks or fails signup.
    await notifyNewSignup(sql(), mailer(), {
      userId: createdId,
      email: email.trim(),
      name: text(f, "name") || null,
      postalCode,
      plan: plan?.paidPlan ?? (free ? "free" : null),
      interval: plan ? intervalOf(billing) : null,
      mode: plan?.mode ?? (free ? "personal" : null),
      // With a plan and Stripe on, signup goes on to Checkout; the welcome email waits for the trial to start.
      goesToCheckout: Boolean(plan && f.get("terms") === "on" && stripe()),
    });
    // Best effort: a link to confirm the email. Never blocks signup.
    try {
      await sendEmailConfirmation(sql(), mailer(), createdId, appUrl());
    } catch (e) {
      console.error("confirm email not sent", { error: (e as Error).message });
    }
  }

  let s: Awaited<ReturnType<typeof signIn>>;
  try {
    s = await signIn(sql(), email, password, new Date(), await visitorIp());
  } catch (e) {
    return signupBack(f, messageOf(e));
  }
  if (!s) redirect(`/signin?error=${encodeURIComponent("That email already has an account. Sign in instead.")}`);
  try {
    // "Tell me when it is ready" from the plugin and licensing waitlist.
    await recordSignupInterest(sql(), s.userId, interest);
  } catch (e) {
    console.error("signup interest not saved", { error: (e as Error).message });
  }
  await setSession(s.token);

  if (free) {
    // No card and no checkout: make the household on the Free plan and open the guided setup.
    let home = "";
    try {
      const mine = (await myTenants(sql(), s.userId)).find((t) => t.mode === "personal");
      home = mine
        ? `/app/${mine.tenantId}`
        : `/app/${await createTenant(sql(), s.userId, {
            mode: "personal",
            name: text(f, "workspace") || "My household",
            timezone: "America/Chicago",
            acceptTerms: true,
            postalCode,
          })}/setup`;
    } catch (e) {
      return signupBack(f, messageOf(e));
    }
    redirect(home);
  }

  if (!plan) redirect(safeNext(text(f, "next")) ?? "/app");

  if (f.get("terms") !== "on") return signupBack(f, "Agree to the Terms of Service and Privacy Policy to continue.");

  let tenantId = "";
  try {
    const existing = await myTenants(sql(), s.userId);
    const match = existing.find((t) => t.mode === plan.mode);
    tenantId =
      match?.tenantId ??
      (await createTenant(sql(), s.userId, {
        mode: plan.mode,
        name: text(f, "workspace") || (plan.mode === "business" ? "My business" : "My household"),
        timezone: "America/Chicago",
        acceptTerms: true,
        postalCode,
      }));
  } catch (e) {
    return signupBack(f, messageOf(e));
  }

  const stripeClient = stripe();
  if (!stripeClient) redirect(`/app/${tenantId}/billing?plan=${plan.id}&billing=${billing}`);
  let url = "";
  try {
    url = await startCheckout(sql(), { userId: s.userId, tenantId }, stripeClient, {
      plan: plan.paidPlan,
      interval: intervalOf(billing),
      appUrl: appUrl(),
    });
  } catch (e) {
    redirect(`/app/${tenantId}/billing?error=${encodeURIComponent(messageOf(e))}&plan=${plan.id}&billing=${billing}`);
  }
  redirect(url);
}

export async function signInAction(f: FormData) {
  const next = safeNext(text(f, "next"));
  const again = (error: string) => redirect(`/signin?error=${encodeURIComponent(error)}${next ? `&next=${encodeURIComponent(next)}` : ""}`);
  let s: Awaited<ReturnType<typeof signInStep>>;
  try {
    s = await signInStep(sql(), text(f, "email"), text(f, "password"), new Date(), await visitorIp());
  } catch (e) {
    return again(messageOf(e));
  }
  if (!s) return again("That email and password do not match.");
  if ("challenge" in s) {
    // Two-step sign in: the code page finishes it. The challenge lasts 10 minutes.
    (await cookies()).set(MFA_COOKIE, s.challenge, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/signin", maxAge: 600 });
    redirect(`/signin/code${next ? `?next=${encodeURIComponent(next)}` : ""}`);
  }
  await setSession(s.token);
  redirect(next ?? "/app");
}

const MFA_COOKIE = "lb_mfa";

export async function twoStepCodeAction(f: FormData) {
  const next = safeNext(text(f, "next"));
  const jar = await cookies();
  const challenge = jar.get(MFA_COOKIE)?.value ?? "";
  const nextQ = next ? `next=${encodeURIComponent(next)}` : "";
  let s: { token: string } | null = null;
  try {
    s = await finishTwoStepSignIn(sql(), challenge, text(f, "code"));
  } catch (e) {
    jar.delete({ name: MFA_COOKIE, path: "/signin" });
    redirect(`/signin?error=${encodeURIComponent(messageOf(e))}${nextQ ? `&${nextQ}` : ""}`);
  }
  if (!s) redirect(`/signin/code?error=${encodeURIComponent("That code did not match. Try the newest code, or a recovery code.")}${nextQ ? `&${nextQ}` : ""}`);
  jar.delete({ name: MFA_COOKIE, path: "/signin" });
  await setSession(s!.token);
  redirect(next ?? "/app");
}

export async function forgotAction(f: FormData) {
  try {
    await requestPasswordReset(sql(), mailer(), text(f, "email"), appUrl());
  } catch (e) {
    // The answer below is the same whatever happened, so the form never reveals an account.
    console.error("reset email failed", { error: (e as Error).message });
  }
  redirect("/forgot?sent=1");
}

export async function resetAction(f: FormData) {
  const token = text(f, "t");
  let ok = false;
  try {
    ok = await finishPasswordReset(sql(), token, text(f, "password"));
  } catch (e) {
    redirect(`/reset?t=${encodeURIComponent(token)}&error=${encodeURIComponent(messageOf(e))}`);
  }
  if (!ok) redirect(`/forgot?error=${encodeURIComponent("That link has ended or was already used. Ask for a new one.")}`);
  redirect("/signin?reset=1");
}

export async function createTenantAction(f: FormData) {
  const { userId } = await requireUser();
  const planWanted = publicPlan(text(f, "plan"));
  if (planWanted) {
    try {
      await limitSignedInKind(userId, "checkout");
    } catch (e) {
      redirect(`/app?error=${encodeURIComponent(messageOf(e))}`);
    }
  }
  let id = "";
  try {
    id = await createTenant(sql(), userId, {
      mode: text(f, "mode") === "business" ? "business" : "personal",
      name: text(f, "name"),
      timezone: text(f, "timezone") || undefined,
      acceptTerms: f.get("terms") === "on",
      postalCode: text(f, "postalCode"),
    });
  } catch (e) {
    redirect(`/app?error=${encodeURIComponent(messageOf(e))}`);
  }
  const plan = publicPlan(text(f, "plan"));
  const billing = publicBilling(text(f, "billing"));
  if (plan && billing && plan.mode === (text(f, "mode") === "business" ? "business" : "personal")) {
    const stripeClient = stripe();
    if (stripeClient) {
      try {
        const url = await startCheckout(sql(), { userId, tenantId: id }, stripeClient, {
          plan: plan.paidPlan,
          interval: intervalOf(billing),
          appUrl: appUrl(),
        });
        redirect(url);
      } catch (e) {
        redirect(`/app/${id}/billing?error=${encodeURIComponent(messageOf(e))}&plan=${plan.id}&billing=${billing}`);
      }
    }
    redirect(`/app/${id}/billing?plan=${plan.id}&billing=${billing}`);
  }
  redirect(`/app/${id}`);
}

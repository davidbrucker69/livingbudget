import type { Metadata } from "next";
import { redirect } from "next/navigation";
import QRCode from "qrcode";
import { pendingTwoStep, twoStepStatus } from "@livingbudget/core";
import { ConfirmTwoStep } from "./confirm-form";
import { requireUser, sql } from "@/lib/server";

export const metadata: Metadata = { title: "Two-step sign in | Living Budget", robots: { index: false } };

export default async function TwoStepSetup() {
  const { userId } = await requireUser("/account/two-step");
  const status = await twoStepStatus(sql(), userId);
  const pending = status.on ? null : await pendingTwoStep(sql(), userId);
  if (!status.on && !pending) redirect("/account#security");
  const qr = pending ? await QRCode.toDataURL(pending.uri, { margin: 1, width: 220 }) : null;
  return (
    <>
      <h1>Turn on two-step sign in</h1>
      {pending ? (
        <div className="card">
          <p>1. Open an authenticator app on your phone (such as Google Authenticator, Microsoft Authenticator, 1Password or Authy) and scan this code.</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qr!} alt="QR code for your authenticator app" width={220} height={220} />
          <p className="muted">
            Cannot scan? Enter this key by hand: <code style={{ wordBreak: "break-all" }}>{pending.secret.replace(/(.{4})/g, "$1 ").trim()}</code>
          </p>
          <p>2. Enter the 6-digit code the app shows.</p>
          <ConfirmTwoStep />
        </div>
      ) : (
        <ConfirmTwoStep alreadyOn />
      )}
      <p>
        <a href="/account#security">Back to My account</a>
      </p>
    </>
  );
}

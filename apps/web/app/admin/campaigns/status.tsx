import type { EmailStatus } from "@livingbudget/core";

const LOOK: Record<EmailStatus, [string, string]> = {
  draft: ["Draft", ""],
  scheduled: ["Scheduled", "is-wait"],
  sending: ["Sending", "is-wait"],
  paused: ["Paused", "is-stop"],
  sent: ["Sent", "is-go"],
};

export const StatusBadge = ({ status }: { status: EmailStatus }) => <span className={`ce-badge ${LOOK[status][1]}`}>{LOOK[status][0]}</span>;
export const OnBadge = ({ on }: { on: boolean }) => <span className={`ce-badge ${on ? "is-go" : ""}`}>{on ? "On" : "Off"}</span>;

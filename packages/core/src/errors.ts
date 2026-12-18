export type LbErrorCode = "NOT_FOUND" | "FORBIDDEN" | "BAD_INPUT" | "CONFLICT" | "STALE" | "LOCKED";

/** An error the API turns into a plain answer. The message is safe to show. */
export class LbError extends Error {
  constructor(
    readonly code: LbErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "LbError";
  }
}

/** Gated or missing features answer not found, so a plan never reveals what it hides. */
export const notFound = (what = "That") => new LbError("NOT_FOUND", `${what} was not found.`);
export const forbidden = (message = "You cannot change this.") => new LbError("FORBIDDEN", message);
export const badInput = (message: string) => new LbError("BAD_INPUT", message);

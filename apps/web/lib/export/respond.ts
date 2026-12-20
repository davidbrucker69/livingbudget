import "server-only";
import { LbError } from "@livingbudget/core";

/**
 * Run a download. A refusal from the core (not found, not allowed, bad input) answers in
 * plain words with its status; anything else, including the trip to sign in, goes on up.
 */
export async function exportResponse(work: () => Promise<Response>): Promise<Response> {
  try {
    return await work();
  } catch (e) {
    if (!(e instanceof LbError)) throw e;
    const status = e.code === "NOT_FOUND" ? 404 : e.code === "FORBIDDEN" ? 403 : 400;
    return new Response(e.message, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
  }
}

/** Which file was asked for: Excel unless CSV is named. */
export const formatOf = (url: URL): "xlsx" | "csv" => (url.searchParams.get("format") === "csv" ? "csv" : "xlsx");

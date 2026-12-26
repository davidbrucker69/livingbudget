// The public directory listing for each AI assistant. The connection always starts on the
// assistant's side: the person opens our listing there, clicks Connect, signs in to Living
// Budget, and taps Allow. Our buttons only open that listing.
//
// Each listing address comes from a server setting, CHATGPT_LISTING_URL or CLAUDE_LISTING_URL.
// While a listing is still waiting on approval the setting is empty, and the page says so.
// An address is never guessed: only a full https address counts as set.

export type AssistantId = "chatgpt" | "claude";

export interface AssistantListing {
  id: AssistantId;
  name: string;
  /** The listing address, or null while the listing is waiting on approval. */
  url: string | null;
}

export const LISTING_ENV: Record<AssistantId, string> = {
  chatgpt: "CHATGPT_LISTING_URL",
  claude: "CLAUDE_LISTING_URL",
};

const NAMES: Record<AssistantId, string> = { chatgpt: "ChatGPT", claude: "Claude" };

/** A usable listing address: a full https URL with a host. Anything else counts as not set. */
export function listingUrl(raw: string | undefined | null): string | null {
  const value = (raw ?? "").trim();
  if (!value) return null;
  try {
    const u = new URL(value);
    if (u.protocol !== "https:" || !u.hostname) return null;
    return u.toString();
  } catch {
    return null;
  }
}

export function assistantListings(env: Record<string, string | undefined> = process.env): AssistantListing[] {
  return (["chatgpt", "claude"] as const).map((id) => ({ id, name: NAMES[id], url: listingUrl(env[LISTING_ENV[id]]) }));
}

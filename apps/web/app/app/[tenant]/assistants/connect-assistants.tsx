import type { AssistantListing } from "@/lib/assistant-listings";

export const CONNECT_STEPS = "Click Connect there, sign in to Living Budget, and tap Allow.";

/**
 * One block per assistant. With a listing address, a button opens that listing in a new tab.
 * Without one, the assistant's name and a plain note that its listing is waiting on approval.
 */
export function ConnectAssistants({ listings }: { listings: AssistantListing[] }) {
  const anyReady = listings.some((l) => l.url);
  return (
    <section className="assistant-connect" aria-labelledby="connect-assistants">
      <h2 id="connect-assistants">Connect an assistant</h2>
      {anyReady ? <p className="assistant-steps">{CONNECT_STEPS}</p> : null}
      <ul className="assistant-list">
        {listings.map((l) => (
          <li key={l.id} className="assistant-item">
            {l.url ? (
              <a className="btn-connect" href={l.url} target="_blank" rel="noopener noreferrer">
                Connect to {l.name}
              </a>
            ) : (
              <>
                <p className="assistant-name">{l.name}</p>
                <p className="assistant-waiting">The {l.name} listing is waiting on approval.</p>
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

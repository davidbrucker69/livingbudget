import { Fragment, type ReactNode } from "react";

export const WERKS_FOR_YOU_URL = "https://werksforyou.com";
const PHRASE = "Werks For You";

/**
 * Renders a plain copy string and turns every visible "Werks For You" into a
 * link to https://werksforyou.com (opens in a new tab). Use only where the
 * text is not already inside a link, so anchors are never nested.
 */
export function WerksLinkText({ text }: { text: string }) {
  const parts = text.split(PHRASE);
  if (parts.length === 1) return <>{text}</>;
  const nodes: ReactNode[] = [];
  parts.forEach((part, index) => {
    if (index > 0) {
      nodes.push(
        <a
          key={"werks-" + index}
          className="ed-werks-link"
          href={WERKS_FOR_YOU_URL}
          target="_blank"
          rel="noopener noreferrer"
        >
          {PHRASE}
        </a>,
      );
    }
    if (part) nodes.push(<Fragment key={"text-" + index}>{part}</Fragment>);
  });
  return <>{nodes}</>;
}

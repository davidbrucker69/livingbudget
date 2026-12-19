import { WerksLinkText } from "./werks-link-text";

export function WerksCallout() {
  return (
    <aside className="ed-werks-callout" aria-label="Werks For You inclusion">
      <p className="ed-werks-kicker">
        <a href="https://werksforyou.com" target="_blank" rel="noopener noreferrer">
          Included free with Werks For You
        </a>
      </p>
      <p className="ed-werks-copy">
        <WerksLinkText text="Werks For You lets you run your whole business in one place: estimates, jobs, scheduling, invoicing, payments, payroll, and books. Built by an owner who runs one. Living Budget for Business is included free." />
      </p>
      <p className="ed-werks-choice">
        <WerksLinkText text="Choose standalone Business at $29.00 / month if you already run your business on another operations and books stack. If you run your whole business in Werks For You, Living Budget for Business is included free." />
      </p>
      <a href="https://werksforyou.com" className="ed-text-arrow" target="_blank" rel="noopener noreferrer">
        Open Werks For You
      </a>
    </aside>
  );
}

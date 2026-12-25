import type { MyWhy } from "@livingbudget/core";

/** The signed in person's own reasons, back to them only. */
export function WhyList({ whys, kinds }: { whys: MyWhy[]; kinds?: MyWhy["kind"][] }) {
  const mine = whys.filter((w) => !kinds || kinds.includes(w.kind));
  if (!mine.length) return null;
  return (
    <div className="note">
      <strong>Why you are doing this</strong>
      {mine.map((w, i) => (
        <p key={i} style={{ margin: "6px 0 0" }}>
          {w.goal ? `${w.goal}: ` : ""}
          {w.why}
        </p>
      ))}
      <p className="muted" style={{ margin: "6px 0 0", fontSize: "0.85rem" }}>
        Only you can see this.
      </p>
    </div>
  );
}

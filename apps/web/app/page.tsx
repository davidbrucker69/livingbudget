const PLANS = [
  { name: "Free", price: "$0", per: "forever", points: ["Set up your budget by hand", "Import bank files (CSV, Excel, OFX, QFX, QIF)", "Checkups on demand", "Dated versions of every change", "Locked commitments"] },
  { name: "Personal", price: "$4.99", per: "a month, or $48 a year", points: ["Everything in Free", "Linked bank accounts: 2 included, $1 a month each extra", "Scheduled checkups", "Shared household members"] },
  { name: "Business", price: "$29", per: "a month, or $278 a year", points: ["Everything in Personal", "Business budget from your books", "Living checkup of sales and overhead"] },
  { name: "Multi-Entity", price: "$59", per: "a month, or $566 a year", points: ["Everything in Business", "More than one company"] },
];

export default function Home() {
  return (
    <>
      <h1>A budget that keeps itself current</h1>
      <p>
        Living Budget compares your plan with what actually happened and proposes changes with the reason for each. You accept, change or decline
        every one. Nothing changes on its own, and every change is kept as a dated version.
      </p>
      <p>
        <a href="/signup">Start free</a> or <a href="/signin">sign in</a>.
      </p>
      <h2>Plans</h2>
      <div className="plans">
        {PLANS.map((p) => (
          <div className="card" key={p.name}>
            <h3>{p.name}</h3>
            <div className="price">{p.price}</div>
            <div className="muted">{p.per}</div>
            <ul>
              {p.points.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <p className="muted">Free stays free. Usage is measured, and your figures join anonymous totals unless you turn that off.</p>
    </>
  );
}

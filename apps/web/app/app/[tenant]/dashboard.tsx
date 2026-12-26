import type { Dashboard as Data } from "@livingbudget/core";
import { Dials } from "../../components/dials";
import { dashboardView, type DashDial } from "@/lib/dashboard-view";

const COLORS = ["#0a5f5b", "#8447a0", "#bc7200", "#2b69a8"];
const HEIGHTS = [44, 62, 34, 54, 48, 38];

/** One house for each win, so the street grows with good news. */
function Houses({ count }: { count: number }) {
  return (
    <div className="wins-houses" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => {
        const t = HEIGHTS[i % HEIGHTS.length]!;
        return (
          <svg key={i} viewBox="0 0 64 120">
            <path d={`M2 ${t}L32 ${t - 26}L62 ${t}zM8 ${t - 1}h48V120H8z`} fill={COLORS[i % COLORS.length]} />
            <path d={`M16 ${t + 9}h12v12H16zM36 ${t + 9}h12v12H36z`} fill="#ffd98a" />
            <path d="M26 120V100h12v20z" fill="#fff8f1" />
          </svg>
        );
      })}
    </div>
  );
}

function Card({ dial }: { dial: DashDial }) {
  const c = dial.card;
  if (!("rows" in c)) return null;
  return (
    <>
      <div className="dial-head">
        <div>
          <h3>{dial.name}</h3>
          <span>{c.sub}</span>
        </div>
      </div>
      <ul className="dash-rows">
        {c.rows.map((r, i) => (
          <li key={i}>
            <div className="dash-row-top">
              <span>{r.name}</span>
              <span>{r.value}</span>
            </div>
            <div className="dash-track" aria-hidden="true">
              <span style={{ width: `${r.percent}%` }} />
            </div>
            <span className="muted">{r.note}</span>
          </li>
        ))}
      </ul>
      <div className="dash-foot">
        <p>{c.text}</p>
        <a className="btn-plain" href={c.href}>
          {c.cta}
        </a>
      </div>
    </>
  );
}

/** Wins first, then the dials, then one small step. `setup` is null for people who cannot run it. */
export function Dashboard({ data, tenant, name, setup }: { data: Data; tenant: string; name: string; setup: "none" | "open" | "done" | null }) {
  const home = `/app/${tenant}`;
  const v = dashboardView(data, home);
  return (
    <>
      <section className="wins" aria-label="Your wins">
        <div className="wins-text">
          <p className="wins-place">{name}</p>
          <h1>{v.headline}</h1>
          {v.wins.length ? (
            <ul>
              {v.wins.map((w) => (
                <li key={w}>
                  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                    <circle cx="12" cy="12" r="11" fill="#0a5f5b" />
                    <path d="M7 12.5l3.4 3.4L17 9" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  <span>{w}</span>
                </li>
              ))}
            </ul>
          ) : null}
          {data.isNew && setup && setup !== "done" ? (
            <>
              <p>
                {setup === "open"
                  ? "Your answers are saved. Pick up where you left off, and these dials start to move."
                  : `Tell us where you are and what you want. In about ${data.business ? "20" : "15"} minutes you have a plan that fits, and these dials start to move.`}
              </p>
              <a className="btn-open-budget" href={`${home}/setup`}>
                {setup === "open" ? "Continue setup" : "Start setup"}
              </a>
            </>
          ) : null}
        </div>
        <Houses count={v.wins.length + 1} />
      </section>

      {v.headsUp.map((h) => (
        <section className="heads-up" key={h.title}>
          <div>
            <h2>{h.title}</h2>
            <p>{h.text}</p>
          </div>
          <a className="btn-open-budget" href={h.href}>
            {h.cta}
          </a>
        </section>
      ))}

      <div className="dials-title">
        <h2>{data.isNew ? "What you will see here" : data.business ? "How the business is doing" : "How you are doing"}</h2>
      </div>
      <Dials dials={v.dials.map((d) => ({ ...d, card: "rows" in d.card ? <Card dial={d} /> : d.card }))} start={v.start} />

      {v.step ? (
        <section className="small-step">
          <div>
            <h2>One small step</h2>
            <p>{v.step.text}</p>
          </div>
          <a className="btn-plain" href={v.step.href}>
            {v.step.cta}
          </a>
        </section>
      ) : null}

      {v.quick.length ? (
        <nav className="dash-quick" aria-label="Do something now">
          {v.quick.map((q) => (
            <a className="btn-plain" key={q.cta} href={q.href}>
              {q.cta}
            </a>
          ))}
        </nav>
      ) : null}
    </>
  );
}

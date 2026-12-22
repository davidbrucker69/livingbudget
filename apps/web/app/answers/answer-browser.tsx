"use client";

import { useState } from "react";

interface Item {
  slug: string;
  category: string;
  question: string;
  short: string;
}
interface Cat {
  id: string;
  name: string;
  blurb: string;
}

/** Category filter for the answers hub. Without JavaScript every question is still listed. */
export function AnswerBrowser({ items, categories }: { items: Item[]; categories: Cat[] }) {
  const [active, setActive] = useState<string>("all");
  const shown = categories.filter((c) => active === "all" || c.id === active);
  return (
    <div>
      <div className="ans-filter" role="group" aria-label="Filter answers by topic">
        <button type="button" className={"ans-filter-btn" + (active === "all" ? " is-active" : "")} aria-pressed={active === "all"} onClick={() => setActive("all")}>
          All {items.length}
        </button>
        {categories.map((c) => (
          <button key={c.id} type="button" className={"ans-filter-btn" + (active === c.id ? " is-active" : "")} aria-pressed={active === c.id} onClick={() => setActive(c.id)}>
            {c.name}
          </button>
        ))}
      </div>
      {shown.map((c) => {
        const list = items.filter((i) => i.category === c.id);
        return (
          <section className="ans-topic" id={"topic-" + c.id} key={c.id} aria-labelledby={"topic-" + c.id + "-title"}>
            <h2 className="ed-section-title ans-topic-title" id={"topic-" + c.id + "-title"}>
              {c.name}
            </h2>
            <p className="ans-topic-blurb">{c.blurb}</p>
            <ul className="ans-cards">
              {list.map((i) => (
                <li className="ans-card" key={i.slug}>
                  <h3>
                    <a href={"/answers/" + i.slug}>{i.question}</a>
                  </h3>
                  <p>{i.short}</p>
                  <a className="ans-card-more" href={"/answers/" + i.slug} aria-label={"Read the answer: " + i.question}>
                    Read the answer
                  </a>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

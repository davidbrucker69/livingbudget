import { STARTERS, listEmails } from "@livingbudget/core";
import { adminPage } from "../../gate";
import { newEmailAction } from "../actions";
import { CampaignFrame } from "../frame";

function Card({ name, about, from }: { name: string; about: string; from: string }) {
  return (
    <div className="card">
      <h3>{name}</h3>
      <p className="muted">{about}</p>
      <form action={newEmailAction.bind(null, from, "campaign", undefined)}>
        <button type="submit" className="plain" aria-label={`Start with ${name}`}>
          Start with this
        </button>
      </form>
    </div>
  );
}

export default async function NewEmail({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const g = await adminPage("/admin/campaigns/new", searchParams);
  if ("signIn" in g) return g.signIn;
  const [templates, recent] = await Promise.all([listEmails(g.ctx, { kind: "template" }), listEmails(g.ctx)]);
  return (
    <CampaignFrame title="New email" tab="/admin/campaigns" query={await searchParams}>
      <h2>Start with a layout</h2>
      <div className="ce-cards">
        {STARTERS.map((s) => (
          <Card key={s.id} name={s.name} about={s.about} from={s.id} />
        ))}
      </div>
      {templates.length ? (
        <>
          <h2>Your templates</h2>
          <div className="ce-cards">
            {templates.map((t) => (
              <Card key={t.id} name={t.name} about={t.subject || "No subject yet"} from={t.id} />
            ))}
          </div>
        </>
      ) : null}
      {recent.length ? (
        <>
          <h2>Copy an earlier email</h2>
          <div className="ce-cards">
            {recent.slice(0, 6).map((e) => (
              <Card key={e.id} name={e.name} about={e.subject || "No subject yet"} from={e.id} />
            ))}
          </div>
        </>
      ) : null}
    </CampaignFrame>
  );
}

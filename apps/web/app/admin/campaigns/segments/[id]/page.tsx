import { notFound } from "next/navigation";
import { SEGMENT_CHOICES, audience, audienceCounts, audienceTags, listEmails, segments } from "@livingbudget/core";
import { adminPage } from "../../../gate";
import { CampaignFrame, count } from "../../frame";
import { SegmentForm } from "../rules";

// One segment: its rules, and who is in it now. The address "new" starts one.
export default async function SegmentPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ note?: string; error?: string }> }) {
  const { id } = await params;
  const g = await adminPage(`/admin/campaigns/segments/${id}`, searchParams);
  if ("signIn" in g) return g.signIn;
  const a = g.ctx;
  const s = id === "new" ? null : (await segments(a)).find((x) => x.id === id);
  if (s === undefined) notFound();
  const [tags, emails, inIt, counts] = await Promise.all([audienceTags(a), listEmails(a), s ? audience(a, { segmentId: s.id, status: "subscribed", limit: 20 }) : null, s ? audienceCounts(a, s.id) : null]);
  return (
    <CampaignFrame title={s?.name ?? "New segment"} tab="/admin/campaigns/segments" query={await searchParams}>
      <SegmentForm
        key={s ? JSON.stringify(s) : "new"}
        id={s?.id ?? null}
        name={s?.name ?? ""}
        match={s?.rules.match ?? "all"}
        rules={s?.rules.rules ?? []}
        choices={SEGMENT_CHOICES}
        tags={tags.map((t) => t.tag)}
        emails={emails.filter((e) => e.status !== "draft").map((e) => ({ key: e.key, name: e.name }))}
      />
      {inIt && counts ? (
        <>
          <h2>{count(counts.subscribed, "person", "people")} would get an email to this segment now</h2>
          <ul>
            {inIt.people.map((p) => (
              <li key={p.id}>
                {p.email}
                {p.name ? ` (${p.name})` : ""}
              </li>
            ))}
          </ul>
          {inIt.total > inIt.people.length ? <p className="muted">And {inIt.total - inIt.people.length} more.</p> : null}
        </>
      ) : null}
    </CampaignFrame>
  );
}

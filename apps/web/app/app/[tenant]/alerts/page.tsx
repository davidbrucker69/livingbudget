import type { Metadata } from "next";
import { alertOverview, canEditBudget, myNoticePrefs, NOTICE_KINDS, NOTICE_LABELS, THRESHOLDS } from "@livingbudget/core";
import { saveAlertSettings, saveCategoryAlert, saveNoticePref } from "../alert-actions";
import { ErrorNote, StatusNote } from "@/lib/error";
import { inTenant, todayIn } from "@/lib/server";

export const metadata: Metadata = { title: "Alerts and emails | Living Budget" };

export default async function AlertsPage({ params, searchParams }: { params: Promise<{ tenant: string }>; searchParams: Promise<{ error?: string; note?: string }> }) {
  const { tenant } = await params;
  const q = await searchParams;
  const data = await inTenant(tenant, async (tx, c) => {
    const [t] = await tx`SELECT name, mode, timezone FROM tenants`;
    const month = todayIn(t!.timezone as string).slice(0, 7);
    const [b] = await tx`SELECT id FROM budgets WHERE mode = 'personal' AND status = 'active' ORDER BY budget_year DESC LIMIT 1`;
    const on = c.features.has("alerts");
    return {
      mode: t!.mode as string,
      month,
      on,
      edit: canEditBudget(c),
      overview: on && t!.mode === "personal" ? await alertOverview(tx, c, (b?.id as string | undefined) ?? null, month) : null,
      prefs: await myNoticePrefs(tx, c),
    };
  });
  const monthLabel = new Date(`${data.month}-15T12:00:00Z`).toLocaleString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
  return (
    <>
      <h1>Alerts and emails</h1>
      <ErrorNote error={q.error} />
      <StatusNote note={q.note} />

      {data.mode === "personal" ? (
        <div className="card">
          <h2>Spending alerts</h2>
          {!data.on ? (
            <p>
              Spending and bank alerts are part of the Personal plan. <a href={`/app/${tenant}/billing`}>See plans</a>
            </p>
          ) : (
            <>
              <p>We email you when a spending category reaches a share of this month&apos;s plan, and again if it goes over. The email names the category and the percent, never amounts.</p>
              {data.edit ? (
                <form className="row" action={saveAlertSettings.bind(null, tenant)}>
                  <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <input type="checkbox" name="enabled" defaultChecked={data.overview!.settings.enabled} /> Alerts on
                  </label>
                  <label>
                    Alert at
                    <select name="threshold" defaultValue={String(data.overview!.settings.thresholdPct)}>
                      {THRESHOLDS.map((t) => (
                        <option key={t} value={t}>
                          {t}% of plan
                        </option>
                      ))}
                    </select>
                  </label>
                  <button type="submit">Save</button>
                </form>
              ) : (
                <p>
                  {data.overview!.settings.enabled ? `On, at ${data.overview!.settings.thresholdPct}% of plan.` : "Off."} <span className="muted">Only an owner or editor can change this.</span>
                </p>
              )}
              <h3>{monthLabel}</h3>
              {data.overview!.rows.length === 0 ? <p className="muted">No spending categories yet.</p> : null}
              <table>
                <tbody>
                  {data.overview!.rows.map((r) => (
                    <tr key={r.categoryId}>
                      <td>{r.name}</td>
                      <td className={r.spentPct !== null && r.thresholdPct !== null && r.spentPct >= r.thresholdPct ? "bad" : "muted"}>
                        {r.spentPct === null ? "No plan this month" : `${r.spentPct}% spent`}
                      </td>
                      <td>
                        {data.edit ? (
                          <form action={saveCategoryAlert.bind(null, tenant)} style={{ display: "flex", gap: 6 }}>
                            <input type="hidden" name="category" value={r.categoryId} />
                            <select name="choice" defaultValue={r.choice} aria-label={`Alert for ${r.name}`}>
                              <option value="default">Budget setting</option>
                              {THRESHOLDS.map((t) => (
                                <option key={t} value={String(t)}>
                                  At {t}%
                                </option>
                              ))}
                              <option value="off">Never</option>
                            </select>
                            <button className="plain" type="submit">
                              Save
                            </button>
                          </form>
                        ) : r.thresholdPct === null ? (
                          "Never"
                        ) : (
                          `At ${r.thresholdPct}%`
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </div>
      ) : null}

      <div className="card">
        <h2>Your emails for this {data.mode === "business" ? "business" : "household"}</h2>
        <p className="muted">These are your own choices. Everyone else in the budget keeps theirs. Sign in, security and billing emails always come.</p>
        <table>
          <tbody>
            {NOTICE_KINDS.map((k) => (
              <tr key={k}>
                <td>{NOTICE_LABELS[k]}</td>
                <td>{data.prefs[k] ? <span className="good">On</span> : <span className="muted">Off</span>}</td>
                <td>
                  <form action={saveNoticePref.bind(null, tenant)}>
                    <input type="hidden" name="kind" value={k} />
                    <input type="hidden" name="on" value={data.prefs[k] ? "0" : "1"} />
                    <button className="plain" type="submit">
                      {data.prefs[k] ? "Turn off" : "Turn on"}
                    </button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        <a href={`/app/${tenant}`}>Back to your budget</a>
      </p>
    </>
  );
}

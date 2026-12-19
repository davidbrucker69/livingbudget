import type { Audience } from "@/lib/videos";

export function AudienceSwitch({ audience }: { audience: Audience }) {
  return (
    <div className="ed-audience-bar">
      <div className="ed-wrap ed-audience-inner">
        <p className="ed-audience-label">I am budgeting for</p>
        <div className="ed-audience-switch" role="tablist" aria-label="Personal or Business">
          <a
            href="/personal"
            role="tab"
            aria-selected={audience === "personal"}
            className={audience === "personal" ? "ed-audience-btn is-active" : "ed-audience-btn"}
          >
            Personal
          </a>
          <a
            href="/business"
            role="tab"
            aria-selected={audience === "business"}
            className={audience === "business" ? "ed-audience-btn is-active" : "ed-audience-btn"}
          >
            Business
          </a>
        </div>
      </div>
    </div>
  );
}

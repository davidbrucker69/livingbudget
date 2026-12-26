import type { Audience } from "@/lib/videos";

export function AudienceSwitch({ audience }: { audience: Audience }) {
  return (
    <nav className="ed-audience-bar" aria-label="Choose Personal or Business">
      <div className="ed-wrap ed-audience-inner">
        <div className="ed-audience-lead">
          <p className="ed-audience-label">I am budgeting for</p>
          <span className="ed-audience-arrow" aria-hidden="true">
            <span className="ed-audience-arrow-line" />
            <svg
              className="ed-audience-arrow-head"
              viewBox="0 0 16 24"
              width="16"
              height="24"
              focusable="false"
              aria-hidden="true"
            >
              <path
                d="M3 3 L13 12 L3 21"
                fill="none"
                stroke="currentColor"
                strokeWidth="4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
        </div>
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
    </nav>
  );
}

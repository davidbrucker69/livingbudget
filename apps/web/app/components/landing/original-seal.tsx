// Rubber-stamp seal in the landing hero (/, /personal, /business).
// Change SEAL_WORD to "REAL" to swap the middle word everywhere the seal appears.
export const SEAL_WORD = "ORIGINAL";

export function OriginalSeal() {
  return (
    <span
      className="ed-seal"
      role="img"
      aria-label={"The " + SEAL_WORD.charAt(0) + SEAL_WORD.slice(1).toLowerCase() + " Living Budget seal, patent pending"}
    >
      <svg viewBox="0 0 200 200" width="100%" height="100%" aria-hidden="true" focusable="false">
        <defs>
          <path id="lb-seal-top" d="M 26 100 A 74 74 0 0 1 174 100" />
          <path id="lb-seal-bottom" d="M 26 100 A 74 74 0 0 0 174 100" />
        </defs>
        {/* Cream disc so the stamp ink keeps the same contrast on the peach and cream heroes. */}
        <circle cx="100" cy="100" r="97" fill="#fff8f1" />
        <g fill="none" stroke="#c93426">
          <circle cx="100" cy="100" r="94" strokeWidth="6" />
          <circle cx="100" cy="100" r="58" strokeWidth="2.5" />
          <text fill="#c93426" stroke="none" fontFamily="Nunito, var(--font-sans), system-ui, sans-serif" fontWeight="900" fontSize="22" letterSpacing="2">
            <textPath href="#lb-seal-top" startOffset="50%" textAnchor="middle">LIVING BUDGET</textPath>
          </text>
          <text fill="#c93426" stroke="none" fontFamily="Nunito, var(--font-sans), system-ui, sans-serif" fontWeight="900" fontSize="21" letterSpacing="1.5">
            <textPath href="#lb-seal-bottom" startOffset="50%" textAnchor="middle">PATENT PENDING</textPath>
          </text>
          <circle cx="38" cy="100" r="3.5" fill="#c93426" stroke="none" />
          <circle cx="162" cy="100" r="3.5" fill="#c93426" stroke="none" />
          <text
            x="100"
            y="87"
            fill="#c93426"
            stroke="none"
            textAnchor="middle"
            dominantBaseline="central"
            fontFamily="Nunito, var(--font-sans), system-ui, sans-serif"
            fontWeight="900"
            fontSize="30"
          >
            THE
          </text>
          <text
            x="100"
            y="117"
            fill="#c93426"
            stroke="none"
            textAnchor="middle"
            dominantBaseline="central"
            fontFamily="Nunito, var(--font-sans), system-ui, sans-serif"
            fontWeight="900"
            fontSize={SEAL_WORD.length > 6 ? 27 : 32}
            letterSpacing="0.5"
          >
            {SEAL_WORD}
          </text>
        </g>
      </svg>
    </span>
  );
}

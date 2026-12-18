# Living Budget: working rules

- Money is integer cents (`bigint`). Averages and ratios stay exact (`Fraction`) until one half-up rounding at the end.
- The engine (`packages/engine`) is pure: same input, same output, never writes, never reads the clock. Callers pass the review month and data.
- Amounts stored on proposals come only from the engine or from an authorized user's recorded edit. Never from a client or a model.
- Engine, validator and acceptance run server-side only.
- User-facing copy: the only patent wording allowed is "Patent pending". Never put patent application numbers anywhere in this repo. `pnpm copy-check` enforces this in CI.
- Worked examples from the spec are the engine's acceptance tests; keep them passing exactly.
- Spec gaps are resolved with documented defaults (see the Phase 1 plan); note any new default in a code comment where it applies.

# Living Budget

A budget that keeps itself current. A deterministic rules engine compares actuals with the plan and proposes bounded changes; a person approves, edits or declines each one; every approved change becomes a new dated budget version.

Patent pending.

## Layout

```
/packages/money    integer-cent money, exact fractions, half-up rounding, remainder-safe splits
/packages/engine   pure, deterministic rules engines (personal, business drift, business pricing)
/apps              web app / API (Phase 1, in progress)
/scripts           build checks (public copy guard)
```

## Commands

```
pnpm install
pnpm test        # Vitest, including the spec's worked examples
pnpm typecheck
pnpm copy-check  # fails on any patent wording except "Patent pending"
pnpm check       # all three
```

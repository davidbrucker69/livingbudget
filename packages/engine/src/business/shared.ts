import type { BudgetRow, SharedAllocation, SharedShareRow } from './rows';
import { divHalfUp } from './formulas';

// Shared budget costs (David, 12/9/2026: "offer shared budget items across llc's too"). A
// shared item is entered once for a year and split across the LLCs that carry it: by typed
// percents, evenly, or by each LLC's planned sales. Each LLC's share is read into its own
// budget as one more overhead expense, so its rates and prices carry it. The split is exact:
// whole cents by largest remainder, so the shares always add back to the amount.

export interface Weight {
  businessId: string;
  /** Percent hundredths, one each, or planned sales in cents, by the item's split. */
  weight: bigint;
}

/**
 * An amount split by weights into whole cents that add back to it. Each share is rounded
 * down, then the cents left over go one at a time to the largest remainders (ties in the
 * order given). No weights, or weights that add to zero, split nothing.
 */
export function splitCents(amountCents: bigint, weights: readonly Weight[]): Map<string, bigint> {
  const out = new Map<string, bigint>();
  const total = weights.reduce((t, w) => t + w.weight, 0n);
  if (total <= 0n) return out;
  const parts = weights.map((w, i) => ({
    id: w.businessId,
    i,
    floor: (amountCents * w.weight) / total,
    rest: (amountCents * w.weight) % total,
  }));
  let left = amountCents - parts.reduce((t, p) => t + p.floor, 0n);
  const order = [...parts].sort((a, b) =>
    a.rest === b.rest ? a.i - b.i : a.rest > b.rest ? -1 : 1,
  );
  for (const p of order) {
    if (left <= 0n) break;
    p.floor += 1n;
    left -= 1n;
  }
  for (const p of parts) out.set(p.id, p.floor);
  return out;
}

/** A weight as a percent of the whole with four places ("33.3333"), half up. */
export function sharePercentText(weight: bigint, total: bigint): string {
  if (total <= 0n) return '0.0000';
  const units = divHalfUp(weight * 1000000n, total);
  return `${units / 10000n}.${(units % 10000n).toString().padStart(4, '0')}`;
}

/** The weights of an item: its included LLCs, weighed by the item's split. */
export function weightsOf(
  allocation: SharedAllocation,
  shares: readonly SharedShareRow[],
  salesByLlc: ReadonlyMap<string, bigint>,
): Weight[] {
  return shares
    .filter((s) => s.included)
    .map((s) => ({
      businessId: s.businessId,
      weight:
        allocation === 'equal'
          ? 1n
          : allocation === 'sales'
            ? (salesByLlc.get(s.businessId) ?? 0n)
            : percentHundredths(s.percent),
    }));
}

function percentHundredths(text: string | null): bigint {
  const m = /^(\d{1,3})(?:\.(\d{1,2}))?$/.exec((text ?? '').trim());
  if (!m) return 0n;
  return BigInt(m[1] ?? '0') * 100n + BigInt((m[2] ?? '').padEnd(2, '0') || '0');
}

/** The budget an LLC plans a year with: its Active one, else its newest draft. */
export function budgetInForce(
  budgets: readonly BudgetRow[],
  businessId: string,
  year: number,
): BudgetRow | null {
  const own = budgets.filter(
    (b) => b.businessId === businessId && b.budgetYear === year && b.status !== 'archived',
  );
  return own.find((b) => b.status === 'active') ?? own[0] ?? null;
}

export const NO_SALES_TO_SPLIT =
  'None of these businesses has planned sales for the year yet, so there is nothing to split by.';
export const NO_SHARES = 'Pick the businesses that share this cost.';

export const SHARED_PREFIX = 'shared:';

export function isSharedLine(line: { id: string }): boolean {
  return line.id.startsWith(SHARED_PREFIX);
}

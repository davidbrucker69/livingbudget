export interface TransferCandidate {
  id: string;
  accountId: string;
  postedDate: string;
  amountCents: bigint;
}

const dayNo = (d: string) => Math.floor(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 86_400_000);

/**
 * Pairs of the user's own transactions that are one transfer: same amount, opposite sign,
 * different accounts, within maxDays. Each transaction pairs at most once; closest dates
 * pair first, ties by id, so the result is deterministic. Returns the ids to flag.
 */
export function detectTransfers(txns: readonly TransferCandidate[], maxDays = 3): Set<string> {
  const outs = txns.filter((t) => t.amountCents < 0n);
  const ins = txns.filter((t) => t.amountCents > 0n);
  const pairs: { a: TransferCandidate; b: TransferCandidate; gap: number }[] = [];
  for (const a of outs) {
    for (const b of ins) {
      if (b.accountId === a.accountId || b.amountCents !== -a.amountCents) continue;
      const gap = Math.abs(dayNo(a.postedDate) - dayNo(b.postedDate));
      if (gap <= maxDays) pairs.push({ a, b, gap });
    }
  }
  pairs.sort((x, y) => x.gap - y.gap || (x.a.id + x.b.id).localeCompare(y.a.id + y.b.id));
  const used = new Set<string>();
  for (const p of pairs) {
    if (used.has(p.a.id) || used.has(p.b.id)) continue;
    used.add(p.a.id);
    used.add(p.b.id);
  }
  return used;
}

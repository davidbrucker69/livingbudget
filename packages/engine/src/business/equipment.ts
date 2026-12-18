import type { BudgetEquipmentLineRow } from './rows';
import { annualRecoveryPerUnit, equipmentRate, percentRatio, ZERO, type Ratio } from './formulas';

// Company budget equipment (spec 4.6): each line's yearly recovery, owning and operating
// cost, and its hourly and daily cost and sell rate. Pure. A line missing an input has no
// amount and says which input, never zero dollars. Paid off machines are included like any
// other: the owned calculator works from replacement cost, not what the machine is worth.

const big = (v: string | null): bigint | null => (v === null ? null : BigInt(v));
const s = (v: bigint | null): string | null => (v === null ? null : v.toString());

export interface EquipmentLineView {
  id: string;
  name: string;
  kind: 'job' | 'overhead';
  calculator: BudgetEquipmentLineRow['calculator'];
  /** Set when the line is a member of a group line (its amount is in the group). */
  groupLineId: string | null;
  annualPerUnitCents: string | null;
  annualRecoveryCents: string | null;
  annualOwningOperatingCents: string | null;
  costPerHourCents: string | null;
  costPerDayCents: string | null;
  sellPerHourCents: string | null;
  sellPerDayCents: string | null;
  reason: string | null;
}

export interface EquipmentTotals {
  lines: EquipmentLineView[];
  /** Null when the budget has no job lines (the typed step 5 total is used then). */
  jobCents: bigint | null;
  overheadCents: bigint;
}

function missingText(l: BudgetEquipmentLineRow): string {
  if (l.calculator === 'owned') return 'Add the replacement cost and the full life in years.';
  if (l.calculator === 'leased') return 'Add the monthly payment and the months in use this year.';
  if (l.calculator === 'custom') return 'Add the yearly amount.';
  return 'Add members to this group.';
}

/**
 * Every active line worked out. Overhead share and margin come from the budget once its
 * recovery method and target are set; without them only the costs show.
 */
export function workOutEquipment(
  rows: readonly BudgetEquipmentLineRow[],
  overheadShare: Ratio | null,
  margin: Ratio | null,
): EquipmentTotals {
  const active = rows.filter((r) => r.active);
  const perUnit = new Map<string, bigint | null>();
  const unitOf = (l: BudgetEquipmentLineRow): bigint | null =>
    annualRecoveryPerUnit({
      calculator: l.calculator,
      quantity: l.quantity,
      replacementCostCents: big(l.replacementCostCents),
      resaleCents: big(l.resaleCents) ?? 0n,
      lifeYears: l.lifeYears,
      inflation: l.inflationPercent ? (percentRatio(l.inflationPercent) ?? ZERO) : ZERO,
      monthlyPaymentCents: big(l.monthlyPaymentCents),
      monthsInUse: l.monthsInUse,
      customAnnualCents: big(l.customAnnualCents),
      memberAnnualCents: [],
    });
  for (const l of active.filter((x) => x.calculator !== 'group')) perUnit.set(l.id, unitOf(l));
  for (const g of active.filter((x) => x.calculator === 'group')) {
    const members = active.filter((m) => m.groupLineId === g.id);
    const amounts = members.map((m) => {
      const u = perUnit.get(m.id) ?? null;
      return u === null ? null : u * BigInt(m.quantity);
    });
    perUnit.set(
      g.id,
      members.length === 0 || amounts.some((a) => a === null)
        ? null
        : (amounts as bigint[]).reduce((t, a) => t + a, 0n),
    );
  }
  let job: bigint | null = null;
  let overhead = 0n;
  const lines = active.map((l): EquipmentLineView => {
    const unit = perUnit.get(l.id) ?? null;
    const member = l.groupLineId !== null && active.some((g) => g.id === l.groupLineId);
    const base = {
      id: l.id,
      name: l.name,
      kind: l.kind,
      calculator: l.calculator,
      groupLineId: member ? l.groupLineId : null,
      annualPerUnitCents: s(unit),
    };
    if (unit === null) {
      if (!member && l.kind === 'job') job = job ?? 0n;
      return {
        ...base,
        annualRecoveryCents: null,
        annualOwningOperatingCents: null,
        costPerHourCents: null,
        costPerDayCents: null,
        sellPerHourCents: null,
        sellPerDayCents: null,
        reason: missingText(l),
      };
    }
    const rate = equipmentRate(
      unit,
      l.quantity,
      {
        maintenanceCents: big(l.maintenanceCents) ?? 0n,
        insuranceCents: big(l.insuranceCents) ?? 0n,
        licenseCents: big(l.licenseCents) ?? 0n,
        fuelCents: big(l.fuelCents) ?? 0n,
      },
      l.kind === 'job' ? l.billableHours : null,
      l.hoursPerDay,
      overheadShare,
      margin,
    );
    if (!member) {
      if (l.kind === 'job') job = (job ?? 0n) + rate.annualOwningOperatingCents;
      else overhead += rate.annualOwningOperatingCents;
    }
    const reason = member
      ? 'In its group.'
      : l.kind === 'overhead'
        ? 'Overhead equipment: its cost is in overhead, so it is not offered on estimates.'
        : rate.costPerHourCents === null
          ? 'Add billable hours (the hours you will put on estimates).'
          : rate.sellPerHourCents === null
            ? 'Finish the budget steps to work out the sell rate.'
            : null;
    return {
      ...base,
      annualRecoveryCents: s(rate.annualRecoveryCents),
      annualOwningOperatingCents: s(rate.annualOwningOperatingCents),
      costPerHourCents: member ? null : s(rate.costPerHourCents),
      costPerDayCents: member ? null : s(rate.costPerDayCents),
      sellPerHourCents: member || l.kind === 'overhead' ? null : s(rate.sellPerHourCents),
      sellPerDayCents: member || l.kind === 'overhead' ? null : s(rate.sellPerDayCents),
      reason,
    };
  });
  return { lines, jobCents: job, overheadCents: overhead };
}

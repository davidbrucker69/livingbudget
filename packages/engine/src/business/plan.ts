import type {
  BudgetDivisionRow,
  BudgetLaborLineRow,
  BudgetOverheadLineRow,
  BudgetEquipmentLineRow,
  BudgetRow,
} from './rows';
import { workOutEquipment } from './equipment';
import {
  below,
  divHalfUp,
  fieldPayroll,
  forecastPlan,
  itemSell,
  laborLineTotals,
  laborSellRate,
  marginFor,
  multiplierRatio,
  overheadRecovery,
  overheadShareFor,
  percentRatio,
  ratioPercentStored,
  ratioPercentText,
  shareOf,
  timesOnePlus,
  type BurdenInput,
  type LaborLine,
  type Ratio,
  type Recovery,
  type RecoveryMethod,
  type RecoveryProblem,
} from './formulas';

// Company budget: the whole plan worked out from the stored rows (spec sections 3.2 and 4).
// Pure: it reads nothing and writes nothing. Every missing input is named in plain words as
// a step to finish, never filled with a made up figure.

export interface PlanRole {
  id: string;
  name: string;
  active: boolean;
  /** The role's own average wage (0081), the fallback when the budget has no row for it. */
  averageWageCents: string | null;
}

export interface PlanInputs {
  budget: BudgetRow;
  divisions: readonly BudgetDivisionRow[];
  labor: readonly BudgetLaborLineRow[];
  overhead: readonly BudgetOverheadLineRow[];
  roles: readonly PlanRole[];
  /** The company target margin (0081 company_labor_settings), decimal text or null. */
  targetMarginPercent: string | null;
  /** Equipment lines (0087). With job lines, their total replaces the typed step 5 total. */
  equipment?: readonly BudgetEquipmentLineRow[];
}

export interface Missing {
  step: number;
  text: string;
}

const big = (v: string | null | undefined): bigint => (v ? BigInt(v) : 0n);
const s = (v: bigint | null): string | null => (v === null ? null : v.toString());
const pctText = (r: Ratio | null): string | null => (r ? ratioPercentText(r) : null);

export const RECOVERY_PROBLEM_TEXT: Record<RecoveryProblem, string> = {
  no_field_hours: 'Add field labor hours, so overhead can be spread across them.',
  no_field_payroll: 'Add field labor wages, so the rest of overhead can go on labor.',
  no_job_costs: 'Add job costs (labor, equipment, materials or subs) to spread overhead over.',
  shares_over_overhead:
    'The percents typed for materials, equipment and subs already recover more than total overhead. Lower them.',
  missing_shares: 'Type the overhead percents for materials, equipment and subs.',
  no_sales: 'Enter the sales you plan for the year, so overhead can be read as a share of them.',
  no_target_margin: 'Enter the target net profit margin.',
  sales_share_too_high:
    'Overhead and the target margin together take all of the planned sales. Raise the sales, lower overhead or lower the target.',
  missing_markup: 'Type the markup on cost.',
  missing_gross_margin: 'Type the target gross margin, less than 100%.',
};

/** The method a budget prices with: one of the three typed later (0174), else the first three. */
export function methodOf(b: BudgetRow): RecoveryMethod | null {
  return b.estimateMethod ?? b.recoveryMethod;
}

function laborLineOf(l: BudgetLaborLineRow): LaborLine {
  return {
    payType: l.payType,
    headcount: l.headcount,
    hoursPerPerson: l.hoursPerPerson,
    overtimeHoursPerPerson: l.overtimeHoursPerPerson,
    wageCents: l.wageCents === null ? null : BigInt(l.wageCents),
    salaryCents: l.salaryCents === null ? null : BigInt(l.salaryCents),
    bonusCents: BigInt(l.bonusCents),
  };
}

function burdenOf(b: BudgetRow): BurdenInput | null {
  if (b.burdenMode === 'calculator') {
    const parts = [
      b.burdenPayrollTaxesCents,
      b.burdenWorkersCompCents,
      b.burdenUnemploymentCents,
      b.burdenBenefitsCents,
    ];
    if (parts.every((p) => p === null)) return null;
    return { kind: 'calculator', costsCents: parts.reduce((t, p) => t + big(p), 0n) };
  }
  if (b.burdenMode === 'estimate' && b.burdenEstimatePercent !== null) {
    const r = percentRatio(b.burdenEstimatePercent);
    return r ? { kind: 'estimate', percent: r } : null;
  }
  return null;
}

/** The whole plan: totals, the forecast P&L, overhead recovery, rates and what is missing. */
export function workOutPlan(input: PlanInputs) {
  const { budget: b } = input;
  const missing: Missing[] = [];
  const incomplete: string[] = [];

  // Step 3: sales.
  const divisions = input.divisions.filter((d) => d.active);
  const divisionSales = divisions.reduce((t, d) => t + big(d.forecastSalesCents), 0n);
  const priorKnown = divisions.some((d) => d.priorSalesCents !== null);
  const priorSales = divisions.reduce((t, d) => t + big(d.priorSalesCents), 0n);
  const adjustment = big(b.pricingAdjustmentCents);
  const revenue = divisionSales + adjustment;
  if (divisions.length === 0) missing.push({ step: 2, text: 'Add at least one kind of work.' });
  if (divisionSales <= 0n)
    missing.push({ step: 3, text: 'Enter the sales you plan for the year.' });

  // Step 4: field labor.
  const overtime = b.overtimeMultiplier ? multiplierRatio(b.overtimeMultiplier) : null;
  const labor = input.labor.filter((l) => l.active);
  const lines = labor.map(laborLineOf);
  const needsOvertime = labor.some((l) => l.payType === 'hourly' && l.overtimeHoursPerPerson > 0);
  if (needsOvertime && !overtime) {
    missing.push({ step: 4, text: 'Enter the overtime multiplier for the overtime hours.' });
  }
  const unpriced = labor.filter(
    (l) =>
      l.headcount > 0 &&
      ((l.payType === 'hourly' && l.wageCents === null) ||
        (l.payType === 'salary' && l.salaryCents === null)),
  );
  for (const l of unpriced) {
    missing.push({
      step: 4,
      text: `Enter the ${l.payType === 'hourly' ? 'wage' : 'salary'} for ${l.roleName}.`,
    });
  }
  const burden = burdenOf(b);
  const payroll = fieldPayroll(lines, overtime, burden);
  if (payroll.fieldHours <= 0n) {
    missing.push({
      step: 4,
      text: 'Add field labor: head count and hours per person for each role.',
    });
  }
  if (!burden || !payroll.burden) {
    missing.push({ step: 4, text: 'Work out labor burden, or type a starting estimate.' });
  }
  if (b.burdenMode === 'estimate') {
    incomplete.push(
      'Labor burden is a starting estimate until the burden calculator is filled in.',
    );
  }

  // Steps 5 and 6: equipment, rentals, materials and subs.
  // Equipment lines first with no overhead share: their yearly costs do not depend on it.
  const equipmentCosts = workOutEquipment(input.equipment ?? [], null, null);
  const equipment = equipmentCosts.jobCents ?? big(b.jobEquipmentCents);
  const rentals = big(b.rentalsCents);
  const materials = divisions.reduce((t, d) => t + big(d.materialsCents), 0n);
  const subs = divisions.reduce((t, d) => t + big(d.subsCents), 0n);
  if (equipmentCosts.jobCents === null && b.jobEquipmentCents === null) {
    incomplete.push('Job equipment is not entered yet.');
  }
  if (
    equipmentCosts.lines.some(
      (l) => l.kind === 'job' && !l.groupLineId && l.reason && !l.annualRecoveryCents,
    )
  ) {
    incomplete.push('A job equipment line is missing an input.');
  }
  if (divisions.every((d) => d.materialsCents === null && d.subsCents === null)) {
    incomplete.push('Materials and subcontractors are not entered yet.');
  }

  // Step 7: overhead.
  const overhead = input.overhead.filter((o) => o.active);
  const expenses = overhead.filter((o) => o.kind === 'expense');
  const wages = overhead.filter((o) => o.kind === 'wage');
  const ohEquipment = overhead.filter((o) => o.kind === 'equipment');
  const sum = (rows: readonly BudgetOverheadLineRow[]) =>
    rows.reduce((t, o) => t + BigInt(o.amountCents), 0n);
  const expenseCents = sum(expenses);
  const wageCents = sum(wages);
  const ohEquipmentCents = sum(ohEquipment) + equipmentCosts.overheadCents;
  const ohBurden = b.overheadBurdenPercent ? percentRatio(b.overheadBurdenPercent) : null;
  const ohWagesLoaded = ohBurden ? timesOnePlus(wageCents, ohBurden) : wageCents;
  if (wageCents > 0n && !ohBurden) {
    missing.push({ step: 7, text: 'Enter the labor burden % for overhead staff.' });
  }
  const owner = overhead.find((o) => o.ownerPay);
  if (!owner || BigInt(owner.amountCents) <= 0n) {
    missing.push({ step: 7, text: "Enter the owner's pay, even if the owner takes draws." });
  }
  const overheadCents = expenseCents + ohWagesLoaded + ohEquipmentCents;
  if (overheadCents <= 0n) missing.push({ step: 7, text: 'Enter the overhead for the year.' });

  // Step 8: unbillable and target.
  const unbillable = b.unbillablePercent ? percentRatio(b.unbillablePercent) : null;
  if (!unbillable) missing.push({ step: 8, text: 'Enter the unbillable % of field hours.' });
  const margin = input.targetMarginPercent ? percentRatio(input.targetMarginPercent) : null;
  const method = methodOf(b);
  // A typed markup or gross margin holds the profit itself, so the target is not asked for.
  const ownsProfit = method === 'markup_on_cost' || method === 'target_margin';
  if (!margin && !ownsProfit) {
    missing.push({ step: 8, text: 'Enter the target net profit margin.' });
  }

  // Step 9: overhead recovery.
  const costs = {
    fieldPayrollCents: payroll.fieldPayrollCents,
    equipmentCents: equipment,
    materialsCents: materials,
    subsCents: subs,
    rentalsCents: rentals,
  };
  let recovery: Recovery | null = null;
  if (!method) {
    missing.push({ step: 9, text: 'Pick how overhead is recovered.' });
  } else {
    const shares =
      method === 'split' &&
      b.splitMaterialsPercent !== null &&
      b.splitEquipmentPercent !== null &&
      b.splitSubsPercent !== null
        ? {
            materials: percentRatio(b.splitMaterialsPercent) as Ratio,
            equipment: percentRatio(b.splitEquipmentPercent) as Ratio,
            subs: percentRatio(b.splitSubsPercent) as Ratio,
          }
        : null;
    const r = overheadRecovery(method, overheadCents, payroll.fieldHours, costs, shares, {
      revenueCents: revenue,
      targetMargin: margin,
      markup: b.methodMarkupPercent ? percentRatio(b.methodMarkupPercent) : null,
      grossMargin: b.methodMarginPercent ? percentRatio(b.methodMarginPercent) : null,
    });
    if ('problem' in r) missing.push({ step: 9, text: RECOVERY_PROBLEM_TEXT[r.problem] });
    else recovery = r;
  }

  // Step 10: the forecast P&L.
  const plan = forecastPlan({
    revenueCents: revenue,
    costs,
    overheadCents,
    fieldHours: payroll.fieldHours,
    unbillable,
  });
  // The margin the prices divide by: the method's own, else the company target.
  const priceMargin = recovery ? marginFor(recovery, margin) : null;
  const belowTarget = !!(margin && plan.netMargin && below(plan.netMargin, margin));
  const shortCents =
    belowTarget && margin && revenue > 0n
      ? // The net profit the target asks of these sales, less the plan's net profit.
        (revenue * margin.n) / margin.d - plan.netProfitCents
      : null;

  // Labor sell rates by role (4.5), when every input is there.
  const roleRates = input.roles
    .filter((r) => r.active)
    .map((role) => {
      const rows = labor.filter((l) => l.roleId === role.id);
      let wage: bigint | null = null;
      let source: 'budget' | 'role' | 'none' = 'none';
      let pay = 0n;
      let hours = 0n;
      for (const l of rows) {
        const t = laborLineTotals(laborLineOf(l), overtime);
        pay += t.payCents;
        hours += t.hours;
      }
      if (hours > 0n) {
        // 4.2: the role's regular and overtime dollars over all its hours.
        wage = divHalfUp(pay, hours);
        source = 'budget';
      } else if (role.averageWageCents !== null) {
        wage = BigInt(role.averageWageCents);
        source = 'role';
      }
      const rate =
        wage !== null && payroll.burden && unbillable && recovery && priceMargin
          ? laborSellRate(wage, payroll.burden, unbillable, recovery, priceMargin)
          : null;
      return {
        roleId: role.id,
        name: role.name,
        wageSource: source,
        rate: rate
          ? {
              wageCents: s(rate.wageCents) as string,
              loadedPayrollCents: s(rate.loadedPayrollCents) as string,
              loadedBillableCents: s(rate.loadedBillableCents) as string,
              overheadCents: s(rate.overheadCents) as string,
              breakevenCents: s(rate.breakevenCents) as string,
              sellCents: s(rate.sellCents) as string,
              profitCents: s(rate.profitCents) as string,
            }
          : null,
        reason:
          wage === null
            ? 'Add this role to field labor, or give it an average wage on Company labor.'
            : rate
              ? null
              : 'Finish the budget steps to work out this rate.',
      };
    });

  // Equipment rates (4.6), now that the overhead share and margin are known.
  const equipmentRates = workOutEquipment(
    input.equipment ?? [],
    recovery ? overheadShareFor(recovery, 'equipment') : null,
    priceMargin,
  );

  // A worked material example (4.7) for the review: a 100.00 cost at this budget.
  const exampleCost = 10000n;
  const materialExample =
    recovery && priceMargin
      ? itemSell(exampleCost, overheadShareFor(recovery, 'materials'), priceMargin)
      : null;

  const recoveryView = recovery
    ? recovery.method === 'labor_hours'
      ? {
          method: recovery.method,
          overheadCents: s(recovery.overheadCents),
          perLaborHourCents: s(recovery.perLaborHourCents),
        }
      : recovery.method === 'split'
        ? {
            method: recovery.method,
            overheadCents: s(recovery.overheadCents),
            onMaterialsCents: s(recovery.onMaterialsCents),
            onEquipmentCents: s(recovery.onEquipmentCents),
            onSubsCents: s(recovery.onSubsCents),
            remainingForLaborCents: s(recovery.remainingForLaborCents),
            laborPercent: pctText(recovery.laborPercent),
          }
        : recovery.method === 'job_costs'
          ? {
              method: recovery.method,
              overheadCents: s(recovery.overheadCents),
              jobCostsCents: s(recovery.jobCostsCents),
              percent: pctText(recovery.percent),
            }
          : recovery.method === 'percent_of_sales'
            ? {
                method: recovery.method,
                overheadCents: s(recovery.overheadCents),
                revenueCents: s(recovery.revenueCents),
                ofSales: pctText(recovery.ofSales),
                percent: pctText(recovery.percent),
                share: `${recovery.percent.n}/${recovery.percent.d}`,
              }
            : recovery.method === 'markup_on_cost'
              ? {
                  method: recovery.method,
                  overheadCents: s(recovery.overheadCents),
                  percent: pctText(recovery.percent),
                  share: `${recovery.percent.n}/${recovery.percent.d}`,
                }
              : {
                  method: recovery.method,
                  overheadCents: s(recovery.overheadCents),
                  grossMargin: pctText(recovery.margin),
                  share: `${recovery.margin.n}/${recovery.margin.d}`,
                }
    : null;

  return {
    sales: {
      divisionSalesCents: s(divisionSales),
      pricingAdjustmentCents: s(adjustment),
      revenueCents: s(revenue),
      priorSalesCents: priorKnown ? s(priorSales) : null,
      yearOverYear:
        priorKnown && priorSales > 0n ? pctText({ n: revenue - priorSales, d: priorSales }) : null,
    },
    labor: {
      totalWagesCents: s(payroll.totalWagesCents),
      totalBurdenCents: s(payroll.totalBurdenCents),
      fieldPayrollCents: s(payroll.fieldPayrollCents),
      fieldHours: s(payroll.fieldHours),
      burdenPercent: payroll.burden ? ratioPercentText(payroll.burden) : null,
      burdenIsEstimate: b.burdenMode === 'estimate',
    },
    costs: {
      jobEquipmentCents: s(equipment),
      rentalsCents: s(rentals),
      materialsCents: s(materials),
      subsCents: s(subs),
    },
    overhead: {
      expensesCents: s(expenseCents),
      wagesCents: s(wageCents),
      wagesWithBurdenCents: s(ohWagesLoaded),
      equipmentCents: s(ohEquipmentCents),
      totalCents: s(overheadCents),
      /** Overhead / Sales: not the same as an overhead markup on a cost base. */
      ofSales: pctText(shareOf(overheadCents, revenue)),
    },
    unbillablePercent: b.unbillablePercent,
    targetMarginPercent: input.targetMarginPercent,
    recovery: recoveryView,
    plan: {
      revenueCents: s(plan.revenueCents),
      jobCostsCents: s(plan.jobCostsCents),
      grossProfitCents: s(plan.grossProfitCents),
      overheadCents: s(plan.overheadCents),
      netProfitCents: s(plan.netProfitCents),
      netMargin: pctText(plan.netMargin),
      ofSales: {
        jobCosts: pctText(shareOf(plan.jobCostsCents, plan.revenueCents)),
        grossProfit: pctText(revenue > 0n ? { n: plan.grossProfitCents, d: revenue } : null),
        overhead: pctText(shareOf(plan.overheadCents, plan.revenueCents)),
      },
      billableHoursTenths: s(plan.billableHoursTenths),
      revenuePerManHourCents: s(plan.revenuePerManHourCents),
      throughputCents: s(plan.throughputCents),
      throughputPerHourCents: s(plan.throughputPerHourCents),
      belowTarget,
      shortCents: s(shortCents),
    },
    roleRates,
    equipment: equipmentRates.lines,
    materialExample: materialExample
      ? {
          costCents: s(materialExample.costCents),
          overheadCents: s(materialExample.overheadCents),
          sellCents: s(materialExample.sellCents),
          profitCents: s(materialExample.profitCents),
        }
      : null,
    missing,
    incomplete,
    ready: missing.length === 0,
    /** Stored margin used by the rates (two places), for the role rate rows. */
    marginStored: priceMargin ? ratioPercentStored(priceMargin) : null,
  };
}

export type WorkedPlan = ReturnType<typeof workOutPlan>;

export type PricedType = 'materials' | 'equipment' | 'subs' | 'rentals';

export interface BudgetPricing {
  method: RecoveryMethod;
  margin: Ratio;
  share: Record<PricedType, Ratio>;
}

/**
 * The overhead share of each bought cost type and the margin of a worked plan (4.7), or
 * null when the plan cannot price yet. Read from the plan's own figures, so a price is
 * always the plan's math.
 */
export function pricingOf(input: PlanInputs, plan: WorkedPlan): BudgetPricing | null {
  const r = plan.recovery;
  const target = input.targetMarginPercent ? percentRatio(input.targetMarginPercent) : null;
  if (!r) return null;
  const zero: Ratio = { n: 0n, d: 1n };
  const exact = (text: string): Ratio => {
    const [n, d] = text.split('/');
    return { n: BigInt(n ?? '0'), d: BigInt(d ?? '1') };
  };
  if (r.method === 'markup_on_cost' || r.method === 'percent_of_sales') {
    const all = exact(r.share);
    const m = r.method === 'markup_on_cost' ? zero : target;
    if (!m) return null;
    return {
      method: r.method,
      margin: m,
      share: { materials: all, equipment: all, subs: all, rentals: all },
    };
  }
  if (r.method === 'target_margin') {
    return {
      method: r.method,
      margin: exact(r.share),
      share: { materials: zero, equipment: zero, subs: zero, rentals: zero },
    };
  }
  const margin = target;
  if (!margin) return null;
  if (r.method === 'labor_hours') {
    return {
      method: r.method,
      margin,
      share: { materials: zero, equipment: zero, subs: zero, rentals: zero },
    };
  }
  if (r.method === 'split') {
    const b = input.budget;
    const of = (v: string | null) => (v ? (percentRatio(v) ?? zero) : zero);
    return {
      method: r.method,
      margin,
      share: {
        materials: of(b.splitMaterialsPercent),
        equipment: of(b.splitEquipmentPercent),
        subs: of(b.splitSubsPercent),
        rentals: zero,
      },
    };
  }
  const all: Ratio = { n: BigInt(r.overheadCents ?? '0'), d: BigInt(r.jobCostsCents ?? '1') };
  return {
    method: r.method,
    margin,
    share: { materials: all, equipment: all, subs: all, rentals: zero },
  };
}

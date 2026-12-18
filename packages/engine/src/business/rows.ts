// Row shapes the engine reads. Copied from the Werks database layer (packages/db) so the
// engine needs no database: an adapter maps its own tables onto these. Money is integer
// cents as whole number text, percents as decimal text, as the Werks rows carry them.

export type BudgetStatus = 'draft' | 'active' | 'archived';
export type BudgetRecoveryMethod = 'labor_hours' | 'split' | 'job_costs';
/** The three methods of 0174, held in their own column (recovery_method keeps its 0086 check). */
export type BudgetEstimateMethod = 'percent_of_sales' | 'markup_on_cost' | 'target_margin';

/** The wizard inputs of a budget, as stored. Every one may be unset. */
export interface BudgetInputs {
  overtimeMultiplier: string | null;
  burdenMode: 'calculator' | 'estimate' | null;
  burdenPayrollTaxesCents: string | null;
  burdenWorkersCompCents: string | null;
  burdenUnemploymentCents: string | null;
  burdenBenefitsCents: string | null;
  burdenEstimatePercent: string | null;
  overheadBurdenPercent: string | null;
  jobEquipmentCents: string | null;
  rentalsCents: string | null;
  pricingAdjustmentCents: string | null;
  unbillablePercent: string | null;
  recoveryMethod: BudgetRecoveryMethod | null;
  splitMaterialsPercent: string | null;
  splitEquipmentPercent: string | null;
  splitSubsPercent: string | null;
  /** 0174: set when the budget prices by one of the three later methods; wins over recoveryMethod. */
  estimateMethod: BudgetEstimateMethod | null;
  methodMarkupPercent: string | null;
  methodMarginPercent: string | null;
}

export interface BudgetRow extends BudgetInputs {
  id: string;
  businessId: string;
  businessName: string;
  budgetYear: number;
  name: string;
  status: BudgetStatus;
  wizardStep: number;
  activatedAt: string | null;
  archivedAt: string | null;
  updatedAt: string;
}

export interface BudgetDivisionRow {
  id: string;
  name: string;
  moduleKey: string | null;
  usedOnEstimates: boolean;
  position: number;
  forecastSalesCents: string | null;
  priorSalesCents: string | null;
  materialsCents: string | null;
  subsCents: string | null;
  active: boolean;
}

export interface BudgetLaborLineRow {
  id: string;
  roleId: string;
  roleName: string;
  payType: 'hourly' | 'salary';
  headcount: number;
  hoursPerPerson: number;
  overtimeHoursPerPerson: number;
  wageCents: string | null;
  salaryCents: string | null;
  bonusCents: string;
  active: boolean;
}

export type OverheadKind = 'expense' | 'wage' | 'equipment';

export interface BudgetOverheadLineRow {
  id: string;
  kind: OverheadKind;
  name: string;
  /** The line's amount: typed, or worked out from the person's pay when a person fills it. */
  amountCents: string;
  ownerPay: boolean;
  active: boolean;
  /** 0226: the person who fills this wage line, when one does. */
  personId?: string | null;
  personName?: string | null;
  /** 0226: the person's last day, when they left or are leaving. */
  leftOn?: string | null;
  keepForReplacement?: boolean;
  replacementFrom?: string | null;
  /** 0226: the part of the amount that is a placeholder for a replacement. */
  placeholderCents?: string;
}

export type EquipmentKind = 'job' | 'overhead';
export type EquipmentCalc = 'owned' | 'leased' | 'group' | 'custom';

export interface BudgetEquipmentLineRow {
  id: string;
  unitId: string | null;
  groupLineId: string | null;
  name: string;
  kind: EquipmentKind;
  calculator: EquipmentCalc;
  quantity: number;
  replacementCostCents: string | null;
  resaleCents: string | null;
  lifeYears: number | null;
  inflationPercent: string | null;
  monthlyPaymentCents: string | null;
  monthsInUse: number | null;
  customAnnualCents: string | null;
  maintenanceCents: string | null;
  insuranceCents: string | null;
  licenseCents: string | null;
  fuelCents: string | null;
  billableHours: number | null;
  hoursPerDay: number | null;
  active: boolean;
}

export type SharedAllocation = 'percent' | 'equal' | 'sales';

export interface SharedItemRow {
  id: string;
  budgetYear: number;
  name: string;
  annualAmountCents: string;
  allocation: SharedAllocation;
  active: boolean;
  updatedAt: string;
}

export interface SharedShareRow {
  itemId: string;
  businessId: string;
  included: boolean;
  percent: string | null;
}

export type LiveFrequency = 'weekly' | 'monthly' | 'quarterly';
export type LiveForecastMethod = 'trailing' | 'last_year_pattern';

export interface BudgetLiveSettings {
  liveOn: boolean;
  frequency: LiveFrequency;
  /** Weekly: 1 Monday to 7 Sunday. Monthly and quarterly: the day of the month, 1 to 28. */
  runDay: number;
  emailOwners: boolean;
  /** How the review forecasts the year (0281). */
  forecastMethod: LiveForecastMethod;
  /** The months of the books it looks back over, 1 to 24. */
  trailingMonths: number;
  /** The months it looks ahead, 1 to 12; null is the rest of the year. */
  forwardMonths: number | null;
  limits: LiveLimits;
  turnedOnBy: string | null;
  updatedAt: string | null;
}

/** When a review proposes (0281). Money is integer cents in text. */
export interface LiveLimits {
  reproposePct: number;
  salesPct: number;
  salesMinCents: string;
  overPct: number;
  underPct: number;
  lineMinCents: string;
  newLineMinCents: string;
  minMonths: number;
}

export const LIVE_LIMITS: LiveLimits = {
  reproposePct: 10,
  salesPct: 10,
  salesMinCents: '500000',
  overPct: 10,
  underPct: 20,
  lineMinCents: '100000',
  newLineMinCents: '100000',
  minMonths: 2,
};

/** Sum the dollar amounts currently shown on a landing checkup card. */
export function checkupMonthlyTotal(rows: readonly number[]): number {
  return rows.reduce((sum, amount) => sum + amount, 0);
}

export const PERSONAL_CHECKUP = {
  rent: 1850,
  groceries: 800,
  proposedGroceries: 930,
  utilities: 215,
} as const;

export const BUSINESS_CHECKUP = {
  overhead: 4200,
  fuel: 1850,
  proposedFuel: 2240,
  materials: 6400,
} as const;

export function personalCheckupTotal(groceries: number): number {
  return checkupMonthlyTotal([PERSONAL_CHECKUP.rent, groceries, PERSONAL_CHECKUP.utilities]);
}

export function businessCheckupTotal(fuel: number): number {
  return checkupMonthlyTotal([BUSINESS_CHECKUP.overhead, fuel, BUSINESS_CHECKUP.materials]);
}

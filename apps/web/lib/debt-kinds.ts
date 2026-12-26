/** Kinds of debt to pick from, and what each is called. */
export const HOUSEHOLD_DEBTS: [string, string][] = [
  ["credit_card", "Credit or store card"],
  ["car", "Car loan"],
  ["student", "Student loan"],
  ["medical", "Medical bill"],
  ["personal_loan", "Personal loan"],
  ["tax", "Taxes owed"],
  ["mortgage", "Mortgage"],
  ["other", "Something else"],
];
export const BUSINESS_DEBTS: [string, string][] = [
  ["business_loan", "Business loan"],
  ["line_of_credit", "Line of credit"],
  ["credit_card", "Credit card"],
  ["equipment", "Equipment or vehicle loan"],
  ["cash_advance", "Cash advance paid from sales"],
  ["tax", "Taxes owed"],
  ["vendor", "Vendor you are paying down"],
  ["mortgage", "Building mortgage"],
  ["other", "Something else"],
];
export const DEBT_LABEL: Record<string, string> = Object.fromEntries([...BUSINESS_DEBTS, ...HOUSEHOLD_DEBTS]);

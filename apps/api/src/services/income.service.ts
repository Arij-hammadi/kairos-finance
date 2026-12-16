import type { IncomeSettings, MonthlyCashflow } from '@kairos/shared';
import { User } from '../models/user.model.js';

/**
 * Income corrections (Step 12b). Kairos detects the income and the payday from the bank
 * data; the user can correct either one (irregular income, payday not visible in the data).
 * A correction replaces only what it covers: the spending averages stay detected.
 */

const NO_CORRECTION: IncomeSettings = { monthlyIncomeMinor: null, payday: null };

export async function loadIncomeSettings(userId: string): Promise<IncomeSettings> {
  const user = await User.findById(userId).select('manualIncomeMinor manualPayday').lean();
  if (!user) return NO_CORRECTION;
  return {
    monthlyIncomeMinor: user.manualIncomeMinor ?? null,
    payday: user.manualPayday ?? null,
  };
}

/**
 * The cash flow with the user's income instead of the detected one. Fixed costs and variable
 * spending still come from the bank, so the savings capacity is recomputed from them.
 * Pure: without a correction, or without enough history, the cash flow is returned unchanged.
 */
export function applyIncome(
  cashflow: MonthlyCashflow | null,
  settings: IncomeSettings,
): MonthlyCashflow | null {
  if (!cashflow || settings.monthlyIncomeMinor === null) return cashflow;
  const incomeMinor = settings.monthlyIncomeMinor;
  return {
    ...cashflow,
    incomeMinor,
    savingsCapacityMinor: incomeMinor - cashflow.fixedCostsMinor - cashflow.variableSpendingMinor,
  };
}

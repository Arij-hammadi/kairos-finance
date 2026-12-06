import { type SpendingCategory } from '@kairos/shared';

/** How spending categories are named to the user. */
export const CATEGORY_LABELS: Record<SpendingCategory, string> = {
  groceries: 'Groceries',
  restaurants: 'Restaurants and cafés',
  transport: 'Transport',
  shopping: 'Shopping',
  health: 'Health',
  entertainment: 'Going out and leisure',
  utilities: 'Utilities',
  telecom: 'Phone and internet',
  subscriptions: 'Subscriptions',
  housing: 'Housing',
  cash: 'Cash withdrawals',
  income: 'Income',
  savings: 'Savings',
};

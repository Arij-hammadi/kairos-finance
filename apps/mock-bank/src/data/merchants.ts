import type { TransactionChannel } from '@kairos/shared';

/** Ground-truth categories: used internally (dataset labels), never exposed by the bank API. */
export type SpendingCategory =
  | 'groceries'
  | 'restaurants'
  | 'transport'
  | 'shopping'
  | 'health'
  | 'entertainment'
  | 'utilities'
  | 'telecom'
  | 'subscriptions'
  | 'housing'
  | 'cash'
  | 'income'
  | 'savings';

export interface MerchantTemplate {
  name: string;
  /** Statement label; {city} and {month} are filled in by the generator. */
  label: string;
  category: SpendingCategory;
  channel: TransactionChannel;
  /** Amount range in millimes (1 TND = 1000). */
  minMinor: number;
  maxMinor: number;
}

/** Everyday spending, picked randomly by the generator. */
export const DISCRETIONARY_MERCHANTS: readonly MerchantTemplate[] = [
  {
    name: 'Carrefour',
    label: 'CB CARREFOUR {city}',
    category: 'groceries',
    channel: 'CARD',
    minMinor: 25_000,
    maxMinor: 180_000,
  },
  {
    name: 'Monoprix',
    label: 'CB MONOPRIX {city}',
    category: 'groceries',
    channel: 'CARD',
    minMinor: 15_000,
    maxMinor: 120_000,
  },
  {
    name: 'Magasin General',
    label: 'PAIEMENT MG {city}',
    category: 'groceries',
    channel: 'CARD',
    minMinor: 10_000,
    maxMinor: 90_000,
  },
  {
    name: 'Aziza',
    label: 'CB AZIZA {city}',
    category: 'groceries',
    channel: 'CARD',
    minMinor: 5_000,
    maxMinor: 40_000,
  },
  {
    name: 'Cafe Panorama',
    label: 'CB CAFE PANORAMA',
    category: 'restaurants',
    channel: 'CARD',
    minMinor: 4_000,
    maxMinor: 18_000,
  },
  {
    name: 'Pizzeria Bella',
    label: 'CB PIZZERIA BELLA {city}',
    category: 'restaurants',
    channel: 'CARD',
    minMinor: 15_000,
    maxMinor: 60_000,
  },
  {
    name: 'Restaurant Dar El Jeld',
    label: 'CB DAR EL JELD TUNIS',
    category: 'restaurants',
    channel: 'CARD',
    minMinor: 60_000,
    maxMinor: 180_000,
  },
  {
    name: 'Agil',
    label: 'CB STATION AGIL {city}',
    category: 'transport',
    channel: 'CARD',
    minMinor: 40_000,
    maxMinor: 120_000,
  },
  {
    name: 'Shell',
    label: 'CB SHELL {city}',
    category: 'transport',
    channel: 'CARD',
    minMinor: 40_000,
    maxMinor: 120_000,
  },
  {
    name: 'Bolt',
    label: 'BOLT.EU TRIP',
    category: 'transport',
    channel: 'CARD',
    minMinor: 6_000,
    maxMinor: 25_000,
  },
  {
    name: 'Zara',
    label: 'CB ZARA TUNISIA MALL',
    category: 'shopping',
    channel: 'CARD',
    minMinor: 40_000,
    maxMinor: 220_000,
  },
  {
    name: 'Jumia',
    label: 'JUMIA TN ORDER',
    category: 'shopping',
    channel: 'CARD',
    minMinor: 25_000,
    maxMinor: 250_000,
  },
  {
    name: 'Pharmacie Centrale',
    label: 'CB PHARMACIE {city}',
    category: 'health',
    channel: 'CARD',
    minMinor: 8_000,
    maxMinor: 90_000,
  },
  {
    name: 'Pathe Cinema',
    label: 'CB PATHE TUNIS CITY',
    category: 'entertainment',
    channel: 'CARD',
    minMinor: 12_000,
    maxMinor: 45_000,
  },
];

/** Monthly bills and subscriptions, booked on a fixed day of the month. */
export const RECURRING_BILLS: readonly (MerchantTemplate & { dayOfMonth: number })[] = [
  {
    name: 'Landlord',
    label: 'VIR LOYER {month}',
    category: 'housing',
    channel: 'TRANSFER',
    minMinor: 700_000,
    maxMinor: 700_000,
    dayOfMonth: 2,
  },
  {
    name: 'STEG',
    label: 'PRLV STEG FACTURE',
    category: 'utilities',
    channel: 'DIRECT_DEBIT',
    minMinor: 45_000,
    maxMinor: 110_000,
    dayOfMonth: 10,
  },
  {
    name: 'SONEDE',
    label: 'PRLV SONEDE EAU',
    category: 'utilities',
    channel: 'DIRECT_DEBIT',
    minMinor: 15_000,
    maxMinor: 35_000,
    dayOfMonth: 12,
  },
  {
    name: 'Ooredoo',
    label: 'PRLV OOREDOO FORFAIT',
    category: 'telecom',
    channel: 'DIRECT_DEBIT',
    minMinor: 35_000,
    maxMinor: 35_000,
    dayOfMonth: 5,
  },
  {
    name: 'Netflix',
    label: 'NETFLIX.COM',
    category: 'subscriptions',
    channel: 'CARD',
    minMinor: 32_000,
    maxMinor: 32_000,
    dayOfMonth: 15,
  },
  {
    name: 'Spotify',
    label: 'SPOTIFY P1A2B3',
    category: 'subscriptions',
    channel: 'CARD',
    minMinor: 9_000,
    maxMinor: 9_000,
    dayOfMonth: 18,
  },
  {
    name: 'California Gym',
    label: 'PRLV CALIFORNIA GYM',
    category: 'subscriptions',
    channel: 'DIRECT_DEBIT',
    minMinor: 80_000,
    maxMinor: 80_000,
    dayOfMonth: 1,
  },
];

/** Cities where a customer usually spends (Greater Tunis). */
export const HOME_CITIES = ['TUNIS', 'LA MARSA', 'ARIANA', 'LE BARDO', 'BEN AROUS'] as const;

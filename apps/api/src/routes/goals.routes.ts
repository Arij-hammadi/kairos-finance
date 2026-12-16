import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import type {
  BankAccount,
  BankTransaction,
  CategorySpending,
  CommitmentsResponse,
  ContributionResponse,
  FinancialStatus,
  GoalPreviewResponse,
  GoalResponse,
  GoalsResponse,
  GoalView,
  MonthlyCashflow,
  SpendingCategory,
} from '@kairos/shared';
import { acquireSignals } from '../lib/context-signals.js';
import { HttpError } from '../lib/http-error.js';
import { requireAuth } from '../middleware/require-auth.js';
import { requireCalmContext } from '../middleware/require-calm-context.js';
import { validateBody } from '../middleware/validate.js';
import { Goal, MAX_CONTRIBUTIONS_KEPT } from '../models/goal.model.js';
import {
  ANALYSIS_WINDOW_DAYS,
  getLinkedCustomerId,
  loadBankSnapshot,
  moveMoneyForGoal,
} from '../services/bank.service.js';
import { trackCommitments } from '../services/commitment-tracking.service.js';
import { applyIncome, loadIncomeSettings } from '../services/income.service.js';
import {
  COMFORTABLE_SHARE,
  computeMonthlyCashflow,
  feasibilityOf,
  planGoals,
  toIsoDay,
  type GoalFacts,
} from '../services/goal-planning.service.js';
import { MAX_REDUCTION, recommendCuts } from '../services/spending-advice.service.js';
import {
  enrichTransactions,
  summarizeSpendingByCategory,
} from '../services/transaction-insights.service.js';

/** Resource limits (OWASP API4): bounded goals per user and bounded amounts. */
const MAX_GOALS_PER_USER = 10;
const MAX_AMOUNT_MINOR = 10_000_000_000; // 10 million TND
const MAX_YEARS_AHEAD = 10;
/** Variable spending is compared over 30-day periods (same as GET /api/finance/spending). */
const SPENDING_PERIOD_DAYS = 30;
const ADJUSTABLE_CATEGORIES = Object.keys(MAX_REDUCTION) as [
  SpendingCategory,
  ...SpendingCategory[],
];

const amountSchema = z.number().int().min(1_000).max(MAX_AMOUNT_MINOR); // at least 1 TND
const nameSchema = z.string().trim().min(1).max(60);
const dateSchema = z.iso.date(); // YYYY-MM-DD

// Strict objects: unknown fields (userId, savedMinor in a PATCH...) are rejected, never
// silently copied into the database (mass assignment, OWASP API3).
const draftFields = {
  name: nameSchema,
  targetMinor: amountSchema,
  targetDate: dateSchema,
  savedMinor: z.number().int().min(0).max(MAX_AMOUNT_MINOR).default(0),
};
const savedBelowTarget = {
  check: (goal: { savedMinor: number; targetMinor: number }) => goal.savedMinor < goal.targetMinor,
  params: { message: 'must be lower than targetMinor', path: ['savedMinor'] },
};

/** A goal being planned: same rules as a new goal, nothing is stored. */
const previewSchema = z
  .strictObject(draftFields)
  .refine(savedBelowTarget.check, savedBelowTarget.params);

/** Spending limits accepted with the plan: only adjustable categories, each at most once. */
const commitmentsSchema = z
  .array(
    z.strictObject({
      category: z.enum(ADJUSTABLE_CATEGORIES),
      monthlyLimitMinor: z.number().int().min(0).max(MAX_AMOUNT_MINOR),
    }),
  )
  .max(ADJUSTABLE_CATEGORIES.length)
  .refine((items) => new Set(items.map((item) => item.category)).size === items.length, {
    message: 'each category at most once',
  })
  .default([]);

const createSchema = z
  .strictObject({ ...draftFields, commitments: commitmentsSchema })
  .refine(savedBelowTarget.check, savedBelowTarget.params);

const updateSchema = z
  .strictObject({ name: nameSchema, targetMinor: amountSchema, targetDate: dateSchema })
  .partial()
  .refine((patch) => Object.keys(patch).length > 0, { message: 'nothing to update' });

/** Positive = money put aside for the goal, negative = money taken back. */
const contributionSchema = z.strictObject({
  amountMinor: z
    .number()
    .int()
    .min(-MAX_AMOUNT_MINOR)
    .max(MAX_AMOUNT_MINOR)
    .refine((value) => value !== 0, { message: 'must not be 0' }),
});

type PreviewInput = z.infer<typeof previewSchema>;
type CreateInput = z.infer<typeof createSchema>;
type UpdateInput = z.infer<typeof updateSchema>;
type ContributionInput = z.infer<typeof contributionSchema>;

/** A target date must be in the future and within 10 years (UTC calendar days). */
function parseTargetDate(value: string, now: Date): Date {
  const date = new Date(`${value}T00:00:00Z`);
  const today = toIsoDay(now);
  const limit = new Date(now);
  limit.setUTCFullYear(limit.getUTCFullYear() + MAX_YEARS_AHEAD);
  if (value <= today || date > limit) {
    throw new HttpError(
      400,
      'validation_failed',
      `targetDate: must be after today and within ${MAX_YEARS_AHEAD} years`,
    );
  }
  return date;
}

/** Same 404 for "does not exist" and "belongs to someone else" (OWASP API1). */
function goalNotFound(): HttpError {
  return new HttpError(404, 'goal_not_found', 'Goal not found.');
}

function insufficientSavings(): HttpError {
  return new HttpError(
    409,
    'insufficient_savings',
    'You cannot take back more than is saved for this goal.',
  );
}

function requireValidId(id: string): void {
  if (!mongoose.isValidObjectId(id)) throw goalNotFound();
}

interface BankData {
  snapshot: { accounts: BankAccount[]; transactions: BankTransaction[] } | null;
  cashflow: MonthlyCashflow | null;
  financialStatus: FinancialStatus;
}

/** Bank data is optional: without it, goals still work and feasibility is "unknown". */
async function loadBankData(userId: string, now: Date): Promise<BankData> {
  try {
    const customerId = await getLinkedCustomerId(userId);
    const snapshot = await loadBankSnapshot(customerId, now);
    return {
      snapshot,
      cashflow: applyIncome(
        computeMonthlyCashflow(snapshot.accounts, snapshot.transactions, now),
        await loadIncomeSettings(userId),
      ),
      financialStatus: 'available',
    };
  } catch (err) {
    if (err instanceof HttpError && err.code === 'bank_not_linked') {
      return { snapshot: null, cashflow: null, financialStatus: 'bank_not_linked' };
    }
    if (err instanceof HttpError && err.status >= 500) {
      return { snapshot: null, cashflow: null, financialStatus: 'bank_unavailable' };
    }
    throw err;
  }
}

function toFacts(doc: {
  _id: unknown;
  targetMinor: number;
  savedMinor: number;
  initialSavedMinor: number;
  targetDate: Date;
  createdAt: Date;
}): GoalFacts {
  return {
    id: String(doc._id),
    targetMinor: doc.targetMinor,
    savedMinor: doc.savedMinor,
    initialSavedMinor: doc.initialSavedMinor,
    targetDate: doc.targetDate,
    createdAt: doc.createdAt,
  };
}

/** All the user's goals with a plan computed together (goals share the same capacity). */
async function buildGoalsResponse(userId: string, now: Date): Promise<GoalsResponse> {
  const [docs, { cashflow, financialStatus }] = await Promise.all([
    Goal.find({ userId }).sort({ targetDate: 1 }).lean(),
    loadBankData(userId, now),
  ]);

  const facts: GoalFacts[] = docs.map(toFacts);
  const { plans, totalRequiredMonthlyMinor } = planGoals(facts, cashflow, now);

  const goals: GoalView[] = docs.flatMap((doc) => {
    const plan = plans.get(String(doc._id));
    if (!plan) return [];
    return [
      {
        id: String(doc._id),
        name: doc.name,
        targetMinor: doc.targetMinor,
        savedMinor: doc.savedMinor,
        targetDate: toIsoDay(doc.targetDate),
        createdAt: doc.createdAt.toISOString(),
        plan,
        commitments: doc.commitments.map((item) => ({
          category: item.category as SpendingCategory,
          monthlyLimitMinor: item.monthlyLimitMinor,
        })),
      },
    ];
  });

  return { goals, cashflow, financialStatus, totalRequiredMonthlyMinor };
}

async function respondWithGoal(userId: string, goalId: string): Promise<GoalResponse> {
  const { goals } = await buildGoalsResponse(userId, new Date());
  const goal = goals.find((item) => item.id === goalId);
  if (!goal) throw goalNotFound();
  return { goal };
}

/** Savings goals (Step 10b). Every query is scoped to the authenticated user. */
export const goalsRouter = Router();
goalsRouter.use(requireAuth);

// Personal financial data: never stored by browsers or intermediate caches.
goalsRouter.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});

/**
 * The spending limits the user accepted (Step 11f), each compared with what was really spent
 * in that category over the last 30 days. Spending is only read when there is a limit.
 */
goalsRouter.get('/commitments', async (req, res) => {
  const userId = req.auth?.userId ?? '';
  const signals = acquireSignals(req);
  const now = signals.at;

  const [docs, bank] = await Promise.all([Goal.find({ userId }).lean(), loadBankData(userId, now)]);
  const { plans } = planGoals(docs.map(toFacts), bank.cashflow, now);
  const goals = docs.flatMap((doc) => {
    const plan = plans.get(String(doc._id));
    if (!plan) return [];
    const commitments = doc.commitments.map((item) => ({
      category: item.category as SpendingCategory,
      monthlyLimitMinor: item.monthlyLimitMinor,
    }));
    return [{ id: String(doc._id), name: doc.name, plan, commitments }];
  });

  let categories: CategorySpending[] | null = null;
  const anyLimit = goals.some((g) => g.plan.status !== 'achieved' && g.commitments.length > 0);
  if (anyLimit && bank.snapshot) {
    const enriched = await enrichTransactions(bank.snapshot.accounts, bank.snapshot.transactions, {
      now,
      days: ANALYSIS_WINDOW_DAYS,
      timezone: signals.effectiveTimezone,
      scoreAnomalies: false,
    });
    // Without the AI categorizer, the spending per category is unknown (same rule as the coach).
    if (enriched.models.categorizer) {
      categories = summarizeSpendingByCategory(enriched.transactions, now, SPENDING_PERIOD_DAYS);
    }
  }

  const body: CommitmentsResponse = {
    periodDays: SPENDING_PERIOD_DAYS,
    financialStatus: bank.financialStatus,
    spendingKnown: categories !== null,
    commitments: trackCommitments(goals, categories),
  };
  res.json(body);
});

goalsRouter.get('/', async (req, res) => {
  const body: GoalsResponse = await buildGoalsResponse(req.auth?.userId ?? '', new Date());
  res.json(body);
});

/**
 * The plan Kairos proposes for a goal, computed with the user's other goals and real
 * cash flow, plus spending changes drawn from their own habits. Nothing is stored: the
 * goal exists only once the user accepts the plan (POST /api/goals).
 */
goalsRouter.post('/preview', validateBody(previewSchema), async (req, res) => {
  const userId = req.auth?.userId ?? '';
  const input = req.body as PreviewInput;
  const signals = acquireSignals(req);
  const now = signals.at;
  const targetDate = parseTargetDate(input.targetDate, now);

  const [docs, bank] = await Promise.all([Goal.find({ userId }).lean(), loadBankData(userId, now)]);
  const draft: GoalFacts = {
    id: 'draft',
    targetMinor: input.targetMinor,
    savedMinor: input.savedMinor,
    initialSavedMinor: input.savedMinor,
    targetDate,
    createdAt: now,
  };
  const { plans, availableBefore } = planGoals([...docs.map(toFacts), draft], bank.cashflow, now);
  const plan = plans.get('draft');
  if (!plan) throw new HttpError(500, 'internal_error', 'Plan could not be computed.');
  const available = availableBefore.get('draft') ?? null;

  // Extra monthly saving that would make the plan comfortable (required <= 60 % of capacity).
  const gapMinor =
    available === null || plan.requiredMonthlyMinor === 0
      ? 0
      : Math.max(0, Math.ceil(plan.requiredMonthlyMinor / COMFORTABLE_SHARE) - available);

  let recommendations: GoalPreviewResponse['recommendations'] = [];
  if (gapMinor > 0 && bank.snapshot) {
    const enriched = await enrichTransactions(bank.snapshot.accounts, bank.snapshot.transactions, {
      now,
      days: ANALYSIS_WINDOW_DAYS,
      timezone: signals.effectiveTimezone,
      scoreAnomalies: false,
    });
    const categories = summarizeSpendingByCategory(
      enriched.transactions,
      now,
      SPENDING_PERIOD_DAYS,
    );
    recommendations = recommendCuts(categories, gapMinor);
  }
  const freedMonthlyMinor = recommendations.reduce((sum, cut) => sum + cut.cutMinor, 0);

  const body: GoalPreviewResponse = {
    plan,
    cashflow: bank.cashflow,
    financialStatus: bank.financialStatus,
    availableMonthlyMinor: available,
    gapMinor,
    recommendations,
    freedMonthlyMinor,
    feasibilityWithCuts:
      available === null
        ? null
        : feasibilityOf(plan.requiredMonthlyMinor, available + freedMonthlyMinor),
  };
  // Amounts are personal data: the logs only keep what the plan concluded.
  req.log.info(
    {
      userId,
      event: 'goal_previewed',
      feasibility: plan.feasibility,
      recommendations: recommendations.map((cut) => cut.category),
    },
    'goal previewed',
  );
  res.json(body);
});

goalsRouter.post('/', validateBody(createSchema), async (req, res) => {
  const userId = req.auth?.userId ?? '';
  const input = req.body as CreateInput;
  const targetDate = parseTargetDate(input.targetDate, new Date());

  // Checked before inserting; a burst of parallel requests could pass by one or two goals,
  // which is acceptable for a soft limit protecting storage.
  if ((await Goal.countDocuments({ userId })) >= MAX_GOALS_PER_USER) {
    throw new HttpError(409, 'goal_limit_reached', `At most ${MAX_GOALS_PER_USER} goals.`);
  }

  const goal = await Goal.create({
    userId,
    name: input.name,
    targetMinor: input.targetMinor,
    savedMinor: input.savedMinor,
    initialSavedMinor: input.savedMinor,
    targetDate,
    commitments: input.commitments,
  });
  // Amounts are personal data: the logs only keep identifiers.
  req.log.info({ userId, goalId: goal.id, event: 'goal_created' }, 'goal created');
  res.status(201).json(await respondWithGoal(userId, goal.id));
});

goalsRouter.patch('/:id', validateBody(updateSchema), async (req, res) => {
  const userId = req.auth?.userId ?? '';
  const id = String(req.params.id);
  requireValidId(id);
  const patch = req.body as UpdateInput;

  const update: { name?: string; targetMinor?: number; targetDate?: Date } = {};
  if (patch.name !== undefined) update.name = patch.name;
  if (patch.targetMinor !== undefined) update.targetMinor = patch.targetMinor;
  if (patch.targetDate !== undefined) {
    update.targetDate = parseTargetDate(patch.targetDate, new Date());
  }

  const goal = await Goal.findOneAndUpdate({ _id: id, userId }, update, {
    returnDocument: 'after',
  });
  if (!goal) throw goalNotFound();
  req.log.info({ userId, goalId: id, event: 'goal_updated' }, 'goal updated');
  res.json(await respondWithGoal(userId, id));
});

goalsRouter.post(
  '/:id/contributions',
  requireCalmContext,
  validateBody(contributionSchema),
  async (req, res) => {
    const userId = req.auth?.userId ?? '';
    const id = String(req.params.id);
    requireValidId(id);
    const { amountMinor } = req.body as ContributionInput;

    // 1. Check first, so that no money moves for a request that will be refused anyway.
    const existing = await Goal.findOne({ _id: id, userId }).lean();
    if (!existing) throw goalNotFound();
    if (existing.savedMinor + amountMinor < 0) throw insufficientSavings();

    // 2. Move the money (real transfer with a savings account, envelope otherwise).
    //    If the bank refuses or is down, the error propagates and nothing is recorded.
    const movement = await moveMoneyForGoal(userId, id, amountMinor);

    // 3. Record it. Atomic: the balance check and the update happen in one operation, so
    //    two simultaneous withdrawals can never take the savings below zero.
    const goal = await Goal.findOneAndUpdate(
      {
        _id: id,
        userId,
        // Server-written operator, explicitly trusted (sanitizeFilter is on in db/mongo.ts).
        savedMinor: mongoose.trusted({ $gte: Math.max(0, -amountMinor) }),
      },
      {
        $inc: { savedMinor: amountMinor },
        $push: {
          contributions: {
            $each: [{ at: new Date(), amountMinor, ...movement }],
            $slice: -MAX_CONTRIBUTIONS_KEPT,
          },
        },
      },
      { returnDocument: 'after' },
    );

    if (!goal) {
      // A concurrent request changed the goal between steps 1 and 3: give the money back.
      if (movement.mode === 'bank_transfer') {
        await moveMoneyForGoal(userId, id, -amountMinor).catch((err: unknown) =>
          req.log.error({ err, userId, goalId: id }, 'compensating transfer failed'),
        );
      }
      throw insufficientSavings();
    }
    req.log.info(
      { userId, goalId: id, event: 'goal_contribution', mode: movement.mode },
      'goal contribution',
    );
    const body: ContributionResponse = {
      ...(await respondWithGoal(userId, id)),
      mode: movement.mode,
    };
    res.json(body);
  },
);

goalsRouter.delete('/:id', async (req, res) => {
  const userId = req.auth?.userId ?? '';
  const id = String(req.params.id);
  requireValidId(id);
  const result = await Goal.deleteOne({ _id: id, userId });
  if (result.deletedCount === 0) throw goalNotFound();
  req.log.info({ userId, goalId: id, event: 'goal_deleted' }, 'goal deleted');
  res.status(204).end();
});

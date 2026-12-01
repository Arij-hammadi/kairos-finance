import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import type {
  ContributionResponse,
  FinancialStatus,
  GoalResponse,
  GoalsResponse,
  GoalView,
  MonthlyCashflow,
} from '@kairos/shared';
import { HttpError } from '../lib/http-error.js';
import { requireAuth } from '../middleware/require-auth.js';
import { requireCalmContext } from '../middleware/require-calm-context.js';
import { validateBody } from '../middleware/validate.js';
import { Goal, MAX_CONTRIBUTIONS_KEPT } from '../models/goal.model.js';
import {
  getLinkedCustomerId,
  loadBankSnapshot,
  moveMoneyForGoal,
} from '../services/bank.service.js';
import {
  computeMonthlyCashflow,
  planGoals,
  toIsoDay,
  type GoalFacts,
} from '../services/goal-planning.service.js';

/** Resource limits (OWASP API4): bounded goals per user and bounded amounts. */
const MAX_GOALS_PER_USER = 10;
const MAX_AMOUNT_MINOR = 10_000_000_000; // 10 million TND
const MAX_YEARS_AHEAD = 10;

const amountSchema = z.number().int().min(1_000).max(MAX_AMOUNT_MINOR); // at least 1 TND
const nameSchema = z.string().trim().min(1).max(60);
const dateSchema = z.iso.date(); // YYYY-MM-DD

// Strict objects: unknown fields (userId, savedMinor in a PATCH...) are rejected, never
// silently copied into the database (mass assignment, OWASP API3).
const createSchema = z
  .strictObject({
    name: nameSchema,
    targetMinor: amountSchema,
    targetDate: dateSchema,
    savedMinor: z.number().int().min(0).max(MAX_AMOUNT_MINOR).default(0),
  })
  .refine((goal) => goal.savedMinor < goal.targetMinor, {
    message: 'must be lower than targetMinor',
    path: ['savedMinor'],
  });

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

/** Bank data is optional: without it, goals still work and feasibility is "unknown". */
async function loadCashflow(
  userId: string,
  now: Date,
): Promise<{ cashflow: MonthlyCashflow | null; financialStatus: FinancialStatus }> {
  try {
    const customerId = await getLinkedCustomerId(userId);
    const { accounts, transactions } = await loadBankSnapshot(customerId, now);
    return {
      cashflow: computeMonthlyCashflow(accounts, transactions, now),
      financialStatus: 'available',
    };
  } catch (err) {
    if (err instanceof HttpError && err.code === 'bank_not_linked') {
      return { cashflow: null, financialStatus: 'bank_not_linked' };
    }
    if (err instanceof HttpError && err.status >= 500) {
      return { cashflow: null, financialStatus: 'bank_unavailable' };
    }
    throw err;
  }
}

/** All the user's goals with a plan computed together (goals share the same capacity). */
async function buildGoalsResponse(userId: string, now: Date): Promise<GoalsResponse> {
  const [docs, { cashflow, financialStatus }] = await Promise.all([
    Goal.find({ userId }).sort({ targetDate: 1 }).lean(),
    loadCashflow(userId, now),
  ]);

  const facts: GoalFacts[] = docs.map((doc) => ({
    id: String(doc._id),
    targetMinor: doc.targetMinor,
    savedMinor: doc.savedMinor,
    initialSavedMinor: doc.initialSavedMinor,
    targetDate: doc.targetDate,
    createdAt: doc.createdAt,
  }));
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

goalsRouter.get('/', async (req, res) => {
  const body: GoalsResponse = await buildGoalsResponse(req.auth?.userId ?? '', new Date());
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

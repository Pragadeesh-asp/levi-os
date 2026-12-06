import type { Metadata } from "next";
import Link from "next/link";
import { ActionButton, ActionForm } from "@/components/ActionForm";
import { QuickSpend } from "@/components/QuickSpend";
import { Badge, ConfigurationNotice, EmptyState, Field, PageHeader, Panel, ProgressBar, SignedOutState, StatTile } from "@/components/ui";
import { toCalendarDate } from "@/lib/dates";
import {
  amountInput,
  cleanMonth,
  CURRENCY_SYMBOL,
  EXPENSE_CATEGORIES,
  goalPlan,
  INCOME_CATEGORIES,
  monthLabel,
  rupees,
  shiftMonth,
  spentBy,
  summarizeMonth,
  type GoalPlan,
  type SavingsGoal,
} from "@/lib/money";
import { getMoneyBudgets, getMoneyEntries, getMoneyTotals, getSavingsGoals, getSpendButtons, getSpendCategories, type MoneyEntry } from "@/lib/money-queries";
import { getSessionContext, isSupabaseConfigured } from "@/lib/queries";
import { addEntry, addGoal, deleteEntry, deleteGoal, moveSaving, saveBudget, updateEntry, updateGoal } from "./actions";

export const metadata: Metadata = { title: "Money · LEVI Leveling" };

const ENTRIES_SHOWN = 200;
const TREND_MONTHS = 6;

function shortDay(date: string): string {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
}

function EntryFields({ id, today, entry }: { id: string; today: string; entry?: MoneyEntry }) {
  return (
    <>
      <div className="field-row">
        <Field label={`Amount (${CURRENCY_SYMBOL})`} htmlFor={`${id}-amount`}>
          <input id={`${id}-amount`} name="amount" inputMode="decimal" required defaultValue={amountInput(entry?.amount_minor ?? null)} placeholder="80" autoComplete="off" />
        </Field>
        <Field label="Type" htmlFor={`${id}-kind`}>
          <select id={`${id}-kind`} name="kind" defaultValue={entry?.kind ?? "expense"}>
            <option value="expense">Spent</option>
            <option value="income">Received</option>
          </select>
        </Field>
        <Field label="Date" htmlFor={`${id}-date`}>
          <input id={`${id}-date`} name="entryDate" type="date" required defaultValue={entry?.entry_date ?? today} />
        </Field>
      </div>
      <div className="field-row">
        <Field label="Category" htmlFor={`${id}-category`}>
          <input id={`${id}-category`} name="category" list="money-categories" maxLength={40} defaultValue={entry?.category ?? ""} placeholder="food" autoCapitalize="none" autoComplete="off" />
        </Field>
        <Field label="Note" htmlFor={`${id}-note`}>
          <input id={`${id}-note`} name="note" maxLength={200} defaultValue={entry?.note ?? ""} placeholder="Optional" autoComplete="off" />
        </Field>
      </div>
    </>
  );
}

function EntryRow({ entry, today }: { entry: MoneyEntry; today: string }) {
  return (
    <article className="item">
      <div className="row-between" style={{ flexWrap: "nowrap" }}>
        <div style={{ minWidth: 0 }}>
          <p className="item-title" style={{ overflowWrap: "anywhere" }}>{entry.note ?? entry.category}</p>
          <p className="faint">
            {shortDay(entry.entry_date)} · {entry.category}
            {entry.list_item_id ? " · from To buy" : ""}
          </p>
        </div>
        <span className={`money-amount ${entry.kind}`}>
          {entry.kind === "income" ? "+" : "−"}
          {rupees(entry.amount_minor)}
        </span>
      </div>
      <details className="utility">
        <summary>Edit</summary>
        <div className="stack-sm">
          <ActionForm action={updateEntry} submitLabel="Save entry" submitClassName="button secondary tiny" hidden={{ entryId: entry.id }} resetOnSuccess={false}>
            <EntryFields id={`entry-${entry.id}`} today={today} entry={entry} />
          </ActionForm>
          <ActionButton action={deleteEntry} label="Delete entry" fields={{ entryId: entry.id }} variant="danger" pendingLabel="Deleting…" />
        </div>
      </details>
    </article>
  );
}

function planText(goal: SavingsGoal, plan: GoalPlan): string {
  if (plan.status === "reached") return goal.reached_on ? `Reached on ${goal.reached_on}.` : "Reached.";
  if (plan.status === "no-date") return `${rupees(plan.remaining)} to go. Add a date to see how much to save each month.`;
  if (plan.status === "late") return `${rupees(plan.remaining)} to go, and the date has passed. Choose a new date below.`;
  return `${rupees(plan.remaining)} to go: about ${rupees(plan.perMonth ?? 0)} a month until ${goal.target_date}.`;
}

const PLAN_BADGE: Partial<Record<GoalPlan["status"], [string, string]>> = {
  reached: ["reached", "completed"],
  "on-track": ["on track", "active"],
  behind: ["behind", "high"],
  late: ["date passed", "high"],
};

function GoalCard({ goal, today, startedOn }: { goal: SavingsGoal; today: string; startedOn: string }) {
  const plan = goalPlan(goal, today, startedOn);
  const badge = PLAN_BADGE[plan.status];
  const ownsXp = goal.reached_on !== null;
  return (
    <article className="item">
      <div className="row-between">
        <span className="item-title" style={{ overflowWrap: "anywhere" }}>{goal.name}</span>
        {badge ? <Badge tone={badge[1]}>{badge[0]}</Badge> : null}
      </div>
      <p>
        <strong>{rupees(goal.saved_minor)}</strong> <span className="muted">of {rupees(goal.target_minor)} · {plan.percent}%</span>
      </p>
      <ProgressBar value={plan.percent} label={`Saved for ${goal.name}`} tone={plan.status === "reached" ? "success" : plan.status === "behind" || plan.status === "late" ? "warning" : undefined} />
      <p className="faint">{planText(goal, plan)}</p>
      <ActionForm action={moveSaving} submitLabel="Save money" submitClassName="button tiny" hidden={{ goalId: goal.id, direction: "in" }}>
        <Field label={`Add (${CURRENCY_SYMBOL})`} htmlFor={`save-${goal.id}`}>
          <input id={`save-${goal.id}`} name="amount" inputMode="decimal" required placeholder="500" autoComplete="off" />
        </Field>
      </ActionForm>
      <details className="utility">
        <summary>Take money out, change or delete</summary>
        <div className="stack">
          <ActionForm action={moveSaving} submitLabel="Take out" submitClassName="button secondary tiny" hidden={{ goalId: goal.id, direction: "out" }}>
            <Field label={`Take out (${CURRENCY_SYMBOL})`} htmlFor={`take-${goal.id}`}>
              <input id={`take-${goal.id}`} name="amount" inputMode="decimal" required placeholder="500" autoComplete="off" />
            </Field>
          </ActionForm>
          <ActionForm action={updateGoal} submitLabel="Save goal" submitClassName="button secondary tiny" hidden={{ goalId: goal.id }} resetOnSuccess={false}>
            <GoalFields id={`goal-${goal.id}`} goal={goal} />
          </ActionForm>
          {ownsXp ? (
            <p className="faint">Reaching it earned XP, so it stays on your record.</p>
          ) : (
            <ActionButton action={deleteGoal} label="Delete goal" fields={{ goalId: goal.id }} variant="danger" pendingLabel="Deleting…" />
          )}
        </div>
      </details>
    </article>
  );
}

function GoalFields({ id, goal }: { id: string; goal?: SavingsGoal }) {
  return (
    <div className="field-row">
      <Field label="Saving for" htmlFor={`${id}-name`}>
        <input id={`${id}-name`} name="name" required maxLength={120} defaultValue={goal?.name ?? ""} placeholder="Laptop" autoComplete="off" />
      </Field>
      <Field label={`Target (${CURRENCY_SYMBOL})`} htmlFor={`${id}-target`}>
        <input id={`${id}-target`} name="target" inputMode="decimal" required defaultValue={amountInput(goal?.target_minor ?? null)} placeholder="60000" autoComplete="off" />
      </Field>
      <Field label="By (optional)" htmlFor={`${id}-date`}>
        <input id={`${id}-date`} name="targetDate" type="date" defaultValue={goal?.target_date ?? ""} />
      </Field>
    </div>
  );
}

export default async function MoneyPage({ searchParams }: { searchParams: Promise<{ month?: string | string[] }> }) {
  if (!isSupabaseConfigured()) return <ConfigurationNotice />;
  const session = await getSessionContext();
  if (!session) return <SignedOutState module="Money" />;
  const { supabase, today, timeZone } = session;
  const thisMonth = today.slice(0, 7);
  const month = cleanMonth((await searchParams).month, today);

  const [totals, entries, budgets, goals, buttons, mine] = await Promise.all([
    getMoneyTotals(supabase, month, TREND_MONTHS),
    getMoneyEntries(supabase, month, ENTRIES_SHOWN),
    getMoneyBudgets(supabase),
    getSavingsGoals(supabase),
    getSpendButtons(supabase, thisMonth).catch(() => []),
    getSpendCategories(supabase).catch(() => []),
  ]);
  const summary = summarizeMonth(totals, budgets, month);
  const limitTotal = budgets.reduce((sum, budget) => sum + budget.limit_minor, 0);
  const entryCount = totals.filter((row) => row.month.slice(0, 7) === month).reduce((sum, row) => sum + row.entries, 0);

  const trend = Array.from({ length: TREND_MONTHS }, (_, index) => {
    const key = shiftMonth(month, index - TREND_MONTHS + 1);
    return { key, spent: summarizeMonth(totals, [], key).spent };
  });
  const highest = Math.max(...trend.map((entry) => entry.spent));
  const categories = [...new Set([...mine.map((c) => c.name), ...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES, ...budgets.map((b) => b.category), ...entries.map((e) => e.category)])].sort();

  return (
    <div className="stack" style={{ gap: 18 }}>
      <PageHeader eyebrow="Money" title="Where it goes, and what it's for" description="Only what you type in. Nothing here is connected to your bank, and the AI never sees it." />
      <datalist id="money-categories">
        {categories.map((category) => (
          <option key={category} value={category} />
        ))}
      </datalist>

      {month === thisMonth ? (
        <Panel>
          <QuickSpend action={addEntry} today={today} buttons={buttons} totals={spentBy(totals, thisMonth)} />
        </Panel>
      ) : null}

      <nav className="row-between" aria-label="Month" style={{ flexWrap: "nowrap" }}>
        <Link className="button secondary tiny" href={`/money?month=${shiftMonth(month, -1)}`} aria-label={`Show ${monthLabel(shiftMonth(month, -1))}`}>
          ←
        </Link>
        <h2>{monthLabel(month)}</h2>
        {month < thisMonth ? (
          <Link className="button secondary tiny" href={`/money?month=${shiftMonth(month, 1)}`} aria-label={`Show ${monthLabel(shiftMonth(month, 1))}`}>
            →
          </Link>
        ) : (
          <span style={{ width: 44 }} />
        )}
      </nav>

      <div className="grid money-summary">
        <Panel>
          <StatTile
            label="Spent"
            value={rupees(summary.spent)}
            hint={limitTotal ? `Your category limits add up to ${rupees(limitTotal)}.` : `${entryCount} entr${entryCount === 1 ? "y" : "ies"} this month.`}
          />
        </Panel>
        <Panel>
          <StatTile label="Received" value={rupees(summary.income)} />
        </Panel>
        <Panel>
          <StatTile label={summary.left < 0 ? "Spent more than received" : "Left over"} value={rupees(Math.abs(summary.left))} />
        </Panel>
      </div>

      <div className="grid-wide">
        <div className="stack" style={{ gap: 18 }}>
          <Panel>
            <div className="stack-sm">
              <h2>Add an entry</h2>
              <ActionForm action={addEntry} submitLabel="Save entry">
                <EntryFields id="new" today={today} />
              </ActionForm>
            </div>
          </Panel>

          <Panel>
            <h2>Entries</h2>
            {entries.length === 0 ? (
              <EmptyState title={`Nothing recorded for ${monthLabel(month)}`} description="Add an entry above, or type something like “coffee 80” in Quick add." />
            ) : (
              <div className="items">
                {entries.map((entry) => (
                  <EntryRow key={entry.id} entry={entry} today={today} />
                ))}
              </div>
            )}
            {entryCount > entries.length ? <p className="faint">Showing the latest {entries.length} of {entryCount}. The totals count them all.</p> : null}
          </Panel>
        </div>

        <div className="stack" style={{ gap: 18 }}>
          <Panel>
            <div className="stack-sm">
              <h2>By category</h2>
              {summary.categories.length === 0 ? <p className="muted">Spending shows up here, largest first.</p> : null}
              {summary.categories.map((row) => (
                <div className="stack-sm" key={row.category} style={{ gap: 4 }}>
                  <div className="row-between">
                    <span style={{ textTransform: "capitalize", overflowWrap: "anywhere" }}>{row.category}</span>
                    <span className="numeric">
                      {rupees(row.spent)}
                      {row.limit ? <span className="faint"> of {rupees(row.limit)}</span> : null}
                    </span>
                  </div>
                  <ProgressBar
                    value={row.percent ?? (summary.spent ? (row.spent / summary.spent) * 100 : 0)}
                    label={row.limit ? `${row.category}: part of the monthly limit used` : `${row.category}: share of spending`}
                    tone={row.over ? "warning" : undefined}
                  />
                  {row.over && row.limit ? <p className="faint">{rupees(row.spent - row.limit)} over the limit.</p> : null}
                </div>
              ))}
              <details className="utility">
                <summary>Set a monthly limit</summary>
                <ActionForm action={saveBudget} submitLabel="Save limit" submitClassName="button secondary tiny">
                  <div className="field-row">
                    <Field label="Category" htmlFor="limit-category">
                      <input id="limit-category" name="category" list="money-categories" required maxLength={40} placeholder="food" autoCapitalize="none" autoComplete="off" />
                    </Field>
                    <Field label={`Limit (${CURRENCY_SYMBOL})`} htmlFor="limit-amount" hint="Empty removes it.">
                      <input id="limit-amount" name="limit" inputMode="decimal" placeholder="3000" autoComplete="off" />
                    </Field>
                  </div>
                </ActionForm>
              </details>
            </div>
          </Panel>

          <Panel>
            <div className="stack-sm">
              <h2>Spending over {TREND_MONTHS} months</h2>
              {highest === 0 ? (
                <p className="muted">No spending recorded yet.</p>
              ) : (
                <>
                  <ol className="trend" aria-label="Spending per month">
                    {trend.map((entry) => (
                      <li key={entry.key} className={entry.spent ? "positive" : "zero"} style={{ height: `${(entry.spent / highest) * 100}%` }} title={`${monthLabel(entry.key)}: ${rupees(entry.spent)}`}>
                        <span className="sr-only">{monthLabel(entry.key)}: {rupees(entry.spent)}</span>
                      </li>
                    ))}
                  </ol>
                  <div className="row-between">
                    <span className="faint">{monthLabel(trend[0].key)}</span>
                    <span className="faint">highest {rupees(highest)}</span>
                  </div>
                </>
              )}
            </div>
          </Panel>

          <Panel>
            <div id="savings">
              <h2>Savings goals</h2>
              {goals.length === 0 ? <p className="muted" style={{ marginTop: 8 }}>Pick something to save for. Reaching a goal earns 200 XP.</p> : null}
              <div className="items">
                {goals.map((goal) => (
                  <GoalCard key={goal.id} goal={goal} today={today} startedOn={toCalendarDate(goal.created_at, timeZone)} />
                ))}
              </div>
              <details className="utility" open={goals.length === 0}>
                <summary>New savings goal</summary>
                <ActionForm action={addGoal} submitLabel="Start saving" submitClassName="button secondary">
                  <GoalFields id="new-goal" />
                </ActionForm>
              </details>
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}

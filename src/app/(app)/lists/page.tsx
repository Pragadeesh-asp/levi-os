import type { Metadata } from "next";
import Link from "next/link";
import { ActionButton, ActionForm } from "@/components/ActionForm";
import { Badge, ConfigurationNotice, EmptyState, Field, PageHeader, Panel, ProgressBar, SignedOutState } from "@/components/ui";
import { isListKind, LIST_KINDS, sortOpenItems, type ListItem } from "@/lib/lists";
import { amountInput, CURRENCY_SYMBOL, rupees } from "@/lib/money";
import { getFinishedListItems, getOpenListItems } from "@/lib/money-queries";
import { getSessionContext, isSupabaseConfigured } from "@/lib/queries";
import type { ListKind } from "@/types/database";
import { addListItem, deleteListItem, finishListItem, reopenListItem, setListItemStarted, updateListItem } from "./actions";

export const metadata: Metadata = { title: "Lists · LEVI Leveling" };

const KINDS = Object.keys(LIST_KINDS) as ListKind[];
const FINISHED_SHOWN = 30;

function ItemFields({ id, kind, item }: { id: string; kind: ListKind; item?: ListItem }) {
  const rules = LIST_KINDS[kind];
  return (
    <>
      <Field label="Title" htmlFor={`${id}-title`}>
        <input id={`${id}-title`} name="title" required maxLength={200} defaultValue={item?.title ?? ""} autoComplete="off" placeholder={kind === "buy" ? "Desk lamp" : kind === "watch" ? "Interstellar" : "Atomic Habits"} />
      </Field>
      <div className="field-row">
        {kind === "buy" ? (
          <Field label={`Price (${CURRENCY_SYMBOL})`} htmlFor={`${id}-price`}>
            <input id={`${id}-price`} name="price" inputMode="decimal" defaultValue={amountInput(item?.price_minor ?? null)} placeholder="Optional" autoComplete="off" />
          </Field>
        ) : (
          <>
            <Field label="Type" htmlFor={`${id}-format`}>
              <select id={`${id}-format`} name="format" defaultValue={item ? (item.format ?? "") : rules.formats[0]}>
                <option value="">Not set</option>
                {rules.formats.map((format) => (
                  <option key={format} value={format}>
                    {format[0].toUpperCase() + format.slice(1)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={`How many ${rules.unit}`} htmlFor={`${id}-total`}>
              <input id={`${id}-total`} name="total" inputMode="numeric" defaultValue={item?.progress_total ?? ""} placeholder="Optional" autoComplete="off" />
            </Field>
          </>
        )}
        <Field label="Priority" htmlFor={`${id}-priority`}>
          <select id={`${id}-priority`} name="priority" defaultValue={item?.priority ?? "normal"}>
            <option value="high">High</option>
            <option value="normal">Normal</option>
            <option value="low">Low</option>
          </select>
        </Field>
      </div>
      <div className="field-row">
        <Field label="Link" htmlFor={`${id}-url`}>
          <input id={`${id}-url`} name="url" inputMode="url" maxLength={1000} defaultValue={item?.url ?? ""} placeholder="Optional" autoCapitalize="none" autoComplete="off" />
        </Field>
        <Field label="Note" htmlFor={`${id}-note`}>
          <input id={`${id}-note`} name="note" maxLength={500} defaultValue={item?.note ?? ""} placeholder="Optional" autoComplete="off" />
        </Field>
      </div>
    </>
  );
}

function ItemHeading({ item }: { item: ListItem }) {
  return (
    <div className="stack-sm" style={{ gap: 4 }}>
      <div className="row" style={{ gap: 8 }}>
        <span className="item-title" style={{ overflowWrap: "anywhere" }}>{item.title}</span>
        {item.status === "active" ? <Badge tone="active">{item.kind === "read" ? "reading" : "watching"}</Badge> : null}
        {item.status !== "done" && item.priority !== "normal" ? <Badge tone={item.priority}>{item.priority}</Badge> : null}
        {item.format ? <Badge>{item.format}</Badge> : null}
        {item.price_minor ? <span className="numeric">{rupees(item.price_minor)}</span> : null}
      </div>
      {item.note ? <p className="faint" style={{ overflowWrap: "anywhere" }}>{item.note}</p> : null}
      {item.url ? (
        <a className="faint" href={item.url} target="_blank" rel="noopener noreferrer">
          Open link ↗
        </a>
      ) : null}
    </div>
  );
}

function OpenItem({ item }: { item: ListItem }) {
  const rules = LIST_KINDS[item.kind];
  const percent = item.progress_total ? (item.progress_current / item.progress_total) * 100 : null;
  return (
    <article className="item">
      <ItemHeading item={item} />
      {percent !== null ? (
        <div className="stack-sm" style={{ gap: 4 }}>
          <span className="faint">
            {item.progress_current} of {item.progress_total} {rules.unit}
          </span>
          <ProgressBar value={percent} label={`${item.title}: ${rules.unit} done`} />
        </div>
      ) : null}
      {rules.start ? (
        <div className="item-actions">
          <ActionButton
            action={setListItemStarted}
            label={item.status === "active" ? "Not now" : rules.start}
            fields={{ itemId: item.id, started: item.status === "active" ? "false" : "true" }}
          />
        </div>
      ) : null}
      <details className="utility">
        <summary>{rules.finish}</summary>
        <ActionForm action={finishListItem} submitLabel={rules.finish} submitClassName="button tiny" hidden={{ itemId: item.id }} effect={item.kind === "read" ? "impact" : undefined}>
          {item.kind === "buy" ? (
            <Field label={`What you paid (${CURRENCY_SYMBOL})`} htmlFor={`paid-${item.id}`} hint="Added to this month's spending. Leave it empty to skip that.">
              <input id={`paid-${item.id}`} name="paid" inputMode="decimal" defaultValue={amountInput(item.price_minor)} autoComplete="off" />
            </Field>
          ) : (
            <Field
              label={item.kind === "read" ? "One thing you took from it" : "What you thought of it"}
              htmlFor={`takeaway-${item.id}`}
              hint={item.kind === "read" ? `Write one to earn ${item.format === "article" ? 20 : 100} XP.` : "Optional."}
            >
              <textarea id={`takeaway-${item.id}`} name="takeaway" rows={2} maxLength={2000} />
            </Field>
          )}
        </ActionForm>
      </details>
      <details className="utility">
        <summary>{item.kind === "buy" ? "Edit or delete" : "Update progress, edit or delete"}</summary>
        <div className="stack">
          <ActionForm action={updateListItem} submitLabel="Save" submitClassName="button secondary tiny" hidden={{ itemId: item.id, kind: item.kind }} resetOnSuccess={false}>
            {rules.unit ? (
              <Field label={`${rules.unit[0].toUpperCase()}${rules.unit.slice(1)} done`} htmlFor={`current-${item.id}`}>
                <input id={`current-${item.id}`} name="current" inputMode="numeric" defaultValue={item.progress_current} autoComplete="off" />
              </Field>
            ) : null}
            <ItemFields id={`item-${item.id}`} kind={item.kind} item={item} />
          </ActionForm>
          <ActionButton action={deleteListItem} label="Delete" fields={{ itemId: item.id }} variant="danger" pendingLabel="Deleting…" />
        </div>
      </details>
    </article>
  );
}

function FinishedItem({ item }: { item: ListItem }) {
  return (
    <article className="item">
      <ItemHeading item={item} />
      <p className="faint">Finished {item.finished_on}</p>
      {item.takeaway ? <p style={{ overflowWrap: "anywhere" }}>“{item.takeaway}”</p> : null}
      <div className="item-actions">
        <ActionButton action={reopenListItem} label="Put it back" fields={{ itemId: item.id }} />
        {item.kind === "read" && item.takeaway ? null : <ActionButton action={deleteListItem} label="Delete" fields={{ itemId: item.id }} variant="ghost" pendingLabel="Deleting…" />}
      </div>
    </article>
  );
}

export default async function ListsPage({ searchParams }: { searchParams: Promise<{ list?: string | string[] }> }) {
  if (!isSupabaseConfigured()) return <ConfigurationNotice />;
  const session = await getSessionContext();
  if (!session) return <SignedOutState module="Lists" />;
  const { list } = await searchParams;
  const kind: ListKind = isListKind(list) ? list : "buy";
  const rules = LIST_KINDS[kind];
  const [open, finished] = await Promise.all([getOpenListItems(session.supabase), getFinishedListItems(session.supabase, kind, FINISHED_SHOWN)]);
  const items = sortOpenItems(open.filter((item) => item.kind === kind));
  const priced = items.filter((item) => item.price_minor !== null);
  const total = priced.reduce((sum, item) => sum + (item.price_minor ?? 0), 0);

  return (
    <div className="stack" style={{ gap: 18 }}>
      <PageHeader eyebrow="Lists" title="Buy, watch, read" description="Everything you mean to get to, in one place." />
      <nav className="segments" aria-label="Choose a list">
        {KINDS.map((entry) => (
          <Link key={entry} href={`/lists?list=${entry}`} aria-current={entry === kind ? "page" : undefined}>
            {LIST_KINDS[entry].label} <span className="faint">{open.filter((item) => item.kind === entry).length}</span>
          </Link>
        ))}
      </nav>

      <div className="grid-wide">
        <Panel>
          <div className="row-between">
            <h2>{rules.label}</h2>
            {kind === "buy" && total > 0 ? (
              <span>
                <strong className="numeric">{rupees(total)}</strong>
                {priced.length < items.length ? <span className="faint"> for the {priced.length} with a price</span> : null}
              </span>
            ) : null}
          </div>
          {items.length === 0 ? (
            <div style={{ marginTop: 12 }}>
              <EmptyState title="Nothing waiting" description={`Add ${rules.noun} here, or type “${kind} …” in Quick add.`} />
            </div>
          ) : (
            <div className="items">
              {items.map((item) => (
                <OpenItem key={item.id} item={item} />
              ))}
            </div>
          )}
        </Panel>

        <div className="stack" style={{ gap: 18 }}>
          <Panel>
            <div className="stack-sm">
              <h2>Add {rules.noun}</h2>
              <ActionForm key={kind} action={addListItem} submitLabel="Add to list" hidden={{ kind }}>
                <ItemFields id={`new-${kind}`} kind={kind} />
              </ActionForm>
            </div>
          </Panel>
          <Panel>
            <h2>Finished</h2>
            {finished.length === 0 ? (
              <p className="muted" style={{ marginTop: 8 }}>{kind === "read" ? "Books you finish earn 100 XP when you write down what you took from them." : "Nothing yet."}</p>
            ) : (
              <div className="items">
                {finished.map((item) => (
                  <FinishedItem key={item.id} item={item} />
                ))}
              </div>
            )}
            {finished.length === FINISHED_SHOWN ? <p className="faint">Showing the latest {FINISHED_SHOWN}.</p> : null}
          </Panel>
        </div>
      </div>
    </div>
  );
}

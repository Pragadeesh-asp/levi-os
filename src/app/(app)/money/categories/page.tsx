import type { Metadata } from "next";
import Link from "next/link";
import type { CSSProperties } from "react";
import { ActionButton, ActionForm } from "@/components/ActionForm";
import { ConfigurationNotice, EmptyState, PageHeader, Panel, SignedOutState } from "@/components/ui";
import { COLORS, ICONS, SUGGESTED, titleCase, type SpendCategory } from "@/lib/categories";
import { getSpendCategories, getSpendUsage } from "@/lib/money-queries";
import { getSessionContext, isSupabaseConfigured } from "@/lib/queries";
import { addCategory, addSuggested, deleteCategory, setPinned, updateCategory } from "./actions";

export const metadata: Metadata = { title: "Spending categories · LEVI Leveling" };

const Icon = ({ path, size = 26 }: { path: string; size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={path} />
  </svg>
);

/** Name, picture, colour and extra words: the same fields for a new category and an edit. */
function CategoryFields({ id, category }: { id: string; category?: SpendCategory }) {
  const icon = category?.icon ?? "tag";
  const color = category?.color ?? COLORS[5];
  return (
    <>
      <div className="field">
        <label htmlFor={`${id}-name`}>Name</label>
        <input id={`${id}-name`} name="name" required maxLength={40} defaultValue={category ? titleCase(category.name) : ""} placeholder="Hot Wheels, petrol, coffee…" autoComplete="off" />
      </div>
      <fieldset className="cat-pick">
        <legend>Picture</legend>
        <div className="cat-icons">
          {Object.entries(ICONS).map(([key, value]) => (
            <label key={key} className="cat-icon-choice" title={value.label}>
              <input type="radio" name="icon" value={key} defaultChecked={key === icon} />
              <span>
                <Icon path={value.path} size={24} />
                <span className="sr-only">{value.label}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="cat-pick">
        <legend>Colour</legend>
        <div className="cat-colors">
          {COLORS.map((c) => (
            <label key={c} className="cat-color-choice">
              <input type="radio" name="color" value={c} defaultChecked={c === color} />
              <span style={{ background: c }}>
                <span className="sr-only">{c}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="field">
        <label htmlFor={`${id}-words`}>Other words for it, so Levi understands (optional)</label>
        <input id={`${id}-words`} name="words" maxLength={600} defaultValue={category?.words.join(", ") ?? ""} placeholder="fuel, diesel" autoComplete="off" />
      </div>
    </>
  );
}

export default async function CategoriesPage() {
  if (!isSupabaseConfigured()) return <ConfigurationNotice />;
  const session = await getSessionContext();
  if (!session) return <SignedOutState module="Spending categories" />;
  const { supabase, today } = session;
  const [categories, usage] = await Promise.all([getSpendCategories(supabase), getSpendUsage(supabase, today.slice(0, 7))]);
  const mine = new Set(categories.map((c) => c.name));
  const learned = Object.entries(usage)
    .filter(([name, count]) => count >= 1 && !mine.has(name) && name !== "other")
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8);
  const ideas = SUGGESTED.filter((s) => !mine.has(s.name) && !learned.some(([name]) => name === s.name));
  const times = (n: number) => (n ? `${n} time${n === 1 ? "" : "s"} in 3 months` : "Not used lately");

  return (
    <div className="stack" style={{ gap: 18 }}>
      <PageHeader
        eyebrow="Money"
        title="Your spending categories"
        description="These become your Quick spend buttons, most-used first, and Levi files your chat under them."
        actions={<Link className="button secondary" href="/money">Back to spending</Link>}
      />

      <Panel>
        <div className="stack-sm" id="add">
          <h2>Add a category</h2>
          <ActionForm action={addCategory} submitLabel="Add category" effect="impact">
            <CategoryFields id="new" />
          </ActionForm>
        </div>
      </Panel>

      {learned.length ? (
        <Panel>
          <div className="stack-sm">
            <h2>You spend on these, but they aren&apos;t buttons yet</h2>
            <div className="cat-chips">
              {learned.map(([name, count]) => (
                <ActionForm key={name} action={addSuggested} hidden={{ name }} submitLabel={`+ ${titleCase(name)} (${count})`} submitClassName="button secondary tiny" pendingLabel="Adding…">{null}</ActionForm>
              ))}
            </div>
          </div>
        </Panel>
      ) : null}

      <Panel>
        <div className="stack-sm">
          <h2>Yours</h2>
          {categories.length === 0 ? (
            <EmptyState title="No categories of your own yet" description="Add one above, or tap an idea below. Until then Quick spend shows common ones." />
          ) : (
            <ul className="cat-list">
              {categories.map((c) => (
                <li key={c.id} className="cat-row" style={{ "--qs": c.color } as CSSProperties}>
                  <div className="cat-row-head">
                    <span className="quick-spend-icon" aria-hidden="true">
                      <Icon path={(ICONS[c.icon] ?? ICONS.tag).path} />
                    </span>
                    <div className="cat-row-text">
                      <b>{titleCase(c.name)}</b>
                      <span className="muted">
                        {times(usage[c.name] ?? 0)}
                        {c.words.length ? ` · also “${c.words.slice(0, 4).join("”, “")}”${c.words.length > 4 ? "…" : ""}` : ""}
                        {c.pinned ? "" : " · hidden from Quick spend"}
                      </span>
                    </div>
                    <ActionButton action={setPinned} fields={{ id: c.id, pinned: c.pinned ? "no" : "yes" }} label={c.pinned ? "Hide button" : "Show button"} />
                  </div>
                  <details className="cat-edit">
                    <summary>Change</summary>
                    <ActionForm action={updateCategory} hidden={{ id: c.id }} submitLabel="Save changes" resetOnSuccess={false}>
                      <CategoryFields id={c.id} category={c} />
                    </ActionForm>
                    <ActionButton action={deleteCategory} fields={{ id: c.id }} label="Remove category" variant="ghost" confirm={`Remove ${titleCase(c.name)}? Spending you already saved keeps its name.`} />
                  </details>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Panel>

      {ideas.length ? (
        <Panel>
          <div className="stack-sm">
            <h2>Ideas</h2>
            <p className="muted">Tap one to add it with a picture and the usual words for it.</p>
            <div className="cat-chips">
              {ideas.map((s) => (
                <ActionForm key={s.name} action={addSuggested} hidden={{ name: s.name }} submitLabel={`+ ${titleCase(s.name)}`} submitClassName="button secondary tiny" pendingLabel="Adding…">{null}</ActionForm>
              ))}
            </div>
          </div>
        </Panel>
      ) : null}
    </div>
  );
}

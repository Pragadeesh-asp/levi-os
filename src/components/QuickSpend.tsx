"use client";

import { useState, type CSSProperties } from "react";
import { ActionForm, type ServerAction } from "./ActionForm";

/** The things the player spends on most, each one tap away. `category` is how it is stored. */
export const QUICK_SPENDS = [
  { category: "hot wheels", label: "Hot Wheels", color: "#ff7a59", icon: "M3 15l2-5h9l4 3h2a1 1 0 0 1 1 1v2H3zM7 18a1.5 1.5 0 1 0 0 .1M17 18a1.5 1.5 0 1 0 0 .1M12 7l3-3M15 8l4-2", hint: "a new car" },
  { category: "majorette", label: "Majorette", color: "#8f8df7", icon: "M4 16V12l3-4h8l3 4v4zM4 16h16M8 19a1.5 1.5 0 1 0 0 .1M16 19a1.5 1.5 0 1 0 0 .1M9 12h6", hint: "a new car" },
  { category: "games", label: "Games", color: "#4aa8ff", icon: "M6 8h12a4 4 0 0 1 4 4v1a4 4 0 0 1-7 2.6L14 14h-4l-1 1.6A4 4 0 0 1 2 13v-1a4 4 0 0 1 4-4zM7 10v4M5 12h4M15.5 11.5h.01M18 13h.01", hint: "a game or top-up" },
  { category: "petrol", label: "Petrol", color: "#3fb68b", icon: "M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M3 21h12M7 8h4M14 10h2a2 2 0 0 1 2 2v4a1.5 1.5 0 0 0 3 0V8l-3-3", hint: "full tank" },
  { category: "snacks", label: "Snacks", color: "#ffb020", icon: "M7 3h10l-1 18H8zM7 3l-1 4h12l-1-4M10 11h.01M14 14h.01M11 17h.01", hint: "chips, sweets" },
  { category: "food", label: "Food", color: "#ff5fa2", icon: "M4 11h16a8 8 0 0 1-16 0zM12 3v3M8 4v2M16 4v2M3 21h18", hint: "lunch, dinner" },
] as const;

const rupees = (minor: number) => `₹${(minor / 100).toLocaleString("en-IN", { minimumFractionDigits: minor % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;

/**
 * Big buttons for the everyday spends. Tap one, type the amount, save: it goes into
 * Money as an expense for today under that category.
 */
export function QuickSpend({ action, today, totals, title = "Quick spend" }: { action: ServerAction; today: string; totals: Record<string, number>; title?: string }) {
  const [open, setOpen] = useState<string | null>(null);
  const chosen = QUICK_SPENDS.find((q) => q.category === open) ?? null;
  return (
    <section className="quick-spend" aria-labelledby="quick-spend-title">
      <h2 id="quick-spend-title">{title}</h2>
      <p className="muted">Tap what you bought, type how much. It saves for today.</p>
      <div className="quick-spend-grid">
        {QUICK_SPENDS.map((q) => (
          <button
            key={q.category}
            type="button"
            className="quick-spend-button"
            aria-pressed={open === q.category}
            style={{ "--qs": q.color } as CSSProperties}
            onClick={() => setOpen(open === q.category ? null : q.category)}
          >
            <span className="quick-spend-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d={q.icon} /></svg>
            </span>
            <b>{q.label}</b>
            <span className="quick-spend-total">{totals[q.category] ? `${rupees(totals[q.category])} this month` : "Nothing yet this month"}</span>
          </button>
        ))}
      </div>
      {chosen ? (
        <div className="quick-spend-form" style={{ "--qs": chosen.color } as CSSProperties}>
          <ActionForm key={chosen.category} action={action} submitLabel={`Save ${chosen.label}`} hidden={{ kind: "expense", category: chosen.category, entryDate: today }}>
            <div className="field-row">
              <div className="field">
                <label htmlFor="qs-amount">How much on {chosen.label}? (₹)</label>
                <input id="qs-amount" name="amount" inputMode="decimal" required autoFocus autoComplete="off" placeholder="300" />
              </div>
              <div className="field">
                <label htmlFor="qs-note">What was it? (optional)</label>
                <input id="qs-note" name="note" maxLength={200} autoComplete="off" placeholder={chosen.hint} />
              </div>
            </div>
          </ActionForm>
        </div>
      ) : null}
    </section>
  );
}

"use client";

import type { Route } from "next";
import Link from "next/link";
import { useState, type CSSProperties } from "react";
import { iconPath, type SpendButton } from "@/lib/categories";
import { ActionForm, type ServerAction } from "./ActionForm";

const rupees = (minor: number) => `₹${(minor / 100).toLocaleString("en-IN", { minimumFractionDigits: minor % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;

/**
 * Big buttons for the player's everyday spends: their own categories, most used first.
 * Tap one, type the amount, save: it goes into Money as an expense for today.
 */
export function QuickSpend({ action, today, buttons, totals, title = "Quick spend" }: { action: ServerAction; today: string; buttons: SpendButton[]; totals: Record<string, number>; title?: string }) {
  const [open, setOpen] = useState<string | null>(null);
  const chosen = buttons.find((b) => b.name === open) ?? null;
  const starters = buttons.every((b) => b.from !== "mine");
  return (
    <section className="quick-spend" aria-labelledby="quick-spend-title">
      <div className="row-between">
        <h2 id="quick-spend-title">{title}</h2>
        <Link className="button secondary tiny" href={"/money/categories" as Route}>Edit buttons</Link>
      </div>
      <p className="muted">
        {starters ? "Tap what you bought, type how much. Make these buttons yours with Edit buttons." : "Tap what you bought, type how much. Your most-used ones come first."}
      </p>
      <div className="quick-spend-grid">
        {buttons.map((b) => (
          <button
            key={b.name}
            type="button"
            className="quick-spend-button"
            aria-pressed={open === b.name}
            style={{ "--qs": b.color } as CSSProperties}
            onClick={() => setOpen(open === b.name ? null : b.name)}
          >
            <span className="quick-spend-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d={iconPath(b.icon)} /></svg>
            </span>
            <b>{b.label}</b>
            <span className="quick-spend-total">{totals[b.name] ? `${rupees(totals[b.name])} this month` : "Nothing yet this month"}</span>
          </button>
        ))}
        <Link href={"/money/categories#add" as Route} className="quick-spend-button quick-spend-add" style={{ "--qs": "#ffd84a" } as CSSProperties}>
          <span className="quick-spend-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
          </span>
          <b>Add a category</b>
          <span className="quick-spend-total">Anything you spend on</span>
        </Link>
      </div>
      {chosen ? (
        <div className="quick-spend-form" style={{ "--qs": chosen.color } as CSSProperties}>
          <ActionForm key={chosen.name} action={action} submitLabel={`Save ${chosen.label}`} hidden={{ kind: "expense", category: chosen.name, entryDate: today }}>
            <div className="field-row">
              <div className="field">
                <label htmlFor="qs-amount">How much on {chosen.label}? (₹)</label>
                <input id="qs-amount" name="amount" inputMode="decimal" required autoFocus autoComplete="off" placeholder="300" />
              </div>
              <div className="field">
                <label htmlFor="qs-note">What was it? (optional)</label>
                <input id="qs-note" name="note" maxLength={200} autoComplete="off" placeholder="A few words" />
              </div>
            </div>
          </ActionForm>
        </div>
      ) : null}
    </section>
  );
}

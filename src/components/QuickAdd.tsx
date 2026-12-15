"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { quickAdd } from "@/app/(app)/quick-add/actions";
import type { ActionResult } from "@/lib/action-result";
import { formatMinutes } from "@/lib/growth";
import { rupees } from "@/lib/money";
import { parseQuickAdd, QUICK_KINDS, QUICK_LABELS, type QuickAdd as Parsed, type QuickKind } from "@/lib/quick-add";
import { reward } from "@/lib/reward";

const OPEN_EVENT = "levi:quick-add";

/** Opens the one quick-add box from anywhere in the app. */
export function QuickAddButton({ className, children, away }: { className?: string; children: React.ReactNode; away?: boolean }) {
  return (
    <button type="button" className={className} data-away={away || undefined} aria-haspopup="dialog" onClick={() => window.dispatchEvent(new Event(OPEN_EVENT))}>
      {children}
    </button>
  );
}

function describe(item: Parsed, today: string): string {
  const money = item.kind === "expense" || item.kind === "income" || item.kind === "saving";
  if (item.kind === "journal") return `${item.field === "grateful" ? "grateful for" : item.field === "learned" ? "learned" : "today"} · ${item.text}`;
  const parts = [item.amountMinor ? rupees(item.amountMinor) : money ? "no amount yet" : null, item.text || null];
  if (item.kind === "expense" || item.kind === "income") parts.push(item.category);
  if (item.kind === "study") parts.push(item.minutes ? formatMinutes(item.minutes) : "how long?");
  if (item.kind !== "saving" && item.kind !== "buy" && item.kind !== "watch" && item.kind !== "read") parts.push(item.date === today ? "today" : item.date);
  return parts.filter(Boolean).join(" · ");
}

/**
 * One line for everything. What it understood is shown before saving, and tapping another
 * kind corrects it. It stays open after saving, so several things can be added in a row.
 */
export function QuickAdd({ today }: { today: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [line, setLine] = useState("");
  const [chosen, setChosen] = useState<QuickKind | null>(null);
  const [state, formAction, pending] = useActionState<ActionResult | null, FormData>(async (previous, formData) => {
    const result = await quickAdd(previous, formData);
    if (result.ok) {
      setLine("");
      setChosen(null);
    }
    await reward(result, null);
    input.current?.focus();
    return result;
  }, null);

  useEffect(() => {
    const open = () => {
      if (!dialog.current?.open) dialog.current?.showModal();
      input.current?.focus();
    };
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (event.key.toLowerCase() !== "q" || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
      if (target?.closest("input, textarea, select, [contenteditable=true], dialog")) return;
      event.preventDefault();
      open();
    };
    window.addEventListener(OPEN_EVENT, open);
    window.addEventListener("keydown", onKey);
    // The installed app's "Quick add" shortcut opens this address.
    const url = new URL(window.location.href);
    if (url.searchParams.get("add") === "1") {
      url.searchParams.delete("add");
      window.history.replaceState(window.history.state, "", url);
      open();
    }
    return () => {
      window.removeEventListener(OPEN_EVENT, open);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  const item = parseQuickAdd(line, today, chosen);
  const close = () => dialog.current?.close();

  return (
    <dialog ref={dialog} className="quick-add" aria-label="Quick add" onClick={(event) => event.target === event.currentTarget && close()}>
      <form action={formAction} className="quick-add-body">
        <div className="row-between">
          <h2>Quick add</h2>
          <button type="button" className="button ghost tiny" onClick={close}>
            Close
          </button>
        </div>
        <div>
          <label htmlFor="quick-line">What is it?</label>
          <input
            ref={input}
            id="quick-line"
            name="line"
            value={line}
            onChange={(event) => setLine(event.target.value)}
            maxLength={300}
            autoComplete="off"
            enterKeyHint="done"
            placeholder="coffee 80"
            aria-describedby="quick-result"
          />
        </div>
        <input type="hidden" name="kind" value={chosen ?? ""} />
        <div className="check-chips" role="radiogroup" aria-label="Save it as">
          {QUICK_KINDS.map((kind) => (
            <label key={kind} className="check-chip">
              <input type="radio" name="kind-choice" checked={item?.kind === kind || (!item && chosen === kind)} onChange={() => setChosen(kind)} />
              <span>{QUICK_LABELS[kind]}</span>
            </label>
          ))}
        </div>
        <p id="quick-result" className="muted" aria-live="polite">
          {item ? `${QUICK_LABELS[item.kind]}: ${describe(item, today)}` : "Try “read Atomic Habits”, “at church”, “grateful for family”, “studied rust 45 min” or “call mom tomorrow”."}
        </p>
        <button className="button" type="submit" disabled={pending || !item}>
          {pending ? "Adding…" : "Add"}
        </button>
        {state && !line ? (
          state.ok ? (
            <p className="notice success" role="status">{state.message}</p>
          ) : null
        ) : null}
        {state && !state.ok && !pending ? <p className="notice error" role="alert">{state.error}</p> : null}
      </form>
    </dialog>
  );
}

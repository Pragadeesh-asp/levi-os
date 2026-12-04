"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import type { PlanResult, ReviewResult } from "@/app/(app)/side-quests/actions";
import { createMission } from "@/app/(app)/missions/actions";

/** Asks the AI without holding up other saves; see side-quests/ai/route.ts. */
async function askAi<T>(task: "auto" | "plan" | "review", fields: Record<string, string> = {}): Promise<T> {
  const body = new FormData();
  for (const [name, value] of Object.entries({ ...fields, task })) body.set(name, value);
  const response = await fetch("/side-quests/ai", { method: "POST", body });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return (await response.json()) as T;
}

/**
 * A button press that may take a minute. Plain state on purpose: React finishes async
 * transitions together, so useActionState here would also delay other forms' results.
 */
function useAiTask<T extends { ok: boolean; error?: string }>(task: "plan" | "review") {
  const [state, setState] = useState<T | { ok: false; error: string } | null>(null);
  const [pending, setPending] = useState(false);
  async function run(fields?: Record<string, string>) {
    setPending(true);
    try {
      setState(await askAi<T>(task, fields));
    } catch {
      setState({ ok: false, error: "The AI could not be reached. Check your connection and try again." });
    } finally {
      setPending(false);
    }
  }
  return { state: state as T | null, pending, run };
}

/**
 * Automation: once per day per browser, asks the server to offer today's side quests
 * (the server re-checks the preference, the AI setup and whether today already has some).
 */
export function AutoSideQuests({ today }: { today: string }) {
  const router = useRouter();
  const [note, setNote] = useState<string | null>(null);
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const key = `levi.autoSideQuests.${today}`;
    try {
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, "1");
    } catch {
      // storage unavailable: the server still refuses a second batch for today
    }
    askAi<{ offered: number }>("auto").then(
      (result) => {
        if (result.offered > 0) {
          setNote(`${result.offered} new side quest${result.offered === 1 ? "" : "s"} for today.`);
          router.refresh();
        }
      },
      () => undefined, // automatic, so nothing to report; the Side quests page has the button
    );
  }, [today, router]);
  return note ? <p className="faint" role="status">{note}</p> : null;
}

/** "Plan my day": AI suggestions, each added through the normal Add Mission action. */
export function PlanMyDay() {
  const { state, pending, run } = useAiTask<PlanResult>("plan");
  return (
    <div className="stack-sm">
      <div>
        <button className="button" type="button" onClick={() => void run()} disabled={pending}>{pending ? "Planning…" : "Plan my day with AI"}</button>
      </div>
      {state?.error ? <p className="notice error" role="alert">{state.error}</p> : null}
      {state?.ok && state.items && state.today ? (
        <div className="items">
          {state.items.map((item) => (
            <article className="item" key={item.title}>
              <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                <span className="item-title">{item.title}</span>
                <span className="faint">{item.priority}{item.estimate_minutes ? ` · ~${item.estimate_minutes} min` : ""}</span>
              </div>
              {item.why ? <p className="faint">{item.why}</p> : null}
              <ActionForm
                action={createMission}
                submitLabel="Add to today"
                submitClassName="button ghost tiny"
                hidden={{
                  missionDate: state.today!,
                  title: item.title,
                  priority: item.priority,
                  estimateMinutes: item.estimate_minutes ? String(item.estimate_minutes) : "",
                  notes: "Suggested by the AI day plan.",
                }}
              >
                {null}
              </ActionForm>
            </article>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** AI weekly review from the same numbers the Week page shows. */
export function WeekAiReview({ weekSummary }: { weekSummary: string }) {
  const { state, pending, run } = useAiTask<ReviewResult>("review");
  return (
    <div className="stack-sm">
      <div>
        <button className="button ghost" type="button" onClick={() => void run({ weekSummary })} disabled={pending}>{pending ? "Reviewing…" : "Review my week with AI"}</button>
      </div>
      {state?.error ? <p className="notice error" role="alert">{state.error}</p> : null}
      {state?.ok && state.review ? (
        <div className="stack-sm">
          {state.review.wentWell ? <p><strong>Went well:</strong> {state.review.wentWell}</p> : null}
          {state.review.slipped ? <p><strong>Slipped:</strong> {state.review.slipped}</p> : null}
          {state.review.nextWeek.length ? (
            <div>
              <strong>Suggested for next week</strong> <span className="faint">(copy them into the form below)</span>
              <ul>{state.review.nextWeek.map((title) => <li key={title}>{title}</li>)}</ul>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

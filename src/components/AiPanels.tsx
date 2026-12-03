"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { autoOfferSideQuests, planMyDay, reviewMyWeek, type PlanResult, type ReviewResult } from "@/app/(app)/side-quests/actions";
import { createMission } from "@/app/(app)/missions/actions";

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
    void autoOfferSideQuests().then((result) => {
      if (result.offered > 0) {
        setNote(`${result.offered} new side quest${result.offered === 1 ? "" : "s"} for today.`);
        router.refresh();
      }
    });
  }, [today, router]);
  return note ? <p className="faint" role="status">{note}</p> : null;
}

/** "Plan my day": AI suggestions, each added through the normal Add Mission action. */
export function PlanMyDay() {
  const [state, run, pending] = useActionState<PlanResult | null>(planMyDay, null);
  return (
    <div className="stack-sm">
      <form action={run}>
        <button className="button" type="submit" disabled={pending}>{pending ? "Planning…" : "Plan my day with AI"}</button>
      </form>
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
  const [state, run, pending] = useActionState<ReviewResult | null, FormData>(reviewMyWeek, null);
  return (
    <div className="stack-sm">
      <form action={run}>
        <input type="hidden" name="weekSummary" value={weekSummary} />
        <button className="button ghost" type="submit" disabled={pending}>{pending ? "Reviewing…" : "Review my week with AI"}</button>
      </form>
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

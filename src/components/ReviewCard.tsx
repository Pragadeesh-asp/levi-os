"use client";

import { useState } from "react";
import { reviewCard } from "@/app/(app)/learning/actions";
import { ActionButton } from "@/components/ActionForm";

/** One question at a time: think first, look, then say honestly how it went. */
export function ReviewCard({ cardId, subject, question, answer }: { cardId: string; subject: string; question: string; answer: string }) {
  const [shown, setShown] = useState(false);
  return (
    <div className="review-card">
      <p className="faint">{subject}</p>
      <p className="review-question">{question}</p>
      {shown ? (
        <>
          <p className="review-answer">{answer}</p>
          <p className="faint">Did you know it?</p>
          <div className="item-actions">
            <ActionButton action={reviewCard} label="Forgot" fields={{ cardId, result: "again" }} variant="danger" pendingLabel="Saving…" />
            <ActionButton action={reviewCard} label="Knew it" fields={{ cardId, result: "good" }} pendingLabel="Saving…" />
            <ActionButton action={reviewCard} label="Easy" fields={{ cardId, result: "easy" }} pendingLabel="Saving…" />
          </div>
        </>
      ) : (
        <button type="button" className="button" onClick={() => setShown(true)}>
          Show the answer
        </button>
      )}
    </div>
  );
}

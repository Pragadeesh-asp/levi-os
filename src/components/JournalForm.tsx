"use client";

import { useState } from "react";
import { saveJournal } from "@/app/(app)/journal/actions";
import { ActionForm } from "@/components/ActionForm";
import { Field } from "@/components/ui";
import { mergeText, MOODS } from "@/lib/growth";

export interface JournalText {
  mood: number | null;
  grateful: string | null;
  learned: string | null;
  body: string | null;
  updated_at: string;
}

/**
 * One day's entry. The fields are controlled, so a save that fails (a dropped connection, an
 * entry that is too long) never loses what was written. When the saved day changes underneath,
 * from quick add or another device, the new words are added to what is being typed.
 */
export function JournalForm({ date, entry }: { date: string; entry: JournalText | null }) {
  const [mood, setMood] = useState(entry?.mood ?? null);
  const [grateful, setGrateful] = useState(entry?.grateful ?? "");
  const [learned, setLearned] = useState(entry?.learned ?? "");
  const [body, setBody] = useState(entry?.body ?? "");
  const [start, setStart] = useState(entry);
  if (entry?.updated_at !== start?.updated_at) {
    const merge = (field: "grateful" | "learned" | "body", mine: string) => mergeText(start?.[field] ?? "", mine, entry?.[field] ?? "");
    setStart(entry);
    setGrateful(merge("grateful", grateful));
    setLearned(merge("learned", learned));
    setBody(merge("body", body));
    if (mood === (start?.mood ?? null)) setMood(entry?.mood ?? null);
  }
  const id = `journal-${date}`;
  return (
    <ActionForm action={saveJournal} submitLabel="Save entry" hidden={{ entryDate: date, mood: mood ? String(mood) : "", expected: entry?.updated_at ?? "" }} resetOnSuccess={false}>
      <div>
        <p id={`${id}-mood`} style={{ fontSize: "0.92rem", fontWeight: 800, marginBottom: 6 }}>
          How was the day?
        </p>
        <div className="moods" role="group" aria-labelledby={`${id}-mood`}>
          {MOODS.map((option) => (
            <button key={option.value} type="button" aria-pressed={mood === option.value} onClick={() => setMood(mood === option.value ? null : option.value)}>
              <span aria-hidden="true">{option.face}</span>
              {option.label}
            </button>
          ))}
        </div>
      </div>
      <Field label="Grateful for" htmlFor={`${id}-grateful`}>
        <textarea id={`${id}-grateful`} name="grateful" rows={2} maxLength={2000} value={grateful} onChange={(event) => setGrateful(event.target.value)} placeholder="One thing is enough." />
      </Field>
      <Field label="Learned" htmlFor={`${id}-learned`}>
        <textarea id={`${id}-learned`} name="learned" rows={2} maxLength={2000} value={learned} onChange={(event) => setLearned(event.target.value)} placeholder="Something new, big or small." />
      </Field>
      <Field label="Anything else" htmlFor={`${id}-body`}>
        <textarea id={`${id}-body`} name="body" rows={5} maxLength={10_000} value={body} onChange={(event) => setBody(event.target.value)} />
      </Field>
    </ActionForm>
  );
}

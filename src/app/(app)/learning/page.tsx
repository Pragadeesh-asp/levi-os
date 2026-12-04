import type { Metadata } from "next";
import Link from "next/link";
import { ActionButton, ActionForm } from "@/components/ActionForm";
import { ReviewCard } from "@/components/ReviewCard";
import { Badge, ConfigurationNotice, EmptyState, Field, PageHeader, Panel, SignedOutState } from "@/components/ui";
import { formatMinutes } from "@/lib/growth";
import { getCards, getDueCards, getStudyLogs, getSubjects, getSubjectTotals, type LearningCard, type LearningSubject } from "@/lib/growth-queries";
import { getSessionContext, isSupabaseConfigured } from "@/lib/queries";
import { addCard, addSubject, deleteCard, deleteStudyLog, logStudy, renameSubject, setSubjectHidden, updateCard } from "./actions";

export const metadata: Metadata = { title: "Learning · LEVI Leveling" };

const LOGS_SHOWN = 15;
const CARDS_SHOWN = 100;

function SubjectSelect({ id, subjects, selected }: { id: string; subjects: LearningSubject[]; selected?: string }) {
  return (
    <Field label="Subject" htmlFor={id}>
      <select id={id} name="subjectId" required defaultValue={selected ?? subjects[0]?.id}>
        {subjects.map((subject) => (
          <option key={subject.id} value={subject.id}>
            {subject.name}
          </option>
        ))}
      </select>
    </Field>
  );
}

function CardFields({ id, card }: { id: string; card?: LearningCard }) {
  return (
    <>
      <Field label="Question" htmlFor={`${id}-question`}>
        <textarea id={`${id}-question`} name="question" rows={2} required maxLength={500} defaultValue={card?.question ?? ""} placeholder="What does borrowing do in Rust?" />
      </Field>
      <Field label="Answer" htmlFor={`${id}-answer`}>
        <textarea id={`${id}-answer`} name="answer" rows={2} required maxLength={2000} defaultValue={card?.answer ?? ""} placeholder="Lets you use a value without owning it." />
      </Field>
    </>
  );
}

export default async function LearningPage({ searchParams }: { searchParams: Promise<{ subject?: string | string[] }> }) {
  if (!isSupabaseConfigured()) return <ConfigurationNotice />;
  const session = await getSessionContext();
  if (!session) return <SignedOutState module="Learning" />;
  const { supabase, today } = session;
  const [allSubjects, totals, logs] = await Promise.all([getSubjects(supabase), getSubjectTotals(supabase, today), getStudyLogs(supabase, LOGS_SHOWN)]);
  const subjects = allSubjects.filter((subject) => !subject.archived_at);
  const hidden = allSubjects.filter((subject) => subject.archived_at);
  const { subject: wanted } = await searchParams;
  const opened = subjects.find((subject) => subject.id === wanted) ?? null;
  const [due, cards] = await Promise.all([
    getDueCards(supabase, subjects.map((subject) => subject.id), today, 1),
    opened ? getCards(supabase, opened.id, CARDS_SHOWN) : Promise.resolve([]),
  ]);
  const dueCount = subjects.reduce((sum, subject) => sum + (totals.get(subject.id)?.due ?? 0), 0);
  const cardCount = subjects.reduce((sum, subject) => sum + (totals.get(subject.id)?.cards ?? 0), 0);
  const names = new Map(allSubjects.map((subject) => [subject.id, subject.name]));
  const next = due[0] ?? null;

  return (
    <div className="stack" style={{ gap: 18 }}>
      <PageHeader eyebrow="Learning" title="Learn it once, keep it" description="Questions come back after 1, 3, 7, 14, 30 days and longer, just before you'd forget them." />

      {subjects.length === 0 ? (
        <Panel>
          <EmptyState title="What are you learning?" description="Add a subject or a skill: Rust, piano, the Psalms, electronics. Then log study time and save what you want to remember." />
        </Panel>
      ) : (
        <Panel>
          <div className="stack-sm">
            <div className="row-between">
              <h2>Today&apos;s questions</h2>
              {dueCount ? <Badge tone="high">{dueCount} left</Badge> : null}
            </div>
            {next ? (
              <ReviewCard key={`${next.id}-${next.reviews}`} cardId={next.id} subject={names.get(next.subject_id) ?? ""} question={next.question} answer={next.answer} />
            ) : (
              <p className="muted">{cardCount ? "Nothing due. Clearing a day's questions earns 15 XP." : "Save your first question below and it comes back tomorrow."}</p>
            )}
          </div>
        </Panel>
      )}

      <div className="grid-wide">
        <div className="stack" style={{ gap: 18 }}>
          {subjects.length ? (
            <Panel>
              <h2>Subjects</h2>
              <div className="items">
                {subjects.map((subject) => {
                  const row = totals.get(subject.id);
                  return (
                    <article className="item" key={subject.id}>
                      <div className="row" style={{ gap: 8 }}>
                        <span className="item-title" style={{ overflowWrap: "anywhere" }}>{subject.name}</span>
                        {row?.due ? <Badge tone="high">{row.due} due</Badge> : null}
                      </div>
                      <p className="faint">
                        {row?.minutes_week ? `${formatMinutes(row.minutes_week)} this week · ` : ""}
                        {row?.minutes_total ? `${formatMinutes(row.minutes_total)} in all · ` : ""}
                        {row?.cards ?? 0} question{row?.cards === 1 ? "" : "s"}
                        {row?.known ? `, ${row.known} well known` : ""}
                      </p>
                      <div className="item-actions">
                        <Link className="button ghost tiny" href={opened?.id === subject.id ? "/learning" : `/learning?subject=${subject.id}#questions`}>
                          {opened?.id === subject.id ? "Close questions" : "See questions"}
                        </Link>
                      </div>
                      <details className="utility">
                        <summary>Rename or hide</summary>
                        <div className="stack">
                          <ActionForm action={renameSubject} submitLabel="Save name" submitClassName="button secondary tiny" hidden={{ subjectId: subject.id }} resetOnSuccess={false}>
                            <Field label="Name" htmlFor={`subject-${subject.id}`}>
                              <input id={`subject-${subject.id}`} name="name" required maxLength={80} defaultValue={subject.name} autoComplete="off" />
                            </Field>
                          </ActionForm>
                          <ActionButton action={setSubjectHidden} label="Hide this subject" fields={{ subjectId: subject.id, hidden: "true" }} variant="danger" />
                        </div>
                      </details>
                    </article>
                  );
                })}
              </div>
            </Panel>
          ) : null}

          {opened ? (
            <Panel>
              <div id="questions">
                <h2>{opened.name}: questions</h2>
                {cards.length === 0 ? <p className="muted" style={{ marginTop: 8 }}>None yet.</p> : null}
                <div className="items">
                  {cards.map((card) => (
                    <article className="item" key={card.id}>
                      <p className="item-title" style={{ overflowWrap: "anywhere" }}>{card.question}</p>
                      <p className="faint">{card.due_on <= today ? "Due now" : `Back on ${card.due_on}`}</p>
                      <details className="utility">
                        <summary>Answer, edit or delete</summary>
                        <div className="stack">
                          <p style={{ whiteSpace: "pre-line", overflowWrap: "anywhere" }}>{card.answer}</p>
                          <ActionForm action={updateCard} submitLabel="Save question" submitClassName="button secondary tiny" hidden={{ cardId: card.id }} resetOnSuccess={false}>
                            <CardFields id={`card-${card.id}`} card={card} />
                          </ActionForm>
                          <ActionButton action={deleteCard} label="Delete question" fields={{ cardId: card.id }} variant="danger" pendingLabel="Deleting…" />
                        </div>
                      </details>
                    </article>
                  ))}
                </div>
                {cards.length === CARDS_SHOWN ? <p className="faint">Showing the newest {CARDS_SHOWN}.</p> : null}
              </div>
            </Panel>
          ) : null}
        </div>

        <div className="stack" style={{ gap: 18 }}>
          {subjects.length ? (
            <>
              <Panel>
                <div className="stack-sm">
                  <h2>Save something to remember</h2>
                  <ActionForm action={addCard} submitLabel="Save question">
                    <SubjectSelect id="card-subject" subjects={subjects} selected={opened?.id} />
                    <CardFields id="new-card" />
                  </ActionForm>
                </div>
              </Panel>
              <Panel>
                <div className="stack-sm">
                  <h2>Log study time</h2>
                  <ActionForm action={logStudy} submitLabel="Save time">
                    <div className="field-row">
                      <SubjectSelect id="study-subject" subjects={subjects} selected={opened?.id} />
                      <Field label="How long" htmlFor="study-time">
                        <input id="study-time" name="time" required placeholder="45 min" autoComplete="off" />
                      </Field>
                      <Field label="Date" htmlFor="study-date">
                        <input id="study-date" name="studyDate" type="date" required defaultValue={today} max={today} />
                      </Field>
                    </div>
                    <Field label="What you covered" htmlFor="study-note">
                      <input id="study-note" name="note" maxLength={1000} placeholder="Optional" autoComplete="off" />
                    </Field>
                  </ActionForm>
                  {logs.length ? (
                    <div className="items">
                      {logs.map((log) => (
                        <article className="item" key={log.id}>
                          <p>
                            <strong>{names.get(log.subject_id)}</strong> {formatMinutes(log.minutes)} <span className="faint">{log.study_date}</span>
                          </p>
                          {log.note ? <p className="faint" style={{ overflowWrap: "anywhere" }}>{log.note}</p> : null}
                          <details className="utility">
                            <summary>Remove</summary>
                            <ActionButton action={deleteStudyLog} label="Remove this" fields={{ logId: log.id }} variant="danger" pendingLabel="Removing…" />
                          </details>
                        </article>
                      ))}
                    </div>
                  ) : null}
                </div>
              </Panel>
            </>
          ) : null}
          <Panel>
            <div className="stack-sm">
              <h2>Add a subject</h2>
              <ActionForm action={addSubject} submitLabel="Add subject">
                <Field label="Subject or skill" htmlFor="new-subject">
                  <input id="new-subject" name="name" required maxLength={80} placeholder="Rust" autoComplete="off" />
                </Field>
              </ActionForm>
              {hidden.length ? (
                <details className="utility">
                  <summary>Hidden subjects ({hidden.length})</summary>
                  <div className="items">
                    {hidden.map((subject) => (
                      <article className="item" key={subject.id}>
                        <span className="item-title">{subject.name}</span>
                        <ActionButton action={setSubjectHidden} label="Show again" fields={{ subjectId: subject.id, hidden: "false" }} />
                      </article>
                    ))}
                  </div>
                </details>
              ) : null}
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}

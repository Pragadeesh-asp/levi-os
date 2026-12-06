import type { Metadata } from "next";
import { ActionButton, ActionForm } from "@/components/ActionForm";
import { FindPlace, PlaceSpot } from "@/components/PlaceLocation";
import { Badge, ConfigurationNotice, EmptyState, Field, PageHeader, Panel, ProgressBar, SignedOutState } from "@/components/ui";
import { addDays, startOfWeek } from "@/lib/dates";
import { PLACE_KINDS, weekStreak } from "@/lib/growth";
import { PLACE_COLORS, SectionArt } from "@/components/SectionArt";
import { getPlaces, getPlaceTotals, getRecentVisits, type Place, type PlaceTotals } from "@/lib/growth-queries";
import { getSessionContext, isSupabaseConfigured } from "@/lib/queries";
import { addPlace, checkIn, deletePlace, setPlaceHidden, undoVisit, updatePlace } from "./actions";

export const metadata: Metadata = { title: "Places · LEVI Leveling" };

const VISITS_SHOWN = 30;

function PlaceFields({ id, place }: { id: string; place?: Place }) {
  return (
    <div className="field-row">
      <Field label="Name" htmlFor={`${id}-name`}>
        <input id={`${id}-name`} name="name" required maxLength={80} defaultValue={place?.name ?? ""} placeholder="Church" autoComplete="off" />
      </Field>
      <Field label="What it's for" htmlFor={`${id}-kind`}>
        <select id={`${id}-kind`} name="kind" defaultValue={place?.kind ?? "faith"}>
          {Object.entries(PLACE_KINDS).map(([kind, label]) => (
            <option key={kind} value={kind}>
              {label}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Goal" htmlFor={`${id}-goal`}>
        <select id={`${id}-goal`} name="goal" defaultValue={place?.goal_per_week ?? ""}>
          <option value="">No goal</option>
          {[1, 2, 3, 4, 5, 6, 7].map((count) => (
            <option key={count} value={count}>
              {count === 1 ? "Every week" : `${count} times a week`}
            </option>
          ))}
        </select>
      </Field>
    </div>
  );
}

function PlaceCard({ place, totals, today, visitedToday }: { place: Place; totals: PlaceTotals | undefined; today: string; visitedToday: boolean }) {
  const weeks = totals?.weeks ?? {};
  const thisWeek = weeks[startOfWeek(today)] ?? 0;
  const streak = weekStreak(weeks, place.goal_per_week, today);
  const total = totals?.total ?? 0;
  return (
    <article className="item place-item">
      <div className="place-emblem" style={{ background: PLACE_COLORS[place.kind].soft }}>
        <SectionArt art={`place-${place.kind}`} color={PLACE_COLORS[place.kind].color} />
      </div>
      <div className="stack-sm place-body">
        <div className="row" style={{ gap: 8 }}>
          <span className="item-title" style={{ overflowWrap: "anywhere" }}>{place.name}</span>
          <Badge>{PLACE_KINDS[place.kind]}</Badge>
          {streak > 0 ? <Badge tone="active">{streak} week{streak === 1 ? "" : "s"} in a row</Badge> : null}
          {visitedToday ? <Badge tone="completed">been today</Badge> : null}
        </div>
        <p className="faint">{total === 0 ? "No visits yet." : `${total} visit${total === 1 ? "" : "s"} · last on ${totals?.last_visit}`}</p>
        {place.goal_per_week ? (
          <div className="stack-sm" style={{ gap: 4 }}>
            <span className="faint">
              {thisWeek} of {place.goal_per_week} this week
            </span>
            <ProgressBar value={(thisWeek / place.goal_per_week) * 100} label={`${place.name}: visits this week`} tone={thisWeek >= place.goal_per_week ? "success" : undefined} />
          </div>
        ) : null}
        {visitedToday ? null : (
          <div className="item-actions">
            <ActionButton action={checkIn} label="I'm here" fields={{ placeId: place.id }} pendingLabel="Saving…" effect="impact" />
          </div>
        )}
        <details className="utility">
          <summary>{visitedToday ? "Add a note, or another day" : "Add a visit with a note or date"}</summary>
          <ActionForm action={checkIn} submitLabel="Save visit" submitClassName="button secondary tiny" hidden={{ placeId: place.id }}>
            <div className="field-row">
              <Field label="Date" htmlFor={`visit-date-${place.id}`}>
                <input id={`visit-date-${place.id}`} name="visitDate" type="date" required defaultValue={today} min={addDays(today, -30)} max={today} />
              </Field>
              <Field label="Note" htmlFor={`visit-note-${place.id}`}>
                <input id={`visit-note-${place.id}`} name="note" maxLength={1000} placeholder="What stayed with you?" autoComplete="off" />
              </Field>
            </div>
          </ActionForm>
        </details>
        <details className="utility">
          <summary>Change, location, hide</summary>
          <div className="stack">
            <ActionForm action={updatePlace} submitLabel="Save place" submitClassName="button secondary tiny" hidden={{ placeId: place.id }} resetOnSuccess={false}>
              <PlaceFields id={`place-${place.id}`} place={place} />
            </ActionForm>
            <PlaceSpot placeId={place.id} saved={place.latitude !== null} />
            {total === 0 ? (
              <ActionButton action={deletePlace} label="Delete" fields={{ placeId: place.id }} variant="danger" pendingLabel="Deleting…" />
            ) : (
              <ActionButton action={setPlaceHidden} label="Hide this place" fields={{ placeId: place.id, hidden: "true" }} variant="danger" />
            )}
          </div>
        </details>
      </div>
    </article>
  );
}

export default async function PlacesPage() {
  if (!isSupabaseConfigured()) return <ConfigurationNotice />;
  const session = await getSessionContext();
  if (!session) return <SignedOutState module="Places" />;
  const { supabase, today } = session;
  const [places, totals, visits] = await Promise.all([getPlaces(supabase), getPlaceTotals(supabase), getRecentVisits(supabase, VISITS_SHOWN)]);
  const open = places.filter((place) => !place.archived_at);
  const hidden = places.filter((place) => place.archived_at);
  const names = new Map(places.map((place) => [place.id, place.name]));
  const located = open.filter((place) => place.latitude !== null).map(({ id, name, latitude, longitude }) => ({ id, name, latitude, longitude }));

  return (
    <div className="stack" style={{ gap: 18 }}>
      <PageHeader eyebrow="Places" title="Where you keep showing up" description="Church, the library, the gym, Grandma's. Tap when you're there. Nothing tracks you, and the AI never sees this page." />
      <div className="grid-wide">
        <Panel>
          <div className="row-between" style={{ alignItems: "flex-start" }}>
            <h2>Your places</h2>
            {located.length ? <FindPlace places={located} /> : null}
          </div>
          {open.length === 0 ? (
            <div style={{ marginTop: 12 }}>
              <EmptyState title="No places yet" description="Add one you want to visit more often. Each visit earns 10 XP, up to three a day." />
            </div>
          ) : (
            <div className="items">
              {open.map((place) => (
                <PlaceCard key={place.id} place={place} totals={totals.get(place.id)} today={today} visitedToday={totals.get(place.id)?.last_visit === today} />
              ))}
            </div>
          )}
        </Panel>

        <div className="stack" style={{ gap: 18 }}>
          <Panel>
            <div className="stack-sm">
              <h2>Add a place</h2>
              <ActionForm action={addPlace} submitLabel="Add place">
                <PlaceFields id="new-place" />
              </ActionForm>
            </div>
          </Panel>
          <Panel>
            <h2>Recent visits</h2>
            {visits.length === 0 ? (
              <p className="muted" style={{ marginTop: 8 }}>Your visits and notes will be listed here.</p>
            ) : (
              <div className="items">
                {visits.map((visit) => (
                  <article className="item" key={visit.id}>
                    <p>
                      <strong>{names.get(visit.place_id)}</strong> <span className="faint">{visit.visit_date}</span>
                    </p>
                    {visit.note ? <p style={{ whiteSpace: "pre-line", overflowWrap: "anywhere" }}>{visit.note}</p> : null}
                    <details className="utility">
                      <summary>Remove</summary>
                      <ActionButton action={undoVisit} label="Remove this visit" fields={{ visitId: visit.id }} variant="danger" pendingLabel="Removing…" />
                    </details>
                  </article>
                ))}
              </div>
            )}
          </Panel>
          {hidden.length ? (
            <Panel>
              <details className="utility">
                <summary>Hidden places ({hidden.length})</summary>
                <div className="items">
                  {hidden.map((place) => (
                    <article className="item" key={place.id}>
                      <span className="item-title">{place.name}</span>
                      <ActionButton action={setPlaceHidden} label="Show again" fields={{ placeId: place.id, hidden: "false" }} />
                    </article>
                  ))}
                </div>
              </details>
            </Panel>
          ) : null}
        </div>
      </div>
    </div>
  );
}

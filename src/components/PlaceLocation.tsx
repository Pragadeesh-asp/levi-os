"use client";

import { useState } from "react";
import { checkIn, setPlaceSpot } from "@/app/(app)/places/actions";
import { ActionForm } from "@/components/ActionForm";
import { nearestPlace, type Spot } from "@/lib/growth";

/**
 * Location is asked for only when a button here is pressed, used once, and compared on this
 * device. The app never follows anyone: a web page can't, and this one doesn't try.
 */
function askLocation(): Promise<GeolocationCoordinates> {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) {
      reject(new Error("This browser can't share your location."));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => resolve(position.coords),
      (error) =>
        reject(
          new Error(
            error.code === error.PERMISSION_DENIED
              ? "Location is turned off for this site. You can allow it in your browser settings, or just tap “I'm here” on a place."
              : "Your location could not be found. Try again outside or near a window.",
          ),
        ),
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 30_000 },
    );
  });
}

const message = (error: unknown) => (error instanceof Error ? error.message : "Your location could not be found.");

/** "Where am I?": suggests the saved place closest to the person, ready to check in. */
export function FindPlace({ places }: { places: (Spot & { name: string })[] }) {
  const [state, setState] = useState<{ kind: "idle" | "looking" } | { kind: "found"; place: { id: string; name: string } } | { kind: "said"; text: string }>({ kind: "idle" });
  async function find() {
    setState({ kind: "looking" });
    try {
      const here = await askLocation();
      const nearest = nearestPlace(places, here);
      setState(nearest ? { kind: "found", place: nearest.place } : { kind: "said", text: "None of your saved locations is near here." });
    } catch (error) {
      setState({ kind: "said", text: message(error) });
    }
  }
  return (
    <div className="stack-sm">
      <div>
        <button type="button" className="button secondary" onClick={() => void find()} disabled={state.kind === "looking"}>
          {state.kind === "looking" ? "Looking…" : "Where am I?"}
        </button>
      </div>
      {state.kind === "said" ? <p className="notice info" role="status">{state.text}</p> : null}
      {state.kind === "found" ? (
        <div role="status">
          <p style={{ marginBottom: 8 }}>
            You&apos;re at <strong>{state.place.name}</strong>.
          </p>
          <ActionForm action={checkIn} submitLabel="I'm here" hidden={{ placeId: state.place.id }} effect="impact">
            {null}
          </ActionForm>
        </div>
      ) : null}
    </div>
  );
}

/** Saves or forgets one place's location. */
export function PlaceSpot({ placeId, saved }: { placeId: string; saved: boolean }) {
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, setPending] = useState(false);
  async function run(task: () => Promise<{ ok: boolean; message?: string; error?: string }>) {
    setNote(null);
    setPending(true);
    try {
      const result = await task();
      setNote({ ok: result.ok, text: result.message ?? result.error ?? "" });
    } catch (error) {
      setNote({ ok: false, text: message(error) });
    } finally {
      setPending(false);
    }
  }
  const save = async () => {
    const here = await askLocation();
    if (here.accuracy > 500) throw new Error(`Your location is only known to within ${Math.round(here.accuracy)} m. Try again outside, or on your phone.`);
    return setPlaceSpot(placeId, { latitude: here.latitude, longitude: here.longitude });
  };
  return (
    <div className="stack-sm">
      <div className="row">
        <button type="button" className="button secondary tiny" disabled={pending} onClick={() => void run(save)}>
          {pending ? "Working…" : saved ? "Update its location" : "I'm there now: save its location"}
        </button>
        {saved ? (
          <button type="button" className="button ghost tiny" disabled={pending} onClick={() => void run(() => setPlaceSpot(placeId, null))}>
            Forget it
          </button>
        ) : null}
      </div>
      {note ? <p className={`notice ${note.ok ? "success" : "error"}`} role={note.ok ? "status" : "alert"}>{note.text}</p> : null}
    </div>
  );
}

"use client";

import { useSyncExternalStore } from "react";

/** Given by the Android app only (apps/android); on the website there is nothing to show. */
interface Phone {
  reminders(): string;
  setReminders(morning: string, night: string): void;
}
const phone = () => (window as { LeviPhone?: Phone }).LeviPhone;

const CHANGED = "levi-reminders";
const subscribe = (listener: () => void) => {
  addEventListener(CHANGED, listener);
  return () => removeEventListener(CHANGED, listener);
};
const read = () => phone()?.reminders() ?? null;

const ROWS = [
  { at: 0, label: "In the morning", usual: "08:00" },
  { at: 1, label: "At night", usual: "21:30" },
];

export function Reminders() {
  const saved = useSyncExternalStore(subscribe, read, () => null);
  if (saved === null) return null;
  const times = saved.split(",");
  const save = (at: number, time: string) => {
    const next = times.map((old, i) => (i === at ? time : old));
    phone()?.setReminders(next[0] ?? "", next[1] ?? "");
    dispatchEvent(new Event(CHANGED));
  };
  return (
    <section className="panel" aria-labelledby="reminders-title">
      <div className="stack-sm">
        <p className="eyebrow">Reminders</p>
        <h2 id="reminders-title">Should Levi remind you?</h2>
        <p className="muted">Both are off until you turn them on. They stay on this phone and may come a few minutes late.</p>
        {ROWS.map(({ at, label, usual }) => (
          <div className="row-between" key={label}>
            <label className="check-chip">
              <input type="checkbox" checked={!!times[at]} onChange={(event) => save(at, event.target.checked ? usual : "")} />
              <span>{label}</span>
            </label>
            {times[at] ? (
              <input type="time" style={{ width: "auto" }} aria-label={`${label}, time`} value={times[at]} onChange={(event) => event.target.value && save(at, event.target.value)} />
            ) : (
              <span className="muted">Off</span>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

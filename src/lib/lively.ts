import { GROUPS, ICONS, neighbour, sectionFor } from "./sections";

/** Short vibrations for phones that support them; everywhere else this does nothing. */
export function buzz(kind: "key" | "tap" | "good") {
  if (typeof navigator === "undefined") return;
  navigator.vibrate?.({ key: 5, tap: 10, good: [16, 40, 26] }[kind]);
}

/** Small pictures for words people type often, drawn with the app's own icons. */
const PICTURES: [RegExp, keyof typeof ICONS, string][] = [
  [/\b(spen[dt]|paid|bought|rupees?|rs)$/i, "coin", "#ffc93c"],
  [/\b(split|owes?|lent)$/i, "hand", "#ffc93c"],
  [/\b(studied|study|read|learnt|learned|book)$/i, "bulb", "#ffd84a"],
  [/\b(habit|gym|workout|walked|ran|run)$/i, "flame", "#ff8c4a"],
  [/\b(focus|work|worked)$/i, "hourglass", "#7cc7ff"],
  [/\b(grateful|happy|love|thanks)$/i, "sparkles", "#ff8cc0"],
  [/\b(slept|sleep|woke|tired)$/i, "moon", "#8f8df7"],
  [/\b(done|finished|completed)$/i, "flag", "#5dd6a0"],
];

/** The picture for the word just finished at the end of the text, if it has one. */
export function pictureFor(text: string): { icon: string; color: string } | null {
  const hit = PICTURES.find(([word]) => word.test(text));
  return hit ? { icon: ICONS[hit[1]], color: hit[2] } : null;
}

/** Where a key leads: 1 is Home, 2 to 5 the hubs, and the arrows the pages beside this one. */
export function pageForKey(key: string, pathname: string): string | null {
  if (key === "1") return "/home";
  if (/^[2-5]$/.test(key)) return GROUPS[Number(key) - 2].href;
  if (key === "ArrowLeft" || key === "ArrowRight") return besidePage(pathname, key === "ArrowRight" ? 1 : -1);
  return null;
}

export function besidePage(pathname: string, step: 1 | -1): string | null {
  // A hub page has no page beside it; only the pages inside a hub do.
  return pathname.startsWith("/hub/") ? null : neighbour(sectionFor(pathname).key, step)?.href ?? null;
}

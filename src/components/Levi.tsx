import type { Mood } from "@/lib/chat/cards";

/**
 * Levi, the star sprite: LEVI Leveling's mascot. One drawing with five moods:
 * hi (bright eyes), happy (smiling eyes), cheer (happy and jumping), think (looking up)
 * and shy (eyes shut, hands over its face, for while a password is typed).
 *
 * The drawing is built here from numbers and fixed colours only, so it is inserted as markup.
 */

/** Levi's moods, and the two sadder faces of the feeling slider. */
export type Face = Mood | "low" | "sad";

/** Levi's face for a feeling from -3 to 3. */
export const faceFor = (score: number): Face => (score <= -1.5 ? "sad" : score <= -0.5 ? "low" : score < 0.5 ? "hi" : score < 2.5 ? "happy" : "cheer");

const INK = "#1d1a4a";
const POINTS = Array.from({ length: 10 }, (_, i) => {
  const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 25 : 50;
  return `${(60 + Math.cos(a) * r).toFixed(1)},${(66 + Math.sin(a) * r).toFixed(1)}`;
}).join(" ");

function eyes(mood: Face): string {
  return [51, 69]
    .map((x) => {
      const y = 64;
      if (mood === "happy" || mood === "cheer") return `<path d="M${x - 6} ${y + 2} q6 -9 12 0" fill="none" stroke="${INK}" stroke-width="3.8" stroke-linecap="round"/>`;
      if (mood === "shy") return `<path d="M${x - 6} ${y} q6 5 12 0" fill="none" stroke="${INK}" stroke-width="3.5" stroke-linecap="round"/>`;
      const up = mood === "think" ? -2 : 0;
      return `<ellipse cx="${x}" cy="${y}" rx="5.6" ry="7.6" fill="${INK}"/><circle cx="${x - 1.6}" cy="${y - 3 + up}" r="2.3" fill="#fff"/><circle cx="${x + 2}" cy="${y + 2.6}" r="1.1" fill="#fff"/>`;
    })
    .join("");
}

function mouth(mood: Face): string {
  const x = 60, y = 76;
  if (mood === "happy" || mood === "cheer") return `<path d="M${x - 7} ${y - 1} q7 10 14 0z" fill="${INK}"/><path d="M${x - 3.5} ${y + 3.2} q3.5 -2.5 7 0" fill="#ff8cc0"/>`;
  if (mood === "think") return `<circle cx="${x + 1}" cy="${y + 1}" r="2.6" fill="${INK}"/>`;
  if (mood === "shy") return `<path d="M${x - 3} ${y} q3 2.5 6 0" fill="none" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/>`;
  if (mood === "low") return `<path d="M${x - 5} ${y + 1} h10" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`;
  if (mood === "sad") return `<path d="M${x - 5} ${y + 4} q5 -6 10 0" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`;
  return `<path d="M${x - 5} ${y - 1} q5 6 10 0" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`;
}

function sparkle(x: number, y: number, r: number, fill: string): string {
  const k = r * 0.3;
  return `<path class="levi-twinkle" d="M${x} ${y - r}L${x + k} ${y - k}L${x + r} ${y}L${x + k} ${y + k}L${x} ${y + r}L${x - k} ${y + k}L${x - r} ${y}L${x - k} ${y - k}Z" fill="${fill}" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>`;
}

export function leviMarkup(mood: Face): string {
  const blush = [43, 77].map((x) => `<ellipse cx="${x}" cy="74" rx="6" ry="3.4" fill="#ff8cc0" opacity="${mood === "shy" ? 0.95 : 0.6}"/>`).join("");
  const hands = mood === "shy" ? `<circle cx="47" cy="63" r="8" fill="#fff" stroke="${INK}" stroke-width="3"/><circle cx="73" cy="63" r="8" fill="#fff" stroke="${INK}" stroke-width="3"/>` : "";
  const brows = mood === "sad" ? `<path d="M45 55 l9 -5 M75 55 l-9 -5" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>` : "";
  const extra = mood === "cheer" ? sparkle(14, 30, 7, "#ffd84a") + sparkle(108, 92, 6, "#8f8df7") : brows;
  return (
    `<polygon points="${POINTS}" fill="#ffd84a" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>` +
    `<path d="M40 44 q6 -6 12 -4" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round"/>` +
    eyes(mood) + blush + mouth(mood) + hands +
    sparkle(104, 22, 7, "#fff") + sparkle(16, 98, 5, "#ff8cc0") + extra
  );
}

export type Motion = "bob" | "wave" | "jump" | "still";

export function Levi({ mood = "hi", motion = "bob", size, className }: { mood?: Face; motion?: Motion; size?: number; className?: string }) {
  const motionClass = mood === "cheer" && motion !== "still" ? "levi-jump" : `levi-${motion}`;
  return (
    <svg
      className={`levi ${className ?? ""}`}
      viewBox="0 0 120 120"
      width={size}
      height={size}
      aria-hidden="true"
      focusable="false"
      data-mood={mood}
      // Keyed by mood so a change of mood restarts the motion (a fresh jump for each cheer).
      key={mood}
      dangerouslySetInnerHTML={{ __html: `<g class="${motionClass}">${leviMarkup(mood)}</g>` }}
    />
  );
}

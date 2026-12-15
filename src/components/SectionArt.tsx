import type { SectionKey } from "@/lib/sections";
import type { PlaceKind } from "@/types/database";

/**
 * The anime-style emblem drawn for every section and every kind of place: one subject in
 * thick ink, sitting in a burst of speed lines, with a few sparkles. Every emblem shares the
 * ink, the line weight and the burst, so different pages still look like one set.
 *
 * The drawings are fixed strings built here from numbers and colours only (nothing a person
 * typed reaches them), so they are inserted as markup.
 */

export type ArtKey = SectionKey | `place-${PlaceKind}`;

const INK = "#1d1a4a";
const S = (width = 3) => `stroke="${INK}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round"`;

function star(x: number, y: number, r: number, fill: string, cls = "art-twinkle"): string {
  const k = r * 0.28;
  return `<path class="${cls}" d="M${x} ${y - r}L${x + k} ${y - k}L${x + r} ${y}L${x + k} ${y + k}L${x} ${y + r}L${x - k} ${y + k}L${x - r} ${y}L${x - k} ${y - k}Z" fill="${fill}" ${S(2.5)}/>`;
}

function burst(color: string): string {
  const lines = Array.from({ length: 28 }, (_, i) => {
    const a = (i / 28) * Math.PI * 2;
    const x1 = (100 + Math.cos(a) * 34).toFixed(1), y1 = (70 + Math.sin(a) * 34).toFixed(1);
    const x2 = (100 + Math.cos(a) * 190).toFixed(1), y2 = (70 + Math.sin(a) * 190).toFixed(1);
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${i % 2 ? color : INK}" stroke-width="${i % 3 ? 2 : 5}" opacity="${i % 2 ? 0.9 : 0.5}"/>`;
  });
  return `<g class="art-rays">${lines.join("")}</g>`;
}

const deg = (d: number) => (d * Math.PI) / 180;

const DRAW: Record<ArtKey, (c: string) => string> = {
  home: () => {
    const pts = Array.from({ length: 10 }, (_, i) => {
      const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 26 : 52;
      return `${(100 + Math.cos(a) * r).toFixed(1)},${(76 + Math.sin(a) * r).toFixed(1)}`;
    }).join(" ");
    return `<g class="art-float"><polygon points="${pts}" fill="#ffd84a" ${S(4)}/><ellipse cx="91" cy="74" rx="5" ry="7" fill="${INK}"/><ellipse cx="109" cy="74" rx="5" ry="7" fill="${INK}"/>` +
      `<circle cx="89.5" cy="71" r="2" fill="#fff"/><circle cx="107.5" cy="71" r="2" fill="#fff"/><ellipse cx="83" cy="84" rx="6" ry="3.4" fill="#ff8cc0"/><ellipse cx="117" cy="84" rx="6" ry="3.4" fill="#ff8cc0"/>` +
      `<path d="M94 85 q6 7 12 0" fill="none" ${S(3)}/></g>${star(158, 30, 9, "#fff")}${star(44, 108, 7, "#ff8cc0")}`;
  },
  owed: (c) =>
    `<g class="art-float"><circle cx="72" cy="78" r="30" fill="${c}" ${S()}/><circle cx="72" cy="78" r="20" fill="none" ${S(2.5)}/><text x="72" y="88" text-anchor="middle" class="art-sfx" font-size="28" fill="${INK}">₹</text>` +
    `<path d="M112 60 h44 m-12 -12 l12 12 l-12 12 M156 98 h-44 m12 -12 l-12 12 l12 12" fill="none" ${S(5)}/></g>${star(40, 30, 8, "#fff")}${star(168, 124, 8, "#ffd84a")}`,
  today: () =>
    `<circle cx="100" cy="96" r="38" fill="#ffd84a" ${S()}/>` +
    [-60, -30, 0, 30, 60].map((d) => `<line x1="${(100 + Math.sin(deg(d)) * 46).toFixed(1)}" y1="${(96 - Math.cos(deg(d)) * 46).toFixed(1)}" x2="${(100 + Math.sin(deg(d)) * 66).toFixed(1)}" y2="${(96 - Math.cos(deg(d)) * 66).toFixed(1)}" ${S(5)}/>`).join("") +
    `<path d="M-4 106 q104 -22 208 0 v40 h-208z" fill="#9ad49a" ${S()}/>${star(160, 30, 9, "#fff")}`,
  missions: (c) =>
    `<g class="art-float"><circle cx="100" cy="72" r="40" fill="#fff" ${S()}/><circle cx="100" cy="72" r="26" fill="${c}" ${S()}/><circle cx="100" cy="72" r="11" fill="#fff" ${S()}/></g>` +
    `<line x1="160" y1="20" x2="104" y2="70" ${S(6)}/><path d="M160 20 l14 -4 l-4 14 z M150 24 l10 -14 M156 30 l14 -10" fill="${c}" ${S(3)}/>${star(48, 30, 9, "#ffd84a")}`,
  habits: () =>
    `<g class="art-float"><path d="M100 22 c26 24 34 40 20 64 c18 -6 24 -22 22 -32 c16 22 12 56 -18 66 c-34 10 -60 -14 -52 -44 c4 14 14 18 20 18 c-14 -22 -6 -48 8 -72z" fill="#ff8c4a" ${S()}/>` +
    `<path d="M100 70 c10 10 12 20 6 30 c-10 6 -22 -2 -18 -14 c2 8 8 8 8 8 c-4 -10 0 -18 4 -24z" fill="#ffd84a" ${S(2.5)}/></g>` +
    `<text x="160" y="118" class="art-sfx" font-size="24" fill="${INK}">x9</text>${star(40, 36, 8, "#fff")}`,
  focus: (c) =>
    `<g class="art-float"><circle cx="100" cy="72" r="56" fill="none" stroke="${c}" stroke-width="6" stroke-dasharray="6 10"/><path d="M76 24 h48 M76 120 h48" ${S(6)}/>` +
    `<path d="M80 26 q0 30 20 46 q20 -16 20 -46z M80 118 q0 -30 20 -46 q20 16 20 46z" fill="#fff" ${S()}/><path d="M88 110 q12 -14 24 0z M94 40 h12" fill="${c}" ${S(2.5)}/></g>`,
  quests: (c) =>
    `<path d="M20 128 l50 -70 l22 26 l24 -46 l64 90z" fill="#fff" ${S()}/><path d="M116 38 l-10 18 l20 0z" fill="#dff5ea" ${S(2.5)}/>` +
    `<line x1="116" y1="38" x2="116" y2="6" ${S(4)}/><path class="art-float" d="M116 8 h34 l-8 9 l8 9 h-34z" fill="${c}" ${S(3)}/>${star(40, 30, 9, "#ffd84a")}`,
  side: (c) => `${star(100, 70, 40, "#ffd84a", "art-float")}${star(46, 34, 13, c)}${star(160, 104, 15, "#fff")}${star(150, 28, 8, c)}`,
  learning: (c) =>
    `<g class="art-float"><path d="M100 20 a32 32 0 0 1 20 57 v13 h-40 v-13 a32 32 0 0 1 20 -57z" fill="#fff8c8" ${S()}/><path d="M84 94 h32 M86 102 h28 M92 110 h16" ${S(4)}/><path d="M92 76 l8 -20 l8 20" fill="none" ${S(3)}/></g>` +
    [0, 1, 2, 3, 4].map((i) => { const a = -Math.PI / 2 + (i - 2) * 0.55; return `<line x1="${(100 + Math.cos(a) * 44).toFixed(1)}" y1="${(52 + Math.sin(a) * 44).toFixed(1)}" x2="${(100 + Math.cos(a) * 60).toFixed(1)}" y2="${(52 + Math.sin(a) * 60).toFixed(1)}" ${S(5)}/>`; }).join("") +
    star(160, 100, 9, c),
  journal: (c) =>
    `<g class="art-float"><path d="M40 40 q30 -12 60 4 q30 -16 60 -4 v76 q-30 -12 -60 4 q-30 -16 -60 -4z" fill="#fff" ${S()}/><line x1="100" y1="44" x2="100" y2="120" ${S(2.5)}/>` +
    [58, 70, 82].map((y) => `<path d="M52 ${y} q18 -5 38 0 M110 ${y} q18 -5 38 0" fill="none" ${S(2)}/>`).join("") +
    `</g><path d="M150 16 l18 -6 l-56 66 l-6 4 l2 -8z" fill="${c}" ${S(2.5)}/><circle cx="44" cy="24" r="6" fill="#ffc2dc" ${S(2)}/><circle cx="168" cy="118" r="5" fill="#ffc2dc" ${S(2)}/>`,
  places: (c) =>
    `<ellipse cx="100" cy="118" rx="44" ry="10" fill="none" ${S(2.5)}/><ellipse cx="100" cy="118" rx="66" ry="16" fill="none" stroke="${INK}" stroke-width="2" stroke-dasharray="5 7"/>` +
    `<g class="art-float"><path d="M100 118 c-30 -36 -40 -52 -40 -70 a40 40 0 0 1 80 0 c0 18 -10 34 -40 70z" fill="${c}" ${S()}/><circle cx="100" cy="48" r="14" fill="#fff" ${S()}/></g>`,
  money: () =>
    [0, 1, 2].map((i) => `<ellipse cx="${74 + i * 4}" cy="${110 - i * 14}" rx="34" ry="11" fill="#ffd84a" ${S()}/>`).join("") +
    `<g class="art-float"><circle cx="124" cy="58" r="30" fill="#ffd84a" ${S()}/><path d="M113 46 h22 M113 56 h22 M121 46 c12 0 12 20 -6 20 l18 14" fill="none" ${S(4)}/></g>${star(162, 26, 9, "#fff")}${star(40, 40, 7, "#fff")}`,
  lists: (c) =>
    `<g class="art-float"><path d="M56 22 h86 a10 10 0 0 1 0 20 h-6 v76 a10 10 0 0 1 -10 10 h-80 a10 10 0 0 1 0 -20 h6 v-76 a10 10 0 0 1 4 -10z" fill="#fff8ea" ${S()}/>` +
    [54, 76, 98].map((y, i) => `<rect x="62" y="${y - 8}" width="14" height="14" rx="3" fill="${i < 2 ? c : "#fff"}" ${S(2.5)}/>${i < 2 ? `<path d="M65 ${y} l3 3 l6 -7" fill="none" ${S(2.5)}/>` : ""}<line x1="84" y1="${y}" x2="124" y2="${y}" ${S(3)}/>`).join("") +
    `</g>`,
  me: (c) => DRAW.home(c),
  review: (c) => `<g class="art-float"><path d="M118 20 a52 52 0 1 0 30 92 a42 42 0 1 1 -30 -92z" fill="#fff8c8" ${S()}/></g>${star(56, 34, 9, "#fff")}${star(150, 40, 6, "#fff")}${star(60, 108, 7, c)}`,
  week: (c) =>
    [0, 1, 2, 3, 4, 5, 6].map((i) => `<rect x="${18 + i * 24}" y="${44 + (i % 2) * 8}" width="20" height="52" rx="3" fill="${i < 5 ? c : "#fff"}" ${S(2.5)}/>`).join("") +
    `<text x="100" y="126" text-anchor="middle" class="art-sfx" font-size="20" fill="${INK}">7 DAYS</text>`,
  settings: (c) =>
    `<g class="art-spin-slow">` +
    Array.from({ length: 8 }, (_, i) => `<rect x="92" y="24" width="16" height="16" rx="3" fill="${c}" ${S()} transform="rotate(${i * 45} 100 70)"/>`).join("") +
    `<circle cx="100" cy="70" r="34" fill="${c}" ${S()}/><circle cx="100" cy="70" r="14" fill="#fff" ${S()}/></g>${star(160, 30, 8, "#fff")}${star(40, 112, 7, "#ffd84a")}`,
  "place-faith": () =>
    `<circle cx="100" cy="66" r="44" fill="#fff8c8" stroke="#ffd84a" stroke-width="6"/>` +
    `<g class="art-float"><path d="M92 18 h16 v30 h26 v16 h-26 v62 h-16 v-62 h-26 v-16 h26z" fill="#fff" ${S(3.5)}/><path d="M96 22 v26" stroke="#ffd84a" stroke-width="3" stroke-linecap="round"/></g>` +
    `${star(46, 30, 8, "#fff")}${star(156, 104, 9, "#fff")}${star(160, 28, 6, "#ffd84a")}`,
  "place-learning": (c) =>
    `<g class="art-float">` +
    ([[52, 34, c], [76, 24, "#ff8cc0"], [100, 30, "#ffd84a"], [124, 40, "#5dd6a0"]] as const).map(([x, y, f]) => `<rect x="${x}" y="${y}" width="22" height="${120 - y}" rx="3" fill="${f}" ${S(3)}/><line x1="${x + 5}" y1="${y + 14}" x2="${x + 17}" y2="${y + 14}" ${S(2)}/>`).join("") +
    `<line x1="40" y1="120" x2="160" y2="120" ${S(4)}/></g>${star(162, 28, 8, "#fff")}`,
  "place-fitness": (c) =>
    `<g class="art-float"><line x1="56" y1="70" x2="144" y2="70" ${S(7)}/><rect x="36" y="46" width="20" height="48" rx="5" fill="${c}" ${S()}/><rect x="144" y="46" width="20" height="48" rx="5" fill="${c}" ${S()}/>` +
    `<rect x="24" y="54" width="12" height="32" rx="4" fill="#fff" ${S()}/><rect x="164" y="54" width="12" height="32" rx="4" fill="#fff" ${S()}/></g>` +
    `<text x="100" y="124" text-anchor="middle" class="art-sfx" font-size="22" fill="${INK}">POWER!</text>`,
  "place-nature": (c) =>
    `<path d="M-4 124 q54 -18 104 -6 t104 -4 v30 h-208z" fill="#9ad49a" ${S(2.5)}/>` +
    `<g class="art-float"><rect x="94" y="78" width="12" height="44" fill="#8a5a3c" ${S(2.5)}/><circle cx="100" cy="56" r="34" fill="${c}" ${S()}/><circle cx="76" cy="72" r="18" fill="${c}" ${S()}/><circle cx="124" cy="72" r="18" fill="${c}" ${S()}/></g>${star(160, 26, 8, "#fff")}`,
  "place-family": (c) =>
    `<g class="art-float"><path d="M50 70 l50 -42 l50 42 v52 h-100z" fill="#fff" ${S()}/><path d="M42 74 l58 -50 l58 50" fill="none" ${S(5)}/>` +
    `<path d="M100 110 c-22 -14 -26 -24 -26 -32 a12 12 0 0 1 26 -6 a12 12 0 0 1 26 6 c0 8 -4 18 -26 32z" fill="${c}" ${S(2.5)}/></g>`,
  "place-service": (c) =>
    `<g class="art-float"><path d="M100 118 c-44 -26 -56 -46 -56 -64 a26 26 0 0 1 56 -12 a26 26 0 0 1 56 12 c0 18 -12 38 -56 64z" fill="${c}" ${S()}/><path d="M62 52 q8 -14 20 -12" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"/></g>` +
    `${star(36, 30, 8, "#ffd84a")}${star(166, 110, 8, "#fff")}`,
  "place-other": (c) =>
    `<g class="art-float"><path d="M100 118 c-30 -36 -40 -52 -40 -70 a40 40 0 0 1 80 0 c0 18 -10 34 -40 70z" fill="${c}" ${S()}/><circle cx="100" cy="48" r="14" fill="#fff" ${S()}/></g>${star(44, 32, 8, "#fff")}${star(158, 104, 8, "#ffd84a")}`,
};

/** Colours for each kind of place: one shape colour and its pale tint. */
export const PLACE_COLORS: Record<PlaceKind, { color: string; soft: string }> = {
  faith: { color: "#ffd84a", soft: "#fff8d6" },
  learning: { color: "#8f8df7", soft: "#e8e6ff" },
  fitness: { color: "#ff6b6b", soft: "#ffe1e1" },
  nature: { color: "#5dd6a0", soft: "#dff5ea" },
  family: { color: "#ff8cc0", soft: "#ffe6f1" },
  service: { color: "#ff8c4a", soft: "#ffe9da" },
  other: { color: "#7cc7ff", soft: "#e2f3ff" },
};

export function SectionArt({ art, color, className }: { art: ArtKey; color: string; className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 200 140"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
      dangerouslySetInnerHTML={{ __html: `${burst(color)}<g>${DRAW[art](color)}</g>` }}
    />
  );
}

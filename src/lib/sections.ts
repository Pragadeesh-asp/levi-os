/**
 * Every page of LEVI Leveling as a "section": its place in the menu, its colour and its icon.
 * The menu, the phone tabs, the page banners and the swipe-between-pages gesture all read
 * this one list, so a page can never be in one and missing from another.
 */

export type SectionKey =
  | "home"
  | "today" | "missions" | "habits" | "focus"
  | "quests" | "side" | "learning" | "journal" | "places"
  | "money" | "owed" | "lists"
  | "me" | "review" | "week"
  | "settings";

export type Section = {
  key: SectionKey;
  href: "/home" | "/money/owed" | "/dashboard" | "/missions" | "/habits" | "/focus" | "/quests" | "/side-quests" | "/learning" | "/journal" | "/places" | "/money" | "/lists" | "/me" | "/review" | "/week" | "/settings";
  label: string;
  /** Shapes only (strips, fills, shadows). Never used for words. */
  color: string;
  /** A pale tint of the colour, for icon tiles and the banner's art panel. */
  soft: string;
  /** A 24×24 stroked icon path. */
  icon: string;
};

const ICONS = {
  sun: "M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4M8 12a4 4 0 1 0 8 0a4 4 0 1 0-8 0",
  target: "M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M7 12a5 5 0 1 0 10 0a5 5 0 1 0-10 0M11 12a1 1 0 1 0 2 0a1 1 0 1 0-2 0",
  flame: "M12 21c-3.6 0-6-2.6-6-6 0-4 4-6 4-10.5 3 2 4.5 4.5 4.5 7 1-.8 1.5-2 1.5-3 2 2 2 4.5 2 6.5 0 3.4-2.4 6-6 6z",
  hourglass: "M6.5 3h11M6.5 21h11M8 3c0 5 4 6 4 9s-4 4-4 9M16 3c0 5-4 6-4 9s4 4 4 9",
  flag: "M6 21V4M6 5c4-2.5 8 2.5 13 0v9c-5 2.5-9-2.5-13 0",
  sparkles: "M11 4l1.8 5.2L18 11l-5.2 1.8L11 18l-1.8-5.2L4 11l5.2-1.8zM19 3v4M17 5h4",
  bulb: "M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.8.8 1 1.6 1 2.5h6c0-.9.2-1.7 1-2.5A6 6 0 0 0 12 3z",
  notebook: "M6 3h11a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6zM9.5 3v18M13 8h3M13 12h3",
  pin: "M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21zM9.5 9.5a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0",
  coin: "M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M9 7.5h6M9 10.5h6M11.5 7.5c2.8 0 2.8 6-2 6l4.5 3.5",
  checklist: "M10 6h10M10 12h10M10 18h10M3.5 6l1.3 1.3L7.5 4.6M3.5 12l1.3 1.3 2.7-2.7M3.5 18l1.3 1.3 2.7-2.7",
  moon: "M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z",
  calendar: "M4 6.5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2V19a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM4 10h16M8 2.5v4M16 2.5v4M8 14h8M8 17h5",
  gear: "M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1",
  sprout: "M12 21v-9M12 12c0-4 3-6.5 7.5-6.5 0 4-3 6.5-7.5 6.5zM12 15.5c0-3-2.2-5.5-6.5-5.5 0 3.2 2.2 5.5 6.5 5.5",
  wallet: "M4 7.5a2.5 2.5 0 0 1 2.5-2.5H18v3.5M4 7.5V18a2 2 0 0 0 2 2h14V8.5H6.5A2.5 2.5 0 0 1 4 7.5zM16 14.5h1.5",
  history: "M3.5 12a8.5 8.5 0 1 0 2.6-6.1M3.5 4v4h4M12 8v4.5l3 2",
  chat: "M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-5 4v-4.2A2.5 2.5 0 0 1 4 13.5zM8.5 9.5h.01M12 9.5h.01M15.5 9.5h.01",
  heart: "M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z",
  hand: "M3 14h3l3.5-2.5c1-.7 2.3-.6 3 .3L15 14H9.5M6 19h8.5l6-4.5c.8-.6.7-1.9-.2-2.3-.6-.3-1.3-.2-1.8.2L15 15M14 3a3 3 0 1 0 0 6a3 3 0 1 0 0-6",
} as const;

export { ICONS };

export const SECTIONS: Record<SectionKey, Section> = {
  home: { key: "home", href: "/home", label: "Home", color: "#ffd84a", soft: "#fff6cf", icon: ICONS.chat },
  today: { key: "today", href: "/dashboard", label: "Overview", color: "#ffd84a", soft: "#fff6cf", icon: ICONS.sun },
  missions: { key: "missions", href: "/missions", label: "Missions", color: "#ff6b6b", soft: "#ffe1e1", icon: ICONS.target },
  habits: { key: "habits", href: "/habits", label: "Habits", color: "#ff8c4a", soft: "#ffe9da", icon: ICONS.flame },
  focus: { key: "focus", href: "/focus", label: "Focus", color: "#7cc7ff", soft: "#e2f3ff", icon: ICONS.hourglass },
  quests: { key: "quests", href: "/quests", label: "Quests", color: "#5dd6a0", soft: "#dff5ea", icon: ICONS.flag },
  side: { key: "side", href: "/side-quests", label: "Side quests", color: "#b388ff", soft: "#efe6ff", icon: ICONS.sparkles },
  learning: { key: "learning", href: "/learning", label: "Learning", color: "#ffd84a", soft: "#fff8d6", icon: ICONS.bulb },
  journal: { key: "journal", href: "/journal", label: "Journal", color: "#ff8cc0", soft: "#ffe6f1", icon: ICONS.notebook },
  places: { key: "places", href: "/places", label: "Places", color: "#5dd6a0", soft: "#dff5ea", icon: ICONS.pin },
  money: { key: "money", href: "/money", label: "Spending", color: "#ffc93c", soft: "#fff3cf", icon: ICONS.coin },
  owed: { key: "owed", href: "/money/owed", label: "Who owes you", color: "#ffc93c", soft: "#fff3cf", icon: ICONS.hand },
  lists: { key: "lists", href: "/lists", label: "Lists", color: "#8f8df7", soft: "#e8e6ff", icon: ICONS.checklist },
  me: { key: "me", href: "/me", label: "Me", color: "#ffd84a", soft: "#fff6cf", icon: ICONS.heart },
  review: { key: "review", href: "/review", label: "Day review", color: "#8f8df7", soft: "#e6e4ff", icon: ICONS.moon },
  week: { key: "week", href: "/week", label: "Week", color: "#ff8cc0", soft: "#ffe6f1", icon: ICONS.calendar },
  settings: { key: "settings", href: "/settings", label: "Settings", color: "#8f8df7", soft: "#e8e6ff", icon: ICONS.gear },
};

export type HubKey = "today" | "grow" | "money" | "back";

/**
 * The four big buttons beside Home. Each hub is a page of large tiles, one per page in it;
 * every page belongs to exactly one hub (Home and Settings stand alone).
 */
export type SectionGroup = { key: HubKey; name: string; href: `/hub/${HubKey}`; icon: string; color: string; soft: string; blurb: string; keys: SectionKey[] };

export const GROUPS: SectionGroup[] = [
  { key: "today", name: "Today", href: "/hub/today", icon: ICONS.sun, color: "#ff6b6b", soft: "#ffe1e1", blurb: "What's on for today", keys: ["today", "missions", "habits", "focus"] },
  { key: "grow", name: "Grow", href: "/hub/grow", icon: ICONS.sprout, color: "#5dd6a0", soft: "#dff5ea", blurb: "Get better at things", keys: ["quests", "side", "learning", "journal", "places"] },
  { key: "money", name: "Money", href: "/hub/money", icon: ICONS.wallet, color: "#ffc93c", soft: "#fff3cf", blurb: "Where it goes, and who owes you", keys: ["money", "owed", "lists"] },
  { key: "back", name: "Look back", href: "/hub/back", icon: ICONS.history, color: "#8f8df7", soft: "#e6e4ff", blurb: "How it went", keys: ["me", "review", "week"] },
];

export function hubFor(key: string): SectionGroup | undefined {
  return GROUPS.find((group) => group.key === key);
}

/** The section a path belongs to; Today for anything unknown. */
export function sectionFor(pathname: string): Section {
  // The longest match wins, so /money/owed is "Who owes you", not Money.
  const matches = Object.values(SECTIONS).filter((s) => pathname === s.href || pathname.startsWith(`${s.href}/`));
  return matches.sort((a, b) => b.href.length - a.href.length)[0] ?? SECTIONS.home;
}

/** The hub a path belongs to: a hub page itself, or the hub of the page's section. */
export function hubOfPath(pathname: string): SectionGroup | undefined {
  const hub = GROUPS.find((group) => pathname === group.href);
  return hub ?? groupOf(sectionFor(pathname).key);
}

export function groupOf(key: SectionKey): SectionGroup | undefined {
  return GROUPS.find((group) => group.keys.includes(key));
}

/** The page beside this one in its menu group, for the phone's swipe between pages. */
export function neighbour(key: SectionKey, step: 1 | -1): Section | null {
  const group = groupOf(key);
  if (!group) return null;
  const next = group.keys[group.keys.indexOf(key) + step];
  return next ? SECTIONS[next] : null;
}

export function isCurrent(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

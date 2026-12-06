/**
 * Everyone's own spending categories.
 *
 * A player keeps the categories they care about (with a picture, a colour and extra words
 * that mean it, like "fuel" for petrol). Quick spend then shows their own categories first,
 * most-used first, then anything they often spend on but never saved as a category, and only
 * when there is little to go on, a few common starters.
 */

export interface SpendCategory {
  id?: string;
  name: string;
  icon: string;
  color: string;
  words: string[];
  pinned?: boolean;
  position?: number;
}

export interface SpendButton {
  name: string;
  label: string;
  icon: string;
  color: string;
  /** Not one of the player's saved categories: learned from their spending, or a starter. */
  from: "mine" | "learned" | "starter";
}

/** The pictures a category can have (24×24 line icons). */
export const ICONS: Record<string, { label: string; path: string }> = {
  tag: { label: "Tag", path: "M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9zM7.5 7.5h.01" },
  food: { label: "Meal", path: "M4 11h16a8 8 0 0 1-16 0zM12 3v3M8 4v2M16 4v2M3 21h18" },
  snack: { label: "Snack", path: "M7 3h10l-1 18H8zM7 3l-1 4h12l-1-4M10 11h.01M14 14h.01M11 17h.01" },
  coffee: { label: "Coffee", path: "M4 8h13v5a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6zM17 10h1.5a2.5 2.5 0 0 1 0 5H17M8 2v3M12 2v3" },
  cart: { label: "Groceries", path: "M3 4h2l2.4 11h11L21 8H6.2M9 20h.01M18 20h.01" },
  fuel: { label: "Fuel", path: "M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M3 21h12M7 8h4M14 10h2a2 2 0 0 1 2 2v4a1.5 1.5 0 0 0 3 0V8l-3-3" },
  bus: { label: "Travel", path: "M5 17V6a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v11zM5 11h14M8 20v-3M16 20v-3M8 14h.01M16 14h.01" },
  car: { label: "Toy car", path: "M3 15l2-5h9l4 3h2a1 1 0 0 1 1 1v2H3zM7 18a1.5 1.5 0 1 0 0 .1M17 18a1.5 1.5 0 1 0 0 .1M12 7l3-3M15 8l4-2" },
  toy: { label: "Model car", path: "M4 16V12l3-4h8l3 4v4zM4 16h16M8 19a1.5 1.5 0 1 0 0 .1M16 19a1.5 1.5 0 1 0 0 .1M9 12h6" },
  game: { label: "Game", path: "M6 8h12a4 4 0 0 1 4 4v1a4 4 0 0 1-7 2.6L14 14h-4l-1 1.6A4 4 0 0 1 2 13v-1a4 4 0 0 1 4-4zM7 10v4M5 12h4M15.5 11.5h.01M18 13h.01" },
  bag: { label: "Shopping", path: "M5 8h14l-1 13H6zM9 8V6a3 3 0 0 1 6 0v2" },
  shirt: { label: "Clothes", path: "M8 3l-5 3 2 4 2-1v12h10V9l2 1 2-4-5-3a4 4 0 0 1-8 0z" },
  bill: { label: "Bills", path: "M5 3h14v18l-2.3-1.5L14.3 21 12 19.5 9.7 21l-2.4-1.5L5 21zM9 8h6M9 12h6M9 16h3" },
  home: { label: "Home", path: "M3 11l9-7 9 7M5 10v10h14V10M10 20v-6h4v6" },
  phone: { label: "Phone", path: "M7 2h10a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1zM11 18h2" },
  health: { label: "Health", path: "M12 21s-8-5-8-11a4.5 4.5 0 0 1 8-3 4.5 4.5 0 0 1 8 3c0 6-8 11-8 11zM12 9v5M9.5 11.5h5" },
  gym: { label: "Fitness", path: "M2 12h3M19 12h3M5 8v8M8 6v12M16 6v12M19 8v8M8 12h8" },
  book: { label: "Learning", path: "M4 5a2 2 0 0 1 2-2h14v15H6a2 2 0 0 0-2 2zM4 20a2 2 0 0 0 2 2h14v-4" },
  movie: { label: "Fun", path: "M3 6h18v12H3zM3 10h18M7 6l2 4M12 6l2 4M17 6l2 4" },
  gift: { label: "Gift", path: "M4 10h16v11H4zM2 7h20v3H2zM12 7v14M12 7S10 3 7.5 3.5 7 7 12 7zM12 7s2-4 4.5-3.5S17 7 12 7" },
  plane: { label: "Trip", path: "M10 14L3 11l1-2 8 1 5-6a1.5 1.5 0 0 1 2 2l-6 5 1 8-2 1-3-7z" },
  pet: { label: "Pet", path: "M12 20c-3 0-6-2-6-4.5S9 11 12 11s6 2 6 4.5-3 4.5-6 4.5zM6 9a1.5 2 0 1 0 0 .1M18 9a1.5 2 0 1 0 0 .1M9.5 5a1.5 2 0 1 0 0 .1M14.5 5a1.5 2 0 1 0 0 .1" },
  beauty: { label: "Care", path: "M9 3h6v4H9zM8 7h8l-1 14H9zM10 12h4" },
  heart: { label: "Other", path: "M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z" },
};

/** Colours a category can have: all of them are shapes behind dark text, never the text. */
export const COLORS = ["#ff7a59", "#ffb020", "#ffd84a", "#3fb68b", "#4aa8ff", "#8f8df7", "#ff5fa2", "#a0785a"] as const;

/** Common categories offered when someone sets up, and used as starters before there is any history. */
export const SUGGESTED: SpendCategory[] = [
  { name: "food", icon: "food", color: "#ff5fa2", words: ["lunch", "dinner", "breakfast", "meal", "restaurant", "swiggy", "zomato", "biryani", "pizza"] },
  { name: "snacks", icon: "snack", color: "#ffb020", words: ["chips", "biscuits", "chocolate", "sweets", "candy", "samosa", "puffs", "cookies"] },
  { name: "coffee", icon: "coffee", color: "#a0785a", words: ["tea", "chai", "cafe", "latte"] },
  { name: "groceries", icon: "cart", color: "#3fb68b", words: ["grocery", "vegetables", "milk", "eggs", "supermarket", "blinkit", "zepto", "bigbasket"] },
  { name: "transport", icon: "bus", color: "#4aa8ff", words: ["bus", "auto", "taxi", "cab", "uber", "ola", "rapido", "metro", "train ticket", "parking"] },
  { name: "petrol", icon: "fuel", color: "#3fb68b", words: ["fuel", "diesel", "gas station"] },
  { name: "shopping", icon: "bag", color: "#8f8df7", words: ["amazon", "flipkart", "meesho"] },
  { name: "clothes", icon: "shirt", color: "#ff7a59", words: ["shirt", "t-shirt", "jeans", "shoes", "dress", "myntra"] },
  { name: "bills", icon: "bill", color: "#ffd84a", words: ["electricity", "wifi", "internet", "broadband", "water bill", "subscription", "netflix", "spotify"] },
  { name: "recharge", icon: "phone", color: "#4aa8ff", words: ["mobile recharge", "phone bill", "data pack"] },
  { name: "rent", icon: "home", color: "#a0785a", words: ["house rent", "hostel fee", "pg"] },
  { name: "health", icon: "health", color: "#ff5fa2", words: ["medicine", "doctor", "hospital", "pharmacy", "tablets", "dentist"] },
  { name: "fitness", icon: "gym", color: "#3fb68b", words: ["gym", "protein", "yoga", "sports"] },
  { name: "learning", icon: "book", color: "#8f8df7", words: ["books", "course", "fees", "tuition", "exam", "stationery", "udemy"] },
  { name: "games", icon: "game", color: "#4aa8ff", words: ["gaming", "steam", "playstation", "ps5", "xbox", "nintendo", "top-up", "v-bucks"] },
  { name: "movies", icon: "movie", color: "#ff7a59", words: ["movie", "cinema", "theatre", "concert"] },
  { name: "toys", icon: "car", color: "#ff7a59", words: ["toy", "hot wheels", "lego", "majorette"] },
  { name: "gifts", icon: "gift", color: "#ff5fa2", words: ["gift", "present", "donation"] },
  { name: "travel", icon: "plane", color: "#4aa8ff", words: ["flight", "trip", "hotel", "irctc"] },
  { name: "pets", icon: "pet", color: "#a0785a", words: ["pet food", "vet", "dog", "cat"] },
  { name: "personal care", icon: "beauty", color: "#8f8df7", words: ["salon", "haircut", "shampoo", "skincare"] },
];

/** Starter buttons for someone with no categories and no history yet. */
const STARTERS = ["food", "snacks", "transport", "groceries", "shopping", "bills"];

export const MAX_BUTTONS = 8;

export const titleCase = (name: string) => name.replace(/\b\p{L}/gu, (c) => c.toUpperCase());

/** A steady colour for a category that has none of its own. */
export function colorFor(name: string): string {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.codePointAt(0)!) >>> 0;
  return COLORS[hash % COLORS.length];
}

export const iconPath = (icon: string) => (ICONS[icon] ?? ICONS.tag).path;

/** A category name is stored one way only, like money entries. */
export function cleanCategoryName(value: unknown): string {
  const name = typeof value === "string" ? value.replace(/\s+/g, " ").trim().toLowerCase() : "";
  if (!name) throw new Error("Give the category a name.");
  if (name.length > 40) throw new Error("A category name must be 40 characters or fewer.");
  return name;
}

/** "fuel, Diesel ,, gas station" → ["fuel", "diesel", "gas station"]: up to 20 words, each up to 40 characters. */
export function cleanWords(value: unknown, name = ""): string[] {
  const raw = typeof value === "string" ? value.split(/[,\n]/) : Array.isArray(value) ? value : [];
  const out: string[] = [];
  for (const entry of raw) {
    const word = typeof entry === "string" ? entry.replace(/\s+/g, " ").trim().toLowerCase().slice(0, 40) : "";
    if (word && word !== name && !out.includes(word)) out.push(word);
    if (out.length === 20) break;
  }
  return out;
}

export const cleanIcon = (value: unknown) => (typeof value === "string" && value in ICONS ? value : "tag");
export const cleanColor = (value: unknown) => (typeof value === "string" && /^#[0-9a-f]{6}$/.test(value.toLowerCase()) ? value.toLowerCase() : null);

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** The whole word or phrase, with an optional plural "s": "snack" finds "snacks", never "snackbar". */
const phrase = (text: string) => new RegExp(`(?:^|[^\\p{L}\\p{N}])${escape(text).replace(/ /g, "[\\s-]?")}s?(?![\\p{L}\\p{N}])`, "iu");

/**
 * Which of the player's categories a piece of text is about: its name or one of its words.
 * The longest match wins, so "hot wheels" beats "wheels".
 */
export function matchCategory(text: string, categories: readonly Pick<SpendCategory, "name" | "words">[]): string | null {
  let best: { name: string; length: number } | null = null;
  for (const category of categories) {
    for (const word of [category.name, ...category.words]) {
      if (word && (!best || word.length > best.length) && phrase(word).test(text)) best = { name: category.name, length: word.length };
    }
  }
  return best?.name ?? null;
}

/**
 * The Quick spend buttons: the player's own categories (most used first), then what they
 * often spend on without a category, then starters only while there is little to go on.
 * `usage` counts recent entries per category.
 */
export function spendButtons(categories: readonly SpendCategory[], usage: Record<string, number>, max = MAX_BUTTONS): SpendButton[] {
  const used = (name: string) => usage[name] ?? 0;
  const mine = categories
    .filter((c) => c.pinned !== false)
    .sort((a, b) => used(b.name) - used(a.name) || (a.position ?? 0) - (b.position ?? 0) || a.name.localeCompare(b.name));
  const out: SpendButton[] = mine.map((c) => ({ name: c.name, label: titleCase(c.name), icon: c.icon in ICONS ? c.icon : "tag", color: c.color, from: "mine" }));
  const taken = new Set(categories.map((c) => c.name));
  const learned = Object.entries(usage)
    .filter(([name, count]) => count >= 2 && !taken.has(name) && name !== "other")
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  for (const [name] of learned) {
    if (out.length >= max) break;
    const known = SUGGESTED.find((s) => s.name === name);
    out.push({ name, label: titleCase(name), icon: known?.icon ?? "tag", color: known?.color ?? colorFor(name), from: "learned" });
    taken.add(name);
  }
  if (out.length < 4) {
    for (const name of STARTERS) {
      if (out.length >= Math.min(max, 6)) break;
      if (taken.has(name)) continue;
      const s = SUGGESTED.find((x) => x.name === name)!;
      out.push({ name, label: titleCase(name), icon: s.icon, color: s.color, from: "starter" });
    }
  }
  return out.slice(0, max);
}

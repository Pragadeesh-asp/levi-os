import type { SupabaseServerClient } from "@/lib/queries";
import type { Database, Tables } from "@/types/database";

export type Place = Tables<"places">;
export type PlaceVisit = Tables<"place_visits">;
export type JournalEntry = Tables<"journal_entries">;
export type LearningSubject = Tables<"learning_subjects">;
export type LearningCard = Tables<"learning_cards">;
export type StudyLog = Tables<"study_logs">;
export type PlaceTotals = Database["public"]["Functions"]["place_summary"]["Returns"][number];
export type SubjectTotals = Database["public"]["Functions"]["learning_summary"]["Returns"][number];

function check<T>(what: string, { data, error }: { data: T[] | null; error: { message: string } | null }): T[] {
  if (error) throw new Error(`Could not load ${what}: ${error.message}`);
  return data ?? [];
}

export async function getPlaces(supabase: SupabaseServerClient): Promise<Place[]> {
  return check("your places", await supabase.from("places").select("*").order("created_at"));
}

export async function getPlaceTotals(supabase: SupabaseServerClient): Promise<Map<string, PlaceTotals>> {
  const rows = check("your visits", await supabase.rpc("place_summary"));
  return new Map(rows.map((row) => [row.place_id, row]));
}

export async function getRecentVisits(supabase: SupabaseServerClient, limit: number): Promise<PlaceVisit[]> {
  return check(
    "your visits",
    await supabase.from("place_visits").select("*").order("visit_date", { ascending: false }).order("created_at", { ascending: false }).limit(limit),
  );
}

/** Entries up to a day, newest first. */
export async function getJournalEntries(supabase: SupabaseServerClient, upTo: string, limit: number): Promise<JournalEntry[]> {
  return check("your journal", await supabase.from("journal_entries").select("*").lte("entry_date", upTo).order("entry_date", { ascending: false }).limit(limit));
}

export async function getJournalDays(supabase: SupabaseServerClient, days: readonly string[]): Promise<JournalEntry[]> {
  if (days.length === 0) return [];
  return check("your journal", await supabase.from("journal_entries").select("*").in("entry_date", [...days]).order("entry_date", { ascending: false }));
}

export async function getMoods(supabase: SupabaseServerClient, from: string, to: string): Promise<Map<string, number>> {
  const rows = check("your moods", await supabase.from("journal_entries").select("entry_date, mood").gte("entry_date", from).lte("entry_date", to).order("entry_date"));
  return new Map(rows.flatMap((row) => (row.mood === null ? [] : [[row.entry_date, row.mood] as const])));
}

export async function getSubjects(supabase: SupabaseServerClient): Promise<LearningSubject[]> {
  return check("your subjects", await supabase.from("learning_subjects").select("*").order("created_at"));
}

export async function getSubjectTotals(supabase: SupabaseServerClient, today: string): Promise<Map<string, SubjectTotals>> {
  const rows = check("your learning totals", await supabase.rpc("learning_summary", { p_today: today }));
  return new Map(rows.map((row) => [row.subject_id, row]));
}

export async function getDueCards(supabase: SupabaseServerClient, subjectIds: readonly string[], today: string, limit: number): Promise<LearningCard[]> {
  if (subjectIds.length === 0) return [];
  return check(
    "your questions",
    await supabase.from("learning_cards").select("*").in("subject_id", [...subjectIds]).lte("due_on", today).order("due_on").order("created_at").limit(limit),
  );
}

export async function getCards(supabase: SupabaseServerClient, subjectId: string, limit: number): Promise<LearningCard[]> {
  return check("your questions", await supabase.from("learning_cards").select("*").eq("subject_id", subjectId).order("created_at", { ascending: false }).limit(limit));
}

export async function getStudyLogs(supabase: SupabaseServerClient, limit: number): Promise<StudyLog[]> {
  return check("your study log", await supabase.from("study_logs").select("*").order("study_date", { ascending: false }).order("created_at", { ascending: false }).limit(limit));
}

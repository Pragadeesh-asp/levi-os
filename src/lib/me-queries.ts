import type { SessionContext } from "@/lib/queries";
import type { MeRow } from "./me";

/** The check-ins between two days, oldest first. */
export async function getCheckIns(session: SessionContext, from: string, to: string): Promise<MeRow[]> {
  const { data, error } = await session.supabase
    .from("check_ins")
    .select("kind, entry_date, part, score, minutes, quality, activity, meters, steps, reasons, note, mission_id")
    .gte("entry_date", from)
    .lte("entry_date", to)
    .order("created_at", { ascending: true })
    .limit(1000);
  if (error) throw new Error(`Could not read your check-ins: ${error.message}`);
  return data ?? [];
}

import { exportRecords } from "@/lib/export";
import { getSessionContext } from "@/lib/queries";

/** Downloads everything the signed-in player saved, as one JSON file. */
export async function GET() {
  const session = await getSessionContext();
  if (!session) return new Response("Sign in first.", { status: 401 });
  let records: Record<string, unknown[]>;
  try {
    records = await exportRecords(session.supabase);
  } catch (error) {
    console.error("Export failed:", error instanceof Error ? error.message : error);
    return new Response("The copy could not be made. Nothing was downloaded; try again.", { status: 502 });
  }
  const body = { app: "LEVI Leveling", format: 1, exported_at: new Date().toISOString(), time_zone: session.timeZone, records };
  return new Response(JSON.stringify(body, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="levi-leveling-${session.today}.json"`,
      "Cache-Control": "no-store",
    },
  });
}

import type { Metadata, Route } from "next";
import { redirect } from "next/navigation";
import { SUGGESTED, titleCase } from "@/lib/categories";
import { getSessionContext, isSupabaseConfigured } from "@/lib/queries";
import { Welcome } from "./Welcome";

export const metadata: Metadata = { title: "Welcome · LEVI Leveling" };

/** The first-time questions. Only for a signed-in player who has not answered them yet. */
export default async function WelcomePage() {
  const session = isSupabaseConfigured() ? await getSessionContext() : null;
  if (!session) redirect("/login" as Route);
  if (session.onboarded) redirect("/home" as Route);
  return <Welcome name={session.displayName ?? ""} spendIdeas={SUGGESTED.map((s) => ({ name: s.name, label: titleCase(s.name), icon: s.icon, color: s.color }))} />;
}

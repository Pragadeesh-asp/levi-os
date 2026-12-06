import { redirect } from "next/navigation";
import { getSessionContext, isSupabaseConfigured } from "@/lib/queries";

/** The front door: Home (the chat with Levi) when signed in, the sign-in screen otherwise. */
export default async function Root() {
  const session = isSupabaseConfigured() ? await getSessionContext() : null;
  redirect(session ? "/home" : "/login");
}

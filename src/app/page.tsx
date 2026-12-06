import type { Route } from "next";
import { redirect } from "next/navigation";
import { getSessionContext, isSupabaseConfigured } from "@/lib/queries";

/**
 * The front door: Home (the chat with Levi) when signed in, the sign-in screen otherwise.
 * When Supabase does not accept the confirmation link's address it falls back to the site
 * root with `?code=`, so that code is passed on to finish a new account's sign-in.
 */
export default async function Root({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { code } = await searchParams;
  if (typeof code === "string" && /^[\w-]{8,512}$/.test(code)) redirect(`/auth/callback?code=${code}&next=home` as Route);
  const session = isSupabaseConfigured() ? await getSessionContext() : null;
  redirect(session ? "/home" : "/login");
}

import type { Route } from "next";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { HubStrip, MobileNav, SidebarNav } from "@/components/nav";
import { AchievementToast, SakugaScripts } from "@/components/Sakuga";
import { QuickAdd } from "@/components/QuickAdd";
import { LevelUpMoment } from "@/components/LevelUpMoment";
import { Alive } from "@/components/Alive";
import { Lively } from "@/components/Lively";
import { SectionScope } from "@/components/Section";
import { getPlayerStats, getSessionContext, isSupabaseConfigured } from "@/lib/queries";

/**
 * The signed-in application shell.
 *
 * The sidebar is only rendered for an authenticated session: a visitor who is signed
 * out gets the page's own "sign in to continue" panel rather than navigation that
 * would lead nowhere. `getSessionContext()` is cached per request by Next, so this
 * costs nothing extra when the page below resolves the same session.
 */
export default async function AppLayout({ children }: { children: ReactNode }) {
  const session = isSupabaseConfigured() ? await getSessionContext() : null;

  if (!session) {
    return (
      <div className="app">
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        <main id="main" className="shell" style={{ maxWidth: 760 }}>
          {children}
        </main>
      </div>
    );
  }

  // A new player answers a few questions first, so the app starts out as theirs.
  if (!session.onboarded) redirect("/welcome" as Route);

  // The level only drives the level-up moment; if stats can't load, the pages say why.
  const level = await getPlayerStats(session.supabase).then((stats) => stats?.level ?? null, () => null);

  return (
    <SectionScope>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <SidebarNav />
      <div style={{ flex: "1 1 auto", minWidth: 0 }}>
        <MobileNav />
        <main id="main" className="shell">
          <HubStrip />
          {children}
        </main>
      </div>
      {/* Anime reactions for XP moments (sakuga-vfx, MIT). Signed-in shell only. */}
      <SakugaScripts />
      <QuickAdd today={session.today} />
      <AchievementToast />
      <LevelUpMoment level={level} />
      <Alive />
      <Lively />
    </SectionScope>
  );
}

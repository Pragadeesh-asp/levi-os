"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef } from "react";
import { QuickAddButton } from "@/components/QuickAdd";

const LINKS = [
  { href: "/dashboard", label: "Today" },
  { href: "/missions", label: "Missions" },
  { href: "/habits", label: "Habits" },
  { href: "/quests", label: "Quests" },
  { href: "/side-quests", label: "Side quests" },
  { href: "/journal", label: "Journal" },
  { href: "/learning", label: "Learning" },
  { href: "/places", label: "Places" },
  { href: "/money", label: "Money" },
  { href: "/lists", label: "Lists" },
  { href: "/focus", label: "Focus" },
  { href: "/review", label: "Day review" },
  { href: "/week", label: "Week" },
  { href: "/settings", label: "Settings" },
] as const;

function NavLinks() {
  const pathname = usePathname();
  return (
    <nav className="nav" aria-label="Main navigation">
      {LINKS.map((link) => {
        const current = pathname === link.href || pathname.startsWith(`${link.href}/`);
        return (
          <Link
            key={link.href}
            href={link.href}
            className="nav-link"
            aria-current={current ? "page" : undefined}
          >
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function SidebarNav() {
  return (
    <aside className="sidebar">
      <Link href="/dashboard" className="brand" aria-label="LEVI Leveling home">
        <span className="brand-mark" aria-hidden="true">
          L
        </span>
        LEVI Leveling
      </Link>
      <QuickAddButton className="button">
        Quick add <kbd>Q</kbd>
      </QuickAddButton>
      <NavLinks />
      <div className="stack-sm muted" style={{ fontSize: "0.9rem" }}>
        <p className="faint">Progress is derived from completed, evidenced work.</p>
        <form action="/auth/signout" method="post">
          <button className="button ghost tiny" type="submit">
            Sign out
          </button>
        </form>
      </div>
    </aside>
  );
}

/** The four pages opened every day; everything else is one tap away under More. */
const TABS = [
  { href: "/dashboard", label: "Today", icon: "M3 11.5 12 4l9 7.5M5.5 10v10h13V10M10 20v-6h4v6" },
  { href: "/missions", label: "Missions", icon: "M12 3a9 9 0 1 0 9 9M8.5 11.5 12 15l8.5-9" },
  { href: "/habits", label: "Habits", icon: "M4 12a8 8 0 0 1 14-5.3L20.5 9M20.5 4v5h-5M20 12a8 8 0 0 1-14 5.3L3.5 15M3.5 20v-5h5" },
  { href: "/quests", label: "Quests", icon: "M6 21V4M6 5c4-2.5 8 2.5 13 0v9c-5 2.5-9-2.5-13 0" },
] as const;

const MORE = LINKS.filter((link) => !TABS.some((tab) => tab.href === link.href));

function TabIcon({ path }: { path: string }) {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={path} />
    </svg>
  );
}

/** Phones and upright tablets: a thumb-reachable bar at the bottom, with a sheet for the rest. */
export function MobileNav() {
  const pathname = usePathname();
  const sheet = useRef<HTMLDialogElement>(null);
  const isCurrent = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const close = () => sheet.current?.close();
  return (
    <>
      <QuickAddButton className="quick-add-fab">
        <TabIcon path="M12 5v14M5 12h14" />
        <span className="sr-only">Quick add</span>
      </QuickAddButton>
      <nav className="tabbar" aria-label="Main navigation">
        {TABS.map((tab) => (
          <Link key={tab.href} href={tab.href} className="tab" aria-current={isCurrent(tab.href) ? "page" : undefined}>
            <TabIcon path={tab.icon} />
            {tab.label}
          </Link>
        ))}
        <button
          type="button"
          className="tab"
          aria-haspopup="dialog"
          data-current={MORE.some((link) => isCurrent(link.href)) || undefined}
          onClick={() => sheet.current?.showModal()}
        >
          <TabIcon path="M4 7h16M4 12h16M4 17h16" />
          More
        </button>
      </nav>
      <dialog
        ref={sheet}
        className="sheet"
        aria-label="More pages"
        // A tap on the dimmed page (the dialog itself, outside its content) closes the sheet.
        onClick={(event) => event.target === event.currentTarget && close()}
      >
        <div className="sheet-body">
          <div className="row-between">
            <h2>More</h2>
            <button type="button" className="button ghost tiny" onClick={close}>
              Close
            </button>
          </div>
          <nav className="sheet-links" aria-label="More pages">
            {MORE.map((link) => (
              <Link key={link.href} href={link.href} className="nav-link" aria-current={isCurrent(link.href) ? "page" : undefined} onClick={close}>
                {link.label}
              </Link>
            ))}
          </nav>
          <form action="/auth/signout" method="post">
            <button className="button ghost tiny" type="submit">
              Sign out on this device
            </button>
          </form>
        </div>
      </dialog>
    </>
  );
}

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { KeysButton } from "@/components/Lively";
import { QuickAddButton } from "@/components/QuickAdd";
import { GROUPS, hubOfPath, SECTIONS, sectionFor, type SectionGroup, type SectionKey } from "@/lib/sections";

const RAIL_KEY = "levi.menuRail";

function Icon({ path, size = 18 }: { path: string; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={path} />
    </svg>
  );
}

function readStored<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

function store(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private windows can refuse storage; the menu then just starts fresh next time.
  }
}

function PageLink({ sectionKey, current, onClick }: { sectionKey: SectionKey; current: boolean; onClick?: () => void }) {
  const section = SECTIONS[sectionKey];
  return (
    <Link href={section.href} className="nav-link" aria-current={current ? "page" : undefined} onClick={onClick}>
      <span className="nav-tile" style={{ background: section.soft }}>
        <Icon path={section.icon} />
      </span>
      <span className="nav-label">{section.label}</span>
    </Link>
  );
}

type Hub = { key: string; name: string; href: SectionGroup["href"] | "/home"; icon: string; color: string; soft: string };

/** Home plus the four hubs: the five big buttons that replace the long list of pages. */
const HUBS: Hub[] = [
  { key: "home", name: "Home", href: "/home", icon: SECTIONS.home.icon, color: SECTIONS.home.color, soft: SECTIONS.home.soft },
  ...GROUPS.map((g) => ({ key: g.key, name: g.name, href: g.href, icon: g.icon, color: g.color, soft: g.soft })),
];

function currentHubKey(pathname: string): string | null {
  if (pathname === "/home" || pathname.startsWith("/home/")) return "home";
  if (sectionFor(pathname).key === "settings") return null;
  return hubOfPath(pathname)?.key ?? null;
}

/**
 * The laptop menu: five big buttons (Home and the four hubs) and Settings. The hub of the page
 * being shown reveals its pages underneath, so you can hop between them without going back.
 * The pin button shrinks the menu to a rail of icons.
 */
export function SidebarNav() {
  const pathname = usePathname();
  const current = sectionFor(pathname);
  const hubKey = currentHubKey(pathname);
  const [rail, setRail] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- restoring the menu as it was left on this device
    setRail(readStored<boolean>(RAIL_KEY, false));
  }, []);

  const flipRail = () => {
    setRail(!rail);
    store(RAIL_KEY, !rail);
  };

  return (
    <aside className="sidebar" data-rail={rail || undefined}>
      <div className="sidebar-top">
        <Link href="/home" className="brand" aria-label="LEVI Leveling home">
          <span className="brand-mark" aria-hidden="true">L</span>
          <span className="brand-name">LEVI Leveling</span>
        </Link>
        <button type="button" className="rail-toggle" onClick={flipRail} aria-pressed={rail} aria-label={rail ? "Show the full menu" : "Shrink the menu to icons"} title={rail ? "Show the full menu" : "Shrink the menu to icons"}>
          <Icon path={rail ? "M4 5h16v14H4zM9 5v14M13 10l2 2-2 2" : "M4 5h16v14H4zM9 5v14M16 10l-2 2 2 2"} />
        </button>
      </div>
      <nav className="hub-nav" aria-label="Main navigation">
        {HUBS.map((hub) => {
          const here = hub.key === hubKey;
          const group = GROUPS.find((g) => g.key === hub.key);
          return (
            <div key={hub.key} className="hub-nav-item" data-open={(here && group && !rail) || undefined}>
              <Link href={hub.href} className="hub-button" aria-current={pathname === hub.href ? "page" : here ? "true" : undefined} style={{ "--c": hub.color } as React.CSSProperties} title={rail ? hub.name : undefined}>
                <span className="hub-button-icon" style={{ background: hub.soft }}>
                  <Icon path={hub.icon} size={20} />
                </span>
                <span className="nav-label">{hub.name}</span>
              </Link>
              {group ? (
                <div className="nav-reveal">
                  <div className="nav-reveal-inner" inert={!(here && !rail)}>
                    {group.keys.map((key) => (
                      <PageLink key={key} sectionKey={key} current={key === current.key && pathname !== group.href} />
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          );
        })}
      </nav>
      <QuickAddButton className="button quick-add-button">
        <Icon path="M13 3 5 14h6l-1 7 8-11h-6z" />
        <span className="nav-label">Quick add</span> <kbd>Q</kbd>
      </QuickAddButton>
      <div className="sidebar-foot">
        {rail ? null : <KeysButton />}
        <PageLink sectionKey="settings" current={current.key === "settings"} />
        <form action="/auth/signout" method="post">
          <button className="button ghost tiny" type="submit">Sign out</button>
        </form>
      </div>
    </aside>
  );
}

/** Phones and upright tablets: the same five big buttons in a thumb-reachable bar. */
export function MobileNav() {
  const pathname = usePathname();
  const hubKey = currentHubKey(pathname);
  const [away, setAway] = useState(false);

  // The + steps aside while you read down the page and returns when you scroll back up.
  useEffect(() => {
    let last = window.scrollY;
    const onScroll = () => {
      const now = window.scrollY;
      if (Math.abs(now - last) < 8) return;
      setAway(now > last && now > 80);
      last = now;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <>
      {pathname === "/home" ? null : (
        <QuickAddButton className="quick-add-fab" away={away}>
          <Icon path="M12 5v14M5 12h14" size={24} />
          <span className="sr-only">Quick add</span>
        </QuickAddButton>
      )}
      <nav className="tabbar" aria-label="Main navigation">
        {HUBS.map((hub) => (
          <Link key={hub.key} href={hub.href} className="tab" aria-current={hub.key === hubKey ? "page" : undefined} style={{ "--c": hub.color } as React.CSSProperties}>
            <Icon path={hub.icon} size={24} />
            {hub.name}
          </Link>
        ))}
      </nav>
    </>
  );
}

/**
 * On a page inside a hub: a row of buttons back to the hub and across to its other pages,
 * so nothing is more than one tap away.
 */
export function HubStrip() {
  const pathname = usePathname();
  const hub = hubOfPath(pathname);
  if (!hub || pathname === hub.href || pathname === "/home") return null;
  const current = sectionFor(pathname).key;
  return (
    <nav className="hub-strip" aria-label={`${hub.name} pages`} style={{ "--c": hub.color } as React.CSSProperties}>
      <Link href={hub.href} className="hub-strip-back">
        <Icon path="M15 6l-6 6 6 6" size={16} />
        {hub.name}
      </Link>
      {hub.keys.map((key: SectionKey) => (
        <Link key={key} href={SECTIONS[key].href} className="hub-strip-link" aria-current={key === current ? "page" : undefined}>
          {SECTIONS[key].label}
        </Link>
      ))}
    </nav>
  );
}

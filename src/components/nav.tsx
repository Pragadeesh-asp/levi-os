"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { QuickAddButton } from "@/components/QuickAdd";
import { GROUPS, groupOf, isCurrent, SECTIONS, sectionFor, type SectionKey } from "@/lib/sections";

const OPEN_KEY = "levi.menuOpen";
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

/**
 * The laptop menu: four categories that open and close with a reveal. The category of the
 * page being shown is always open; which others are open is remembered on this device.
 * The pin button shrinks the menu to a rail of category icons.
 */
export function SidebarNav() {
  const pathname = usePathname();
  const current = sectionFor(pathname);
  const currentGroup = groupOf(current.key)?.name;
  const [open, setOpen] = useState<string[]>(["Every day"]);
  const [rail, setRail] = useState(false);

  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect -- restoring the menu as it was left on this device */
    setOpen(readStored<string[]>(OPEN_KEY, ["Every day"]));
    setRail(readStored<boolean>(RAIL_KEY, false));
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  const isOpen = (name: string) => name === currentGroup || open.includes(name);
  const toggle = (name: string) => {
    if (rail) {
      setRail(false);
      store(RAIL_KEY, false);
      const next = open.includes(name) ? open : [...open, name];
      setOpen(next);
      store(OPEN_KEY, next);
      return;
    }
    const next = isOpen(name) ? open.filter((n) => n !== name) : [...open, name];
    setOpen(next);
    store(OPEN_KEY, next);
  };
  const flipRail = () => {
    setRail(!rail);
    store(RAIL_KEY, !rail);
  };

  return (
    <aside className="sidebar" data-rail={rail || undefined}>
      <div className="sidebar-top">
        <Link href="/dashboard" className="brand" aria-label="LEVI Leveling home">
          <span className="brand-mark" aria-hidden="true">L</span>
          <span className="brand-name">LEVI Leveling</span>
        </Link>
        <button type="button" className="rail-toggle" onClick={flipRail} aria-pressed={rail} aria-label={rail ? "Show the full menu" : "Shrink the menu to icons"} title={rail ? "Show the full menu" : "Shrink the menu to icons"}>
          <Icon path={rail ? "M4 5h16v14H4zM9 5v14M13 10l2 2-2 2" : "M4 5h16v14H4zM9 5v14M16 10l-2 2 2 2"} />
        </button>
      </div>
      <QuickAddButton className="button quick-add-button">
        <Icon path="M13 3 5 14h6l-1 7 8-11h-6z" />
        <span className="nav-label">Quick add</span> <kbd>Q</kbd>
      </QuickAddButton>
      <nav className="nav-groups" aria-label="Main navigation">
        {GROUPS.map((group) => {
          const expanded = isOpen(group.name) && !rail;
          const panelId = `menu-${group.name.replace(/\s+/g, "-").toLowerCase()}`;
          return (
            <div key={group.name} className="nav-group" data-open={expanded || undefined}>
              <button type="button" className="nav-group-head" aria-expanded={expanded} aria-controls={panelId} onClick={() => toggle(group.name)} title={rail ? group.name : undefined}>
                <span className="nav-group-dot" style={{ background: group.soft }}>
                  <Icon path={group.icon} />
                </span>
                <span className="nav-label">{group.name}</span>
                <span className="nav-chevron"><Icon path="M9 6l6 6-6 6" size={16} /></span>
              </button>
              <div className="nav-reveal" id={panelId}>
                <div className="nav-reveal-inner" inert={!expanded}>
                  {group.keys.map((key) => (
                    <PageLink key={key} sectionKey={key} current={key === current.key} />
                  ))}
                </div>
              </div>
            </div>
          );
        })}
      </nav>
      <div className="sidebar-foot">
        <PageLink sectionKey="settings" current={current.key === "settings"} />
        <form action="/auth/signout" method="post">
          <button className="button ghost tiny" type="submit">Sign out</button>
        </form>
      </div>
    </aside>
  );
}

/** The four pages opened every day; everything else is one tap away under More. */
const TABS: SectionKey[] = ["today", "missions", "habits", "quests"];

/** Phones and upright tablets: a thumb-reachable bar at the bottom, with a sheet for the rest. */
export function MobileNav() {
  const pathname = usePathname();
  const sheet = useRef<HTMLDialogElement>(null);
  const close = () => sheet.current?.close();
  const currentKey = sectionFor(pathname).key;
  return (
    <>
      <QuickAddButton className="quick-add-fab">
        <Icon path="M12 5v14M5 12h14" size={24} />
        <span className="sr-only">Quick add</span>
      </QuickAddButton>
      <nav className="tabbar" aria-label="Main navigation">
        {TABS.map((key) => {
          const section = SECTIONS[key];
          return (
            <Link key={key} href={section.href} className="tab" aria-current={isCurrent(pathname, section.href) ? "page" : undefined}>
              <Icon path={section.icon} size={24} />
              {section.label}
            </Link>
          );
        })}
        <button type="button" className="tab" aria-haspopup="dialog" data-current={!TABS.includes(currentKey) || undefined} onClick={() => sheet.current?.showModal()}>
          <Icon path="M4 7h16M4 12h16M4 17h16" size={24} />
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
            <h2>Every page</h2>
            <button type="button" className="button ghost tiny" onClick={close}>Close</button>
          </div>
          {GROUPS.map((group) => (
            <section key={group.name} className="sheet-group">
              <h3 className="sheet-group-head">
                <span className="nav-group-dot" style={{ background: group.soft }}><Icon path={group.icon} /></span>
                {group.name}
              </h3>
              <nav className="sheet-links" aria-label={group.name}>
                {group.keys.map((key) => (
                  <PageLink key={key} sectionKey={key} current={key === currentKey} onClick={close} />
                ))}
              </nav>
            </section>
          ))}
          <div className="row-between">
            <PageLink sectionKey="settings" current={currentKey === "settings"} onClick={close} />
            <form action="/auth/signout" method="post">
              <button className="button ghost tiny" type="submit">Sign out on this device</button>
            </form>
          </div>
        </div>
      </dialog>
    </>
  );
}

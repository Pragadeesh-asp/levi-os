"use client";

import { useEffect, useSyncExternalStore } from "react";

interface InstallPromptEvent extends Event {
  prompt(): Promise<{ outcome: "accepted" | "dismissed" }>;
}

// The browser offers installation once, early, on whatever page is open. Keep the offer so
// the button in Settings can use it later.
let offer: InstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

type InstallState = "unknown" | "installed" | "ready" | "manual";

function readState(): InstallState {
  if (installed || matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone) return "installed";
  return offer ? "ready" : "manual";
}

/** Registers the service worker and remembers the browser's install offer. */
export function InstallSetup() {
  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch((error: unknown) => {
        console.warn("LEVI Leveling could not set up its offline page:", error);
      });
    }
    const onOffer = (event: Event) => {
      event.preventDefault();
      offer = event as InstallPromptEvent;
      changed();
    };
    const onInstalled = () => {
      offer = null;
      installed = true;
      changed();
    };
    addEventListener("beforeinstallprompt", onOffer);
    addEventListener("appinstalled", onInstalled);
    return () => {
      removeEventListener("beforeinstallprompt", onOffer);
      removeEventListener("appinstalled", onInstalled);
    };
  }, []);
  return null;
}

async function install() {
  const current = offer;
  if (!current) return;
  offer = null; // each offer works once
  await current.prompt();
  changed();
}

export function InstallPanel() {
  const state = useSyncExternalStore(subscribe, readState, () => "unknown" as const);
  return (
    <div className="stack-sm">
      {state === "installed" ? <p className="notice success">Installed on this device.</p> : null}
      {state === "ready" ? (
        <div className="row">
          <button className="button" type="button" onClick={() => void install()}>Install on this device</button>
        </div>
      ) : null}
      <ul className="muted" style={{ margin: 0, paddingLeft: "1.1rem" }}>
        <li><strong>iPhone, iPad:</strong> open this site in Safari, tap Share, then Add to Home Screen.</li>
        <li><strong>Android:</strong> open it in Chrome, tap ⋮, then Install app.</li>
        <li><strong>Windows, Linux:</strong> open it in Edge or Chrome and use the install icon in the address bar.</li>
        <li><strong>Mac:</strong> in Safari choose File, then Add to Dock. Chrome and Edge work too.</li>
      </ul>
      <p className="faint">In the installed app, sign in with your password, or paste the link from the email. Opening the email link signs in the browser instead.</p>
    </div>
  );
}

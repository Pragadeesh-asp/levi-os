"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { neighbour, sectionFor } from "@/lib/sections";

const QUICK_ADD_EVENT = "levi:quick-add";
const SOUNDS = ["DON!", "BAM!", "ZING!", "POW!"];
/** Anything a touch on it should do its own thing with, not start a gesture. */
const OWN_TOUCH = "a, button, input, select, textarea, label, summary, dialog, sakuga-button, [contenteditable=true], .heatmap-scroll, .table-wrap, .segments, .moods";
/** Touching one of these directly means touching empty page, not something on it. */
const EMPTY_SPACE = ".shell, .stack, .stack-sm, .grid, .grid-wide, .panel, .row, .row-between, .items";

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A comic sound effect and a ring that burst from a point, then fade. */
function burst(x: number, y: number, word: string) {
  if (reducedMotion()) return;
  const ring = document.createElement("span");
  ring.className = "fx-ring";
  const text = document.createElement("span");
  text.className = "fx-word";
  text.textContent = word;
  for (const el of [ring, text]) {
    el.setAttribute("aria-hidden", "true");
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    document.body.append(el);
  }
  window.setTimeout(() => { ring.remove(); text.remove(); }, 800);
}

/** A panel that only shows things (no controls) can tilt and react; one with a form stays still. */
const calm = new WeakMap<Element, boolean>();
function isDisplayPanel(panel: Element): boolean {
  if (!calm.has(panel)) calm.set(panel, !panel.querySelector("a, button, input, select, textarea, details, form, sakuga-button"));
  return calm.get(panel)!;
}

/**
 * The small things that make the app feel alive, all in one place:
 * - with a mouse, display cards tilt toward the pointer and answer a click with a comic "DON!";
 * - on a touch screen, swipe a mission right to complete it or left to say why it was skipped,
 *   pull down at the top to refresh, press and hold empty space for Quick add, and swipe
 *   sideways to the next page in the same menu group.
 * Every gesture has a button that does the same thing, and the effects stop when the device
 * asks for less motion.
 */
export function Alive() {
  const router = useRouter();
  const pathname = usePathname();
  const pull = useRef<HTMLDivElement>(null);
  const here = useRef(pathname);
  useEffect(() => { here.current = pathname; }, [pathname]);

  // Mouse: tilt and impact.
  useEffect(() => {
    const fine = window.matchMedia("(hover: hover) and (pointer: fine)");
    let tilted: HTMLElement | null = null;
    const reset = () => { if (tilted) { tilted.style.transform = ""; tilted = null; } };
    const onMove = (event: PointerEvent) => {
      if (!fine.matches || reducedMotion() || event.pointerType !== "mouse") return;
      const panel = (event.target as Element | null)?.closest?.<HTMLElement>(".shell .panel");
      if (!panel || !isDisplayPanel(panel)) return reset();
      if (tilted !== panel) { reset(); tilted = panel; panel.classList.add("is-alive"); }
      const box = panel.getBoundingClientRect();
      const px = (event.clientX - box.left) / box.width, py = (event.clientY - box.top) / box.height;
      panel.style.transform = `perspective(700px) rotateY(${((px - 0.5) * 8).toFixed(2)}deg) rotateX(${((0.5 - py) * 8).toFixed(2)}deg) translateY(-3px)`;
      panel.style.setProperty("--mx", `${(px * 100).toFixed(1)}%`);
      panel.style.setProperty("--my", `${(py * 100).toFixed(1)}%`);
    };
    const onClick = (event: MouseEvent) => {
      const panel = (event.target as Element | null)?.closest?.(".shell .panel");
      if (!panel || !isDisplayPanel(panel) || window.getSelection()?.toString()) return;
      burst(event.clientX, event.clientY, SOUNDS[Math.floor(Math.random() * SOUNDS.length)]);
    };
    document.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerleave", reset);
    document.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", reset);
      document.removeEventListener("click", onClick);
    };
  }, []);

  // Touch: swipes, pull to refresh, press and hold.
  useEffect(() => {
    type Mode = "undecided" | "mission" | "page" | "pull" | "none";
    let start: { x: number; y: number; t: number; target: Element; atTop: boolean } | null = null;
    let mode: Mode = "none";
    let dx = 0, dy = 0;
    let item: HTMLElement | null = null;
    let hold = 0;

    const setPull = (amount: number, ready = false) => {
      const el = pull.current;
      if (!el) return;
      el.style.setProperty("--pull", String(amount));
      el.toggleAttribute("data-ready", ready);
    };

    const onStart = (event: TouchEvent) => {
      if (event.touches.length !== 1) { start = null; return; }
      const touch = event.touches[0], target = event.target as Element;
      if (!target.closest?.(".shell") || target.closest("dialog")) { start = null; return; }
      start = { x: touch.clientX, y: touch.clientY, t: Date.now(), target, atTop: window.scrollY <= 0 };
      mode = "undecided"; dx = 0; dy = 0; item = null;
      window.clearTimeout(hold);
      if (target.matches(EMPTY_SPACE) && !target.closest(OWN_TOUCH)) {
        hold = window.setTimeout(() => {
          if (mode !== "undecided" || !start) return;
          mode = "none";
          navigator.vibrate?.(12);
          burst(start.x, start.y, "GO!");
          window.dispatchEvent(new Event(QUICK_ADD_EVENT));
        }, 600);
      }
    };

    const onMove = (event: TouchEvent) => {
      if (!start || mode === "none") return;
      const touch = event.touches[0];
      dx = touch.clientX - start.x; dy = touch.clientY - start.y;
      if (mode === "undecided") {
        if (Math.abs(dx) < 12 && Math.abs(dy) < 12) return;
        window.clearTimeout(hold);
        const horizontal = Math.abs(dx) > Math.abs(dy) * 1.4;
        const swipeItem = start.target.closest<HTMLElement>(".item[data-swipe]");
        if (horizontal && swipeItem && !start.target.closest("a, button, input, select, textarea, summary, details[open] .stack")) {
          mode = "mission"; item = swipeItem; item.dataset.swiping = "";
        } else if (horizontal && !start.target.closest(OWN_TOUCH)) mode = "page";
        else if (!horizontal && dy > 0 && start.atTop && window.scrollY <= 0) mode = "pull";
        else { mode = "none"; return; }
      }
      if (event.cancelable) event.preventDefault();
      if (mode === "mission" && item) {
        item.style.setProperty("--dx", `${dx}px`);
        item.dataset.swipeDir = dx >= 0 ? "done" : "skip";
        item.toggleAttribute("data-swipe-ready", Math.abs(dx) > 90);
      } else if (mode === "pull") {
        const amount = Math.max(0, Math.min(1, dy / 140));
        setPull(amount, dy > 100);
      }
    };

    const onEnd = () => {
      window.clearTimeout(hold);
      if (!start) return;
      const quick = Date.now() - start.t < 900;
      if (mode === "mission" && item) {
        const done = item.querySelector<HTMLFormElement>("[data-swipe-done] form");
        if (dx > 90 && done) {
          const box = item.getBoundingClientRect();
          burst(box.left + box.width * 0.6, box.top + box.height / 2, "CLEAR!");
          item.dataset.slash = "";
          window.setTimeout(() => item && delete item.dataset.slash, 500);
          done.requestSubmit();
        } else if (dx < -90) {
          const details = item.querySelector("details");
          if (details) {
            details.open = true;
            details.querySelector<HTMLInputElement>("input[name=outcome]")?.focus();
          }
        }
        delete item.dataset.swiping;
        delete item.dataset.swipeDir;
        item.removeAttribute("data-swipe-ready");
        item.style.removeProperty("--dx");
      } else if (mode === "page" && quick && Math.abs(dx) > 90) {
        const next = neighbour(sectionFor(here.current).key, dx < 0 ? 1 : -1);
        if (next) router.push(next.href);
      } else if (mode === "pull") {
        if (dy > 100) {
          setPull(1, true);
          pull.current?.setAttribute("data-busy", "");
          router.refresh();
          window.setTimeout(() => { pull.current?.removeAttribute("data-busy"); setPull(0); }, 900);
        } else setPull(0);
      }
      start = null; mode = "none"; item = null;
    };

    document.addEventListener("touchstart", onStart, { passive: true });
    document.addEventListener("touchmove", onMove, { passive: false });
    document.addEventListener("touchend", onEnd);
    document.addEventListener("touchcancel", onEnd);
    return () => {
      window.clearTimeout(hold);
      document.removeEventListener("touchstart", onStart);
      document.removeEventListener("touchmove", onMove);
      document.removeEventListener("touchend", onEnd);
      document.removeEventListener("touchcancel", onEnd);
    };
  }, [router]);

  return (
    <div ref={pull} className="pull-refresh" aria-hidden="true">
      <span>Refresh</span>
    </div>
  );
}

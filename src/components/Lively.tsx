"use client";

import type { Route } from "next";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { besidePage, buzz, pageForKey, pictureFor } from "@/lib/lively";

const KEYS_EVENT = "levi:keys";
const PRESSABLE = "button, .button, .chip, .tab, .hub-button, .hub-tile, .nav-link, sakuga-button, summary, input[type=checkbox], input[type=radio]";
const TYPING = "input, textarea, select, [contenteditable=true], dialog";
const STAR = "M12 2l2.4 7.600L22 12l-7.600 2.400L12 22l-2.400-7.600L2 12l7.600-2.400z";
const COLORS = ["#ffd84a", "#ff8cc0", "#8f8df7"];

const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A small inked shape that pops out of a point and fades. */
function pop(x: number, y: number, dx: number, dy: number, size: number, path = STAR, color = COLORS[Math.floor(Math.random() * COLORS.length)]) {
  if (calm() || document.querySelectorAll(".fx-pop").length > 24) return;
  const el = document.createElement("span");
  el.className = "fx-pop";
  el.setAttribute("aria-hidden", "true");
  el.style.cssText = `left:${x}px;top:${y}px;width:${size}px;height:${size}px;--dx:${dx}px;--dy:${dy}px`;
  el.innerHTML = `<svg viewBox="0 0 24 24"><path d="${path}" fill="${color}"/></svg>`;
  // An open dialog sits above the page, so its effects have to be inside it.
  (document.querySelector("dialog[open]") ?? document.body).append(el);
  window.setTimeout(() => el.remove(), 700);
}

let ruler: CanvasRenderingContext2D | null = null;
function caret(field: HTMLInputElement | HTMLTextAreaElement): [number, number] {
  const box = field.getBoundingClientRect();
  if (field instanceof HTMLTextAreaElement) return [box.right - 24, box.top + 6];
  ruler ??= document.createElement("canvas").getContext("2d");
  if (!ruler) return [box.right - 24, box.top + 6];
  const style = getComputedStyle(field);
  ruler.font = style.font;
  return [Math.min(box.right - 12, box.left + parseFloat(style.paddingLeft) + ruler.measureText(field.value).width), box.top + 8];
}

/** Opens the list of keys and swipes. */
export function KeysButton() {
  return <button type="button" className="button ghost tiny keys-button" onClick={() => window.dispatchEvent(new Event(KEYS_EVENT))}>Keys and swipes</button>;
}

/**
 * Small reactions added on top of the existing look: stars while typing and on presses, a short
 * vibration on phones, and moving around with the keyboard or a two-finger touchpad swipe.
 * What is typed never leaves the field; passwords and codes get no effects at all.
 */
export function Lively() {
  const router = useRouter();
  const pathname = usePathname();
  const sheet = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const onInput = (event: Event) => {
      const field = event.target;
      if (!(field instanceof HTMLTextAreaElement) && !(field instanceof HTMLInputElement && ["text", "search", "number"].includes(field.type))) return;
      if (field.autocomplete === "one-time-code") return;
      buzz("key");
      const [x, y] = caret(field);
      const picture = (event as InputEvent).data ? pictureFor(field.value) : null;
      if (picture) pop(x, y, 14, -58, 34, picture.icon, picture.color);
      else pop(x, y, Math.random() * 32 - 16, -20 - Math.random() * 14, 12);
    };
    const onClick = (event: MouseEvent) => {
      const target = (event.target as Element | null)?.closest?.(PRESSABLE);
      if (!target) return;
      buzz("tap");
      const box = target.getBoundingClientRect();
      // A press from the keyboard has no pointer position.
      const x = event.detail ? event.clientX : box.left + box.width / 2, y = event.detail ? event.clientY : box.top + box.height / 2;
      for (const [dx, dy] of [[-26, -22], [4, -36], [28, -16]]) pop(x, y, dx, dy, 14);
    };
    document.addEventListener("input", onInput);
    document.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("input", onInput);
      document.removeEventListener("click", onClick);
    };
  }, []);

  useEffect(() => {
    const openSheet = () => { if (!sheet.current?.open) sheet.current?.showModal(); };
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
      if ((event.target as Element | null)?.closest?.(TYPING) || document.querySelector("dialog[open]")) return;
      if (event.key === "?") { event.preventDefault(); return openSheet(); }
      const chat = document.querySelector<HTMLInputElement>(".chat-box input");
      if (event.key === "/" && chat) { event.preventDefault(); return chat.focus(); }
      const next = pageForKey(event.key, pathname);
      if (next && next !== pathname) { event.preventDefault(); router.push(next as Route); }
    };
    let pulled = 0, locked = false, rest = 0;
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.shiftKey || Math.abs(event.deltaX) < Math.abs(event.deltaY) * 1.5) return;
      for (let el = event.target as Element | null; el && el !== document.body; el = el.parentElement) {
        // Something here scrolls sideways itself, so leave it alone.
        if (el.scrollWidth > el.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return;
      }
      window.clearTimeout(rest);
      rest = window.setTimeout(() => { pulled = 0; locked = false; }, 200);
      pulled += event.deltaX;
      if (locked || Math.abs(pulled) < 160) return;
      locked = true;
      const next = besidePage(pathname, pulled > 0 ? 1 : -1);
      if (next) router.push(next as Route);
    };
    window.addEventListener(KEYS_EVENT, openSheet);
    window.addEventListener("keydown", onKey);
    window.addEventListener("wheel", onWheel, { passive: true });
    return () => {
      window.clearTimeout(rest);
      window.removeEventListener(KEYS_EVENT, openSheet);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("wheel", onWheel);
    };
  }, [pathname, router]);

  const close = () => sheet.current?.close();
  return (
    <dialog ref={sheet} className="quick-add" aria-label="Keys and swipes" onClick={(event) => event.target === event.currentTarget && close()}>
      <div className="quick-add-body">
        <div className="row-between">
          <h2>Keys and swipes</h2>
          <button type="button" className="button ghost tiny" onClick={close}>Close</button>
        </div>
        <dl className="keys-list">
          <dt>1 to 5</dt><dd>Home, Today, Grow, Money, Look back</dd>
          <dt>← →</dt><dd>The page beside this one. Two fingers on a touchpad, or a swipe on a phone, do the same</dd>
          <dt>/</dt><dd>Write to Levi, on Home</dd>
          <dt>Q</dt><dd>Quick add. On a phone, press and hold an empty space</dd>
          <dt>?</dt><dd>This list</dd>
        </dl>
      </div>
    </dialog>
  );
}

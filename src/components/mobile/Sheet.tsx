"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useApp } from "./AppProvider";

/**
 * Bottom sheet. Modals here are always bottom-anchored: on a 6" phone held
 * one-handed, the top third of the screen is out of thumb reach, so anything
 * requiring a tap lives in the bottom two thirds.
 *
 * Three parts, in fixed positions so muscle memory transfers between the
 * harvest, material and quality sheets:
 *
 *   header  grabber + title + a 64px close target, and optionally a 64px back
 *           target on the left for a sheet that has more than one step.
 *           Draggable: pulling it down past ~110px dismisses, which is how every
 *           native sheet behaves and is far easier with gloves than aiming at
 *           the ×.
 *   body    the only scrolling region (scroll-contain keeps the page behind it
 *           from being dragged along).
 *   footer  optional, pinned, `pb-safe`. The primary 96px action goes here so it
 *           is never buried under a long form or under the home indicator.
 *
 * MODALITY. `aria-modal="true"` is a promise that everything outside this panel
 * is inert, and nothing used to enforce it: with a sheet open there were 28
 * focusable elements, 10 of them behind the scrim, so Tab off the last control
 * landed on the tab-bar links and a keyboard or switch user could start a
 * different task with the sheet still painted over the screen. Focus is now
 * trapped inside the panel and handed back to whatever opened the sheet when it
 * closes — before, Escape left `document.activeElement` on <body>, which drops a
 * screen-reader user at the top of the document.
 *
 * The scrim is a plain div, not a button. Click-to-dismiss is a pointer
 * affordance; Escape and the × already cover keyboard and assistive tech, and a
 * focusable full-viewport element only produced a second control also named
 * 閉じる, indistinguishable in the rotor, whose focus ring was drawn around the
 * whole screen.
 *
 * HEIGHT. The panel takes 96dvh rather than 92: with a pinned 96px primary
 * action and a header, the last 4% is the difference between the whole keypad
 * being on screen and its correction row being below the fold. The header
 * itself compacts under 700px of viewport height for the same reason.
 */
export function Sheet({
  open,
  title,
  onClose,
  onBack,
  footer,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  /** Optional previous-step control, rendered as a 64px target in the header. */
  onBack?: () => void;
  /** Pinned, safe-area-aware action row. Put the primary button here. */
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  const { t } = useApp();
  const panelRef = useRef<HTMLDivElement>(null);
  const dragStart = useRef<number | null>(null);
  const [dragY, setDragY] = useState(0);
  const [dragging, setDragging] = useState(false);

  /** Everything tabbable inside the panel, in document order. */
  const tabbables = useCallback((): HTMLElement[] => {
    const root = panelRef.current;
    if (!root) return [];
    return Array.from(
      root.querySelectorAll<HTMLElement>(
        'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])',
      ),
    ).filter((el) => el.offsetParent !== null || el === document.activeElement);
  }, []);

  useEffect(() => {
    if (!open) return;

    // Whatever had focus when the sheet opened gets it back on close. Captured
    // here rather than in the parent so all four sheets inherit the behaviour.
    const opener = document.activeElement as HTMLElement | null;

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
        return;
      }
      if (e.key !== "Tab") return;

      const items = tabbables();
      if (items.length === 0) {
        // Nothing to move to — keep focus on the panel rather than letting it
        // escape to the tab bar behind the scrim.
        e.preventDefault();
        panelRef.current?.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const activeEl = document.activeElement as HTMLElement | null;
      const inside = !!activeEl && !!panelRef.current?.contains(activeEl);

      if (!inside) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      } else if (e.shiftKey && activeEl === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && activeEl === last) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKey);
    // Stop the page behind the sheet from scrolling under the worker's thumb.
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panelRef.current?.focus();

    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
      // Only take focus back if the sheet still owns it; if something else
      // grabbed focus in the meantime, stealing it would be the bug.
      if (
        opener &&
        opener.isConnected &&
        (document.activeElement === document.body ||
          panelRef.current?.contains(document.activeElement))
      ) {
        opener.focus();
      }
    };
  }, [open, onClose, tabbables]);

  // A sheet reopened after a drag-dismiss must start from the bottom again.
  useEffect(() => {
    if (!open) {
      dragStart.current = null;
      setDragY(0);
      setDragging(false);
    }
  }, [open]);

  if (!open) return null;

  function startDrag(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    // Never capture a press that started on the close button: pointer capture
    // retargets the pointerup, and the click would then be dispatched to this
    // container instead of the button, silently killing ×.
    if ((e.target as HTMLElement).closest("button")) return;
    dragStart.current = e.clientY;
    setDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function moveDrag(e: React.PointerEvent<HTMLDivElement>) {
    if (dragStart.current == null) return;
    // Downward only — dragging up must not detach the sheet from the bottom.
    setDragY(Math.max(0, e.clientY - dragStart.current));
  }

  function endDrag() {
    if (dragStart.current == null) return;
    dragStart.current = null;
    setDragging(false);
    if (dragY > 110) onClose();
    else setDragY(0);
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end">
      {/* Pointer affordance only — see the modality note above. */}
      <div aria-hidden className="sheet-scrim" onClick={onClose} />

      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className={`sheet-panel flex max-h-[96dvh] flex-col overflow-hidden p-0 [@media(max-height:500px)]:max-h-[100dvh] ${
          dragging ? "" : "transition-transform duration-200 ease-out"
        }`}
        // Only set a transform while the sheet is actually being dragged, so the
        // enter animation (animate-sheet-up, on .sheet-panel) is left alone.
        style={dragY > 0 ? { transform: `translateY(${dragY}px)` } : undefined}
      >
        <div
          className="shrink-0 cursor-grab touch-none px-4 pt-3 active:cursor-grabbing [@media(max-height:700px)]:pt-2 [@media(max-height:500px)]:pt-1"
          onPointerDown={startDrag}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          <span className="sheet-grabber block [@media(max-height:700px)]:mb-1.5 [@media(max-height:500px)]:mb-1" aria-hidden />
          <div className="flex items-center justify-between gap-2">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="-ml-2 flex h-16 w-16 shrink-0 items-center justify-center rounded-full text-3xl text-muted transition duration-150 ease-out active:bg-earth-100 [@media(max-height:700px)]:h-12 [@media(max-height:700px)]:w-12"
                aria-label={t("back")}
              >
                ←
              </button>
            )}
            <h2 className="min-w-0 flex-1 truncate text-xl font-black [@media(max-height:700px)]:text-lg">
              {title}
            </h2>
            <button
              type="button"
              onClick={onClose}
              className="-mr-2 flex h-16 w-16 shrink-0 items-center justify-center rounded-full text-3xl text-muted transition duration-150 ease-out active:bg-earth-100 [@media(max-height:700px)]:h-12 [@media(max-height:700px)]:w-12"
              aria-label={t("close")}
            >
              ×
            </button>
          </div>
        </div>

        <div
          className={`scroll-contain flex-1 overflow-y-auto px-4 pt-4 [@media(max-height:700px)]:pt-2 ${
            footer ? "pb-6 [@media(max-height:700px)]:pb-2" : "pb-safe"
          }`}
        >
          {children}
        </div>

        {footer && (
          <div className="pb-safe shrink-0 border-t border-line bg-canvas px-4 pt-4 [@media(max-height:700px)]:pt-2 [@media(max-height:500px)]:pt-1.5">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

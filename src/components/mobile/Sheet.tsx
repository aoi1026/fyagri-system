"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Bottom sheet. Modals here are always bottom-anchored: on a 6" phone held
 * one-handed, the top third of the screen is out of thumb reach, so anything
 * requiring a tap lives in the bottom two thirds.
 *
 * Three parts, in fixed positions so muscle memory transfers between the
 * harvest, material and quality sheets:
 *
 *   header  grabber + title + a 64px close target. Draggable: pulling it down
 *           past ~110px dismisses, which is how every native sheet behaves and
 *           is far easier with gloves than aiming at the ×.
 *   body    the only scrolling region (scroll-contain keeps the page behind it
 *           from being dragged along).
 *   footer  optional, pinned, `pb-safe`. The primary 96px action goes here so it
 *           is never buried under a long form or under the home indicator.
 */
export function Sheet({
  open,
  title,
  onClose,
  footer,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  /** Pinned, safe-area-aware action row. Put the primary button here. */
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const dragStart = useRef<number | null>(null);
  const [dragY, setDragY] = useState(0);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    // Stop the page behind the sheet from scrolling under the worker's thumb.
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panelRef.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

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
      <button type="button" aria-label="閉じる" className="sheet-scrim" onClick={onClose} />

      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className={`sheet-panel flex flex-col overflow-hidden p-0 ${
          dragging ? "" : "transition-transform duration-200 ease-out"
        }`}
        // Only set a transform while the sheet is actually being dragged, so the
        // enter animation (animate-sheet-up, on .sheet-panel) is left alone.
        style={dragY > 0 ? { transform: `translateY(${dragY}px)` } : undefined}
      >
        <div
          className="shrink-0 cursor-grab touch-none px-4 pt-3 active:cursor-grabbing"
          onPointerDown={startDrag}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          <span className="sheet-grabber block" aria-hidden />
          <div className="flex items-center justify-between gap-4">
            <h2 className="min-w-0 text-xl font-black">{title}</h2>
            <button
              type="button"
              onClick={onClose}
              className="tap-safe -mr-2 flex shrink-0 items-center justify-center rounded-full text-3xl text-muted transition duration-150 ease-out active:bg-earth-100"
              aria-label="閉じる"
            >
              ×
            </button>
          </div>
        </div>

        <div
          className={`scroll-contain flex-1 overflow-y-auto px-4 pt-4 ${
            footer ? "pb-6" : "pb-safe"
          }`}
        >
          {children}
        </div>

        {footer && (
          <div className="pb-safe shrink-0 border-t border-line bg-canvas px-4 pt-4">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

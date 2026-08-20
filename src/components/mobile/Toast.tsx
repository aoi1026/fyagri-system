"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

/**
 * The one confirmation surface in the field app.
 *
 * Before this existed, saving a harvest, a spray record or a quality report did
 * `navigator.vibrate(40)` and closed the sheet. vibrate is a no-op on iOS and on
 * every phone with haptics turned off, so for a large share of the fleet the
 * entire feedback for "your harvest was recorded" was a sheet disappearing —
 * and for a screen-reader user, nothing at all. The strings for these
 * confirmations were already translated into five languages and had zero call
 * sites.
 *
 * One region, `role="status"` + aria-live="polite", so the same element serves
 * the sighted worker (a short-lived toast) and the screen-reader user (an
 * announcement). Polite, not assertive: a save confirmation must never cut off
 * something the worker is in the middle of reading.
 *
 * It sits above the sheets (z-60) because every save happens inside one, and
 * pointer-events-none so it can never swallow a tap aimed at what is underneath.
 */

type ToastFn = (message: string, tone?: "ok" | "info") => void;

const ToastCtx = createContext<ToastFn | null>(null);

/**
 * Returns a no-op outside the provider rather than throwing: the sheets are
 * also mounted in contexts (tests, future screens) that do not carry the shell,
 * and a missing toast must never be the thing that stops a harvest being saved.
 */
export function useToast(): ToastFn {
  return useContext(ToastCtx) ?? noop;
}

const noop: ToastFn = () => {};

export function ToastHost({ children }: { children: React.ReactNode }) {
  const [msg, setMsg] = useState<{ text: string; tone: "ok" | "info"; n: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = useCallback<ToastFn>((text, tone = "ok") => {
    if (timer.current) clearTimeout(timer.current);
    // `n` forces a fresh node for an identical repeat message, so saving two
    // 5kg harvests in a row still announces twice.
    setMsg((prev) => ({ text, tone, n: (prev?.n ?? 0) + 1 }));
    timer.current = setTimeout(() => setMsg(null), 3200);
  }, []);

  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  return (
    <ToastCtx.Provider value={show}>
      {children}

      {/* The live region is always in the DOM — assistive tech only announces
          changes to a region that existed before the change. */}
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="pointer-events-none fixed inset-x-0 bottom-[var(--sticky-bottom)] z-[60] flex justify-center px-4"
      >
        {msg && (
          <p
            key={msg.n}
            className={`animate-fade-in mx-auto flex max-w-md items-center gap-2 rounded-full px-5 py-3 text-base font-bold shadow-overlay ${
              msg.tone === "ok" ? "bg-brand-700 text-white" : "bg-earth-700 text-white"
            }`}
          >
            <span aria-hidden>{msg.tone === "ok" ? "✓" : "•"}</span>
            {msg.text}
          </p>
        )}
      </div>
    </ToastCtx.Provider>
  );
}

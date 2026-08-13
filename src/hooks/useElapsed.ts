"use client";

import { useEffect, useState } from "react";

/**
 * Live elapsed minutes since an ISO timestamp.
 *
 * Recomputed from wall-clock time rather than incremented by a counter, so the
 * timer stays correct across screen-off, backgrounding and app restarts — all
 * routine during a two-hour picking session.
 */
export function useElapsed(startedAt: string | null | undefined, tickMs = 1000) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!startedAt) return;
    const id = setInterval(() => setNow(Date.now()), tickMs);
    return () => clearInterval(id);
  }, [startedAt, tickMs]);

  if (!startedAt) return { seconds: 0, minutes: 0, label: "0:00" };

  const seconds = Math.max(0, Math.floor((now - new Date(startedAt).getTime()) / 1000));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;

  return {
    seconds,
    minutes: Math.floor(seconds / 60),
    label: h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`,
  };
}

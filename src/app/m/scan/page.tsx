"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { QrScanner } from "@/components/mobile/QrScanner";
import { CropTag } from "@/components/mobile/CropTag";
import { useApp } from "@/components/mobile/AppProvider";
import { houseByToken } from "@/lib/offline/bootstrap";

/**
 * Scan screen. The QR payload is `fyagri://h/<qrToken>`; we accept a bare token
 * too so a label reprinted by any generic QR tool still works.
 *
 * Resolution happens entirely against the cached bootstrap — no network call —
 * because the whole point is that this works standing inside a steel-framed
 * greenhouse with no signal.
 */
export default function ScanPage() {
  const { boot, t } = useApp();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [manual, setManual] = useState(false);
  const [query, setQuery] = useState("");

  const houses = useMemo(() => {
    const all = boot?.houses ?? [];
    const q = query.trim().toLowerCase();
    if (!q) return all.slice(0, 60);
    return all
      .filter(
        (h) =>
          h.code.toLowerCase().includes(q) ||
          h.name.toLowerCase().includes(q) ||
          h.block.name.toLowerCase().includes(q),
      )
      .slice(0, 60);
  }, [boot, query]);

  function handleDetect(text: string) {
    if (!boot) return;
    const token = text.replace(/^fyagri:\/\/h\//, "").trim();
    const house = houseByToken(boot, token);
    if (!house) {
      setError(t("houseNotFound"));
      // Let them try again rather than dead-ending on a bad label.
      setTimeout(() => setError(null), 2500);
      return;
    }
    router.push(`/m/house/${house.id}`);
  }

  return (
    <div className="flex flex-col gap-block">
      <h1 className="text-2xl font-black">{manual ? t("selectManually") : t("scanHouseQr")}</h1>

      {!manual && <QrScanner onDetect={handleDetect} paused={!!error} />}

      {error && (
        <p
          role="alert"
          className="flex items-center justify-center gap-2 rounded-card border border-berry-200 bg-berry-50 p-4 text-center text-lg font-bold text-berry-700"
        >
          <span aria-hidden>⚠️</span>
          {error}
        </p>
      )}

      <button type="button" className="btn-sub" onClick={() => setManual((m) => !m)}>
        {manual ? `📷 ${t("scan")}` : `👆 ${t("selectManually")}`}
      </button>

      {manual && (
        <div className="flex flex-col gap-4">
          {/* Text search, not numeric: this is the one keyboard the field app
              does open, because house codes are alphanumeric (A-012). */}
          <input
            className="input-field"
            placeholder="A-012"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            inputMode="text"
            autoComplete="off"
            aria-label={t("house")}
          />

          <ul className="flex flex-col gap-3">
            {houses.map((h) => (
              <li key={h.id}>
                <button
                  type="button"
                  className="card relative flex min-h-20 w-full items-center gap-4 overflow-hidden pl-6 text-left transition duration-150 ease-out hover:shadow-raised-hover active:scale-[0.99]"
                  onClick={() => router.push(`/m/house/${h.id}`)}
                >
                  <span
                    aria-hidden
                    className="absolute inset-y-0 left-0 w-2"
                    style={{ background: h.lots[0]?.crop.color ?? "#d0c3aa" }}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-xl font-black">{h.code}</span>
                    <span className="block truncate text-sm text-muted">{h.block.name}</span>
                  </span>
                  {h.lots[0] && (
                    <CropTag name={h.lots[0].crop.name} color={h.lots[0].crop.color} />
                  )}
                  <span aria-hidden className="shrink-0 text-2xl text-faint">›</span>
                </button>
              </li>
            ))}

            {houses.length === 0 && (
              <li className="card empty-state">
                <span className="empty-state-icon" aria-hidden>🔎</span>
                <p className="empty-state-title">{t("houseNotFound")}</p>
                <p className="empty-state-text">{t("scanHouseQr")}</p>
                <button
                  type="button"
                  className="btn-primary mt-2"
                  onClick={() => {
                    setQuery("");
                    setManual(false);
                  }}
                >
                  <span className="text-4xl" aria-hidden>📷</span>
                  {t("scan")}
                </button>
              </li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}

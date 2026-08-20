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
 *
 * The 手で選ぶ / QRを読み取る control sits directly under the title rather than
 * below the viewfinder. It is a MODE SWITCH — it reads "手で選ぶ" in camera mode
 * and "QRを読み取る" in list mode — and under the viewfinder it was landing at
 * y=658 on a 568px screen and y=1476 on an iPad, i.e. off screen, on the exact
 * screens where the camera has failed and the scanner's own overlay is telling
 * the worker to press it. Above the viewfinder it is in the first screenful at
 * every size, so the instruction the overlay prints always refers to something
 * the worker can see.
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

  const modeSwitch = (
    <button
      type="button"
      className="btn-sub w-full [@media(max-height:600px)]:min-h-14"
      onClick={() => setManual((m) => !m)}
    >
      {manual ? `📷 ${t("scan")}` : `👆 ${t("selectManually")}`}
    </button>
  );

  return (
    // Stacked on a phone. Below 500px of viewport height — landscape, and a
    // phone at 200% zoom — the title, the mode switch and the viewfinder sit
    // side by side instead: stacked, 322px of heading and button pushed the
    // camera entirely below a 390px fold, so the scan screen showed everything
    // except the thing it is for. The grid properties are inert while the
    // container is still a flex column.
    <div
      className="flex flex-col gap-block
                 [@media(max-height:500px)]:grid [@media(max-height:500px)]:grid-cols-2
                 [@media(max-height:500px)]:items-start [@media(max-height:500px)]:gap-4"
    >
      <h1 className="col-start-1 row-start-1 text-2xl font-black [@media(max-height:500px)]:text-lg">
        {manual ? t("selectManually") : t("scanHouseQr")}
      </h1>

      {error && (
        <p
          role="alert"
          className="col-start-1 row-start-2 flex items-center justify-center gap-2 rounded-card border border-berry-200 bg-berry-50 p-4 text-center text-lg font-bold text-berry-700"
        >
          <span aria-hidden>⚠️</span>
          {error}
        </p>
      )}

      <div className="col-start-1 row-start-3">{modeSwitch}</div>

      {!manual && (
        <div className="col-start-2 row-start-1 row-span-3">
          <QrScanner onDetect={handleDetect} paused={!!error} />
        </div>
      )}

      {manual && (
        <div className="col-start-2 row-start-1 row-span-3 flex flex-col gap-4">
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
                    {/* Two lines at text-xs rather than an ellipsis: at 320px
                        「Aブロック（第1圃場）」 clipped to 「Aブロック（第1圃…」,
                        dropping the 圃場 number that is the only thing
                        distinguishing one block from the next. */}
                    <span className="block text-xs leading-snug text-muted [overflow-wrap:anywhere]">
                      {h.block.name}
                    </span>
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

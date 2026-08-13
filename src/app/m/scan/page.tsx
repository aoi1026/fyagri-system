"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { QrScanner } from "@/components/mobile/QrScanner";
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
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-black">{t("scanHouseQr")}</h1>

      {!manual && <QrScanner onDetect={handleDetect} paused={!!error} />}

      {error && (
        <p role="alert" className="rounded-xl bg-berry-500/10 p-4 text-center text-lg font-bold text-berry-600">
          {error}
        </p>
      )}

      <button type="button" className="btn-sub" onClick={() => setManual((m) => !m)}>
        {manual ? `📷 ${t("scan")}` : `👆 ${t("selectManually")}`}
      </button>

      {manual && (
        <div className="flex flex-col gap-3">
          <input
            className="input-field"
            placeholder="A-012"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            inputMode="text"
            autoComplete="off"
          />
          <ul className="flex flex-col gap-2">
            {houses.map((h) => (
              <li key={h.id}>
                <button
                  type="button"
                  className="card flex w-full items-center gap-3 text-left"
                  onClick={() => router.push(`/m/house/${h.id}`)}
                >
                  <span className="text-xl font-black">{h.code}</span>
                  <span className="min-w-0 flex-1 truncate text-muted">{h.block.name}</span>
                  {h.lots[0] && (
                    <span
                      className="chip shrink-0 text-white"
                      style={{ background: h.lots[0].crop.color }}
                    >
                      {h.lots[0].crop.name}
                    </span>
                  )}
                </button>
              </li>
            ))}
            {houses.length === 0 && <li className="p-4 text-center text-muted">—</li>}
          </ul>
        </div>
      )}
    </div>
  );
}

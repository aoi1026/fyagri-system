import { requireSession } from "@/lib/auth";
import { workerProductivity } from "@/lib/metrics";
import { periodKey } from "@/lib/date";
import { makeT } from "@/lib/i18n";
import { makeLocalT } from "@/components/mobile/strings";
import { fmtNum, fmtPctDelta, unitLabel } from "@/lib/units";
import { RateBand } from "@/components/charts/RateBand";
import { Sparkline } from "@/components/charts/Sparkline";
import { LogoutButton } from "@/components/mobile/LogoutButton";

export const dynamic = "force-dynamic";

/**
 * The worker's own numbers.
 *
 * Tone is the whole design here. This screen is shown to the person it
 * describes, in their own language, and the brief was explicit that it should
 * support 教育 and 作業改善 rather than ranking. So: their own trend is the
 * headline, peer context is an anonymous band, and a below-average month is
 * never coloured red — the comparison is stated plainly and left at that.
 *
 * Concretely, that means one direction of colour only. A rise gets brand green
 * and an encouraging line; a fall gets muted ink and the same neutral layout.
 * Berry never appears on this screen — a worker's own quiet month is not an
 * error state, and colouring it like one is how people learn to avoid opening
 * the app.
 */
export default async function MyPage() {
  const session = await requireSession();
  const t = makeT(session.lang);
  const lt = makeLocalT(session.lang);
  const period = periodKey();
  const lines = await workerProductivity(session.sub, period, { trendDays: 14 });

  return (
    <div className="flex flex-col gap-section">
      <header className="flex flex-col gap-1">
        <p className="text-sm font-bold text-muted tabular-nums">{period}</p>
        <h1 className="text-3xl font-black">{t("myProductivity")}</h1>
      </header>

      {lines.length === 0 && (
        <div className="card empty-state">
          <span className="empty-state-icon" aria-hidden>🌱</span>
          <p className="empty-state-title">{t("noDataYet")}</p>
          <p className="empty-state-text">{t("scanToStart")}</p>
        </div>
      )}

      {lines.map(({ crop, farmRate, momDelta, vsFarmDelta, distribution, trend }) => {
        const unit = unitLabel(crop.unit);
        // Every figure on this card except the header total is a RATE. Printing
        // the bare unit put 「278 kg / 25時間」 in the header and 「みんなの平均
        // 14.4 kg」 twelve lines below it — two numbers that look like the same
        // quantity and are not. The admin console has always rendered these as
        // `${unitLabel}/h`; this is the same string.
        const rateUnit = `${unit}/h`;
        const rising = momDelta != null && momDelta > 0;

        return (
          <section key={crop.cropId} className="card flex flex-col gap-6 p-5">
            <header className="flex items-center justify-between gap-4">
              <h2 className="flex min-w-0 items-center gap-2 text-xl font-black">
                <span
                  aria-hidden
                  className="h-3 w-3 shrink-0 rounded-full"
                  style={{ background: crop.color }}
                />
                <span className="truncate">{crop.cropName}</span>
              </h2>
              <span className="shrink-0 text-sm font-bold text-muted tabular-nums">
                {fmtNum(crop.quantity, 0)} {unit} / {Math.round(crop.minutes / 60)}
                {t("hours")}
              </span>
            </header>

            <div className="flex flex-col items-center gap-2">
              <p className="text-sm font-bold text-muted">{t("perHour")}</p>
              {/* Large-text contrast rules apply at 60px, so the crop colour can
                  carry the headline figure here without dropping below 3:1. */}
              <p className="stat-value !text-6xl" style={{ color: crop.color }}>
                {fmtNum(crop.rate)}
                <span className="ml-1 text-2xl font-bold text-muted">{rateUnit}</span>
              </p>
              {rising && (
                <p className="chip chip-brand mt-1">
                  <span aria-hidden>✨</span>
                  {t("keepGoing")}
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Tile
                label={t("vsLastMonth")}
                value={fmtPctDelta(momDelta)}
                hint={momDelta == null ? "—" : rising ? "📈" : "📉"}
                positive={rising}
              />
              <Tile
                label={t("farmAverage")}
                value={farmRate != null ? `${fmtNum(farmRate)} ${rateUnit}` : "—"}
                hint={vsFarmDelta != null ? fmtPctDelta(vsFarmDelta) : ""}
              />
            </div>

            {distribution && distribution.count >= 3 && (
              <div className="flex flex-col gap-1">
                <p className="label-field !mb-0">{lt("peerPosition")}</p>
                <RateBand
                  distribution={distribution}
                  myRate={crop.rate}
                  unit={rateUnit}
                  color={crop.color}
                />
              </div>
            )}

            <div className="flex flex-col gap-1">
              <p className="label-field !mb-0">
                {t("trend")} · {t("last7days").replace("7", "14")}
              </p>
              <Sparkline points={trend} color={crop.color} />
            </div>
          </section>
        );
      })}

      <LogoutButton label={t("logout")} />
    </div>
  );
}

/**
 * A single comparison. `positive` tints the figure brand green; there is no
 * negative counterpart on purpose — a fall renders in plain ink, the same size
 * and weight, so the number is reported without being scored.
 */
function Tile({
  label,
  value,
  hint,
  positive,
}: {
  label: string;
  value: string;
  hint?: string;
  positive?: boolean;
}) {
  return (
    <div className="surface-flat flex flex-col items-center gap-1 rounded-card p-4 text-center">
      <p className="text-xs font-bold text-muted">{label}</p>
      <p className={`text-2xl font-black tabular-nums ${positive ? "text-brand-700" : "text-ink"}`}>
        {value}
      </p>
      {hint && <p className="text-xs font-bold text-muted">{hint}</p>}
    </div>
  );
}

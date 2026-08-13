import { requireSession } from "@/lib/auth";
import { workerProductivity } from "@/lib/metrics";
import { periodKey } from "@/lib/date";
import { makeT } from "@/lib/i18n";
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
 */
export default async function MyPage() {
  const session = await requireSession();
  const t = makeT(session.lang);
  const period = periodKey();
  const lines = await workerProductivity(session.sub, period, { trendDays: 14 });

  return (
    <div className="flex flex-col gap-5">
      <header>
        <h1 className="text-2xl font-black">{t("myProductivity")}</h1>
        <p className="text-sm font-bold text-muted">{period}</p>
      </header>

      {lines.length === 0 && (
        <div className="card text-center">
          <p className="text-5xl" aria-hidden>🌱</p>
          <p className="mt-3 font-bold text-muted">{t("noDataYet")}</p>
        </div>
      )}

      {lines.map(({ crop, farmRate, momDelta, vsFarmDelta, distribution, trend }) => {
        const unit = unitLabel(crop.unit);
        return (
          <section key={crop.cropId} className="card flex flex-col gap-4">
            <header className="flex items-center justify-between gap-3">
              <h2 className="text-xl font-black" style={{ color: crop.color }}>
                {crop.cropName}
              </h2>
              <span className="text-sm font-bold text-muted">
                {fmtNum(crop.quantity, 0)} {unit} / {Math.round(crop.minutes / 60)}
                {t("hours")}
              </span>
            </header>

            <div className="text-center">
              <p className="text-sm font-bold text-muted">{t("perHour")}</p>
              <p className="stat-value !text-6xl" style={{ color: crop.color }}>
                {fmtNum(crop.rate)}
                <span className="ml-1 text-2xl font-bold text-muted">{unit}</span>
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <Tile
                label={t("vsLastMonth")}
                value={fmtPctDelta(momDelta)}
                hint={momDelta != null && momDelta > 0 ? "📈" : momDelta != null ? "📉" : ""}
              />
              <Tile
                label={t("farmAverage")}
                value={farmRate != null ? `${fmtNum(farmRate)} ${unit}` : "—"}
                hint={vsFarmDelta != null ? fmtPctDelta(vsFarmDelta) : ""}
              />
            </div>

            {distribution && distribution.count >= 3 && (
              <div>
                <p className="label-field !mb-0">みんなの中での位置</p>
                <RateBand
                  distribution={distribution}
                  myRate={crop.rate}
                  unit={unit}
                  color={crop.color}
                />
              </div>
            )}

            <div>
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

function Tile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl bg-canvas p-3 text-center">
      <p className="text-xs font-bold text-muted">{label}</p>
      <p className="text-2xl font-black tabular-nums">{value}</p>
      {hint && <p className="text-xs font-bold text-muted">{hint}</p>}
    </div>
  );
}

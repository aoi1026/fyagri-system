import Link from "next/link";
import { fmtNum, fmtPctDelta } from "@/lib/units";

/** Small shared primitives for the console. Server components — no interactivity. */

/* ---------------------------------------------------------------------------
   Tones.

   Two kinds of colour reach these primitives and they must not be confused:

   - SEMANTIC tone names ("brand" / "earth" / "amber" / "berry" / "neutral"),
     which map onto the design system's meanings — brand = normal, earth = calm
     neutral, amber = attention, berry = unresolved / destructive.
   - DATA colours: the hex a crop or a task type carries in the database. Those
     are identity, not status, so they stay inline styles and never pretend to
     be one of the semantic tones.
--------------------------------------------------------------------------- */

export type Tone = "brand" | "earth" | "amber" | "berry" | "neutral";

const TONE_RAIL: Record<Tone, string> = {
  brand: "bg-brand-600",
  earth: "bg-earth-500",
  amber: "bg-amber-500",
  berry: "bg-berry-600",
  neutral: "bg-line-strong",
};

/* Only tones that mean "look at this" colour the figure itself. Everything else
   stays ink, so a screen of tiles has exactly as many highlights as it has
   problems. */
const TONE_VALUE: Record<Tone, string> = {
  brand: "text-ink",
  earth: "text-ink",
  amber: "text-amber-700",
  berry: "text-berry-700",
  neutral: "text-ink",
};

const TONE_CHIP: Record<Tone, string> = {
  brand: "border-brand-200 bg-brand-50 text-brand-800",
  earth: "border-earth-300 bg-earth-100 text-earth-800",
  amber: "border-amber-200 bg-amber-50 text-amber-800",
  berry: "border-berry-200 bg-berry-50 text-berry-700",
  neutral: "border-line bg-earth-50 text-muted",
};

const isTone = (t: string): t is Tone => t in TONE_CHIP;

/* -- Data-colour helpers ----------------------------------------------------
   Crop colours arrive as arbitrary hex from the database, so a badge cannot
   just print the raw value as text: a pale crop colour on a pale tint of itself
   is unreadable. Mixing towards ink for text and towards white for the ground
   keeps every crop legible while preserving its identity. Done in JS rather
   than with color-mix() so the result is deterministic and survives print. */
type Rgb = [number, number, number];
const INK: Rgb = [18, 32, 26];
const WHITE: Rgb = [255, 255, 255];

function parseHex(hex: string): Rgb | null {
  const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(hex.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].replace(/./g, (c) => c + c) : m[1];
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}

function mix(from: Rgb, to: Rgb, amount: number): string {
  const [r, g, b] = from.map((c, i) => Math.round(c + (to[i] - c) * amount));
  return `rgb(${r} ${g} ${b})`;
}

/**
 * A crop's hex, made safe to set as TEXT colour.
 *
 * Crop colours are chosen to be told apart on a laminated label at three
 * metres, not to be read as 14px type on white: 大葉 #16a34a measures 3.30:1
 * and ベビーリーフ #65a30d 3.09:1, both under the 4.5:1 floor. Mixing 45%
 * toward ink keeps the series identifiable while clearing AA, and it is the
 * same mix the Badge already uses, so a crop reads as one colour across the
 * console. Raw hex stays legal ONLY for dots, rails and markers — non-text
 * identity cues, where contrast is a shape problem rather than a reading one.
 */
export function dataInk(hex: string): string | undefined {
  const rgb = parseHex(hex);
  return rgb ? mix(rgb, INK, 0.45) : undefined;
}

/** Ground + border + text for a crop-coloured *filled* control (a selected
 *  tab). White-on-raw-hex is 3.09:1 for the paler crops, so the fill is a tint
 *  of the crop and the label is the ink-mixed version — same recipe as Badge. */
export function dataFill(hex: string): React.CSSProperties | undefined {
  const rgb = parseHex(hex);
  if (!rgb) return undefined;
  return {
    background: mix(rgb, WHITE, 0.82),
    borderColor: mix(rgb, WHITE, 0.45),
    color: mix(rgb, INK, 0.45),
  };
}

/* Rough advance width, in em, of a figure string. Japanese glyphs are
   full-width; Latin digits and punctuation are roughly 0.58em. Used to size a
   stat figure against the column it actually got — see StatTile. */
function widthEm(s: string): number {
  let w = 0;
  for (const ch of s) w += ch.codePointAt(0)! > 0x2e7f ? 1 : 0.58;
  return Math.max(w, 1);
}

/* =========================================================================
   STAT TILE
   ====================================================================== */

export function StatTile({
  label,
  value,
  unit,
  sub,
  accent,
  tone = "brand",
  lead = false,
  trend,
  href,
  span,
}: {
  label: string;
  value: string | number;
  unit?: string;
  sub?: React.ReactNode;
  /** Raw colour from data (a crop). Overrides `tone` for the rail and figure. */
  accent?: string;
  tone?: Tone;
  /** The one number the screen is about: larger, and spans two grid columns. */
  lead?: boolean;
  trend?: { delta: number | null; label?: string; goodWhen?: "up" | "down" };
  href?: string;
  /**
   * Layout classes for the tile's wrapper (grid span, flex basis).
   *
   * How many columns a lead tile should eat is a property of the ROW, not of
   * the tile: a five-tile dashboard and a four-tile stat row need different
   * spans to close cleanly at the same width. Defaults to `col-span-2` when
   * `lead`, which is what the six-span rows want.
   */
  span?: string;
}) {
  const text = typeof value === "number" ? fmtNum(value, 0) : value;
  // "206時間50分" or "¥1,234,567" cannot hold the display size inside a tile
  // without wrapping onto a second line, which breaks the row's baseline.
  //
  // The old ladder stepped on `text.length` alone, which knows nothing about
  // how wide the tile actually is: at 1024 a 183px tile still wrapped 「142時間
  // 32分」 because 9 characters "fits" on a desktop column. So the ladder now
  // only sets the MAXIMUM (desktop is unchanged), and the real size is that
  // capped against the container's own inline size. `cqi` resolves against the
  // card below, which declares `container-type: inline-size`.
  const maxPx = lead ? (text.length > 10 ? 32 : 40) : text.length > 9 ? 22 : text.length > 7 ? 26 : 32;
  const size = lead
    ? text.length > 10
      ? "text-3xl"
      : "text-4xl"
    : text.length > 9
      ? "text-xl"
      : text.length > 7
        ? "text-2xl"
        : "stat-value";
  // Room the figure does not get: the rail inset, plus the unit that sits on
  // its baseline (text-base, so ~17px per em).
  const reserve = 8 + (unit ? 6 + Math.round(widthEm(unit) * 17) : 0);
  const figureSize = `min(${maxPx}px, calc((100cqi - ${reserve}px) / ${widthEm(text).toFixed(2)}))`;

  const body = (
    <div
      // Label and figure stay top-aligned across the row even when the lead
      // tile is taller; only the sub line is pushed to the bottom edge.
      className={`admin-card group relative flex h-full flex-col overflow-hidden ${
        lead ? "gap-2 p-6" : "gap-2 p-4"
      } ${href ? "transition duration-150 ease-out hover:shadow-raised-hover" : ""}`}
      style={{ containerType: "inline-size" }}
    >
      <span
        aria-hidden
        className={`absolute inset-y-2 left-0 rounded-r-full ${lead ? "w-1.5" : "w-1"} ${
          accent ? "" : TONE_RAIL[tone]
        }`}
        style={accent ? { background: accent } : undefined}
      />

      <div className="flex items-start justify-between gap-2 pl-2">
        <span
          className={`font-bold uppercase tracking-wide text-muted ${lead ? "text-sm" : "text-xs"}`}
        >
          {label}
        </span>
        {href && (
          <span
            aria-hidden
            className="shrink-0 text-sm text-faint transition duration-150 ease-out group-hover:translate-x-0.5 group-hover:text-brand-700"
          >
            →
          </span>
        )}
      </div>

      <p className="flex flex-wrap items-baseline gap-x-1 pl-2">
        <span
          className={`font-black tabular-nums leading-none tracking-tight whitespace-nowrap ${size} ${
            accent ? "" : TONE_VALUE[tone]
          }`}
          // `accent` is a crop hex. It is TEXT here, so it goes through the
          // ink mix rather than being printed raw at 3.09:1.
          style={{ fontSize: figureSize, ...(accent ? { color: dataInk(accent) } : null) }}
        >
          {text}
        </span>
        {unit && <span className="stat-unit">{unit}</span>}
      </p>

      {(trend || sub) && (
        <p className="mt-auto flex flex-wrap items-center gap-x-2 gap-y-1 pt-2 pl-2 text-xs text-muted">
          {trend && <Trend {...trend} />}
          {sub}
        </p>
      )}
    </div>
  );

  const cls = span ?? (lead ? "col-span-2" : "");
  return href ? (
    <Link href={href} className={`block rounded-xl ${cls}`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

/** Direction + magnitude against a baseline. Direction is carried by the glyph
 *  as well as the colour, because "up" is not always good (工数 vs 収穫). */
function Trend({
  delta,
  label,
  goodWhen = "up",
}: {
  delta: number | null;
  label?: string;
  goodWhen?: "up" | "down";
}) {
  if (delta == null) {
    // "no comparable figure" is content, not decoration — text-faint is 3.06:1
    // and globals.css declares it decorative-only.
    return <span className="font-bold text-muted">— {label}</span>;
  }
  const flat = Math.abs(delta) < 0.5;
  const up = delta > 0;
  const good = flat ? null : goodWhen === "up" ? up : !up;
  return (
    <span
      className={`inline-flex items-center gap-1 font-bold tabular-nums ${
        good == null ? "text-muted" : good ? "text-brand-700" : "text-berry-600"
      }`}
    >
      <span aria-hidden>{flat ? "→" : up ? "▲" : "▼"}</span>
      {fmtPctDelta(delta)}
      {label && <span className="font-normal text-muted">{label}</span>}
    </span>
  );
}

/* =========================================================================
   PAGE + SECTION CHROME
   ====================================================================== */

export function PageHeader({
  title,
  sub,
  back,
  actions,
}: {
  title: React.ReactNode;
  sub?: React.ReactNode;
  back?: { href: string; label: string };
  actions?: React.ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {back && (
          <Link
            href={back.href}
            className="mb-1 inline-flex items-center gap-1 text-sm font-bold text-muted transition duration-150 ease-out hover:text-brand-700"
          >
            <span aria-hidden>←</span>
            {back.label}
          </Link>
        )}
        <h1 className="flex flex-wrap items-baseline gap-4 text-2xl font-black">{title}</h1>
        {sub && <p className="mt-1 text-sm text-muted">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function SectionCard({
  title,
  count,
  sub,
  action,
  children,
}: {
  title: string;
  /** Rendered as a counter pill rather than baked into the title string, so the
   *  heading itself stays a stable, searchable label. */
  count?: number;
  sub?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="admin-card overflow-hidden">
      <header className="section-header">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 className="section-title">{title}</h2>
          {count != null && (
            <span className="chip chip-neutral px-2 py-0.5 text-xs tabular-nums">{count}</span>
          )}
          {sub && <span className="section-sub">{sub}</span>}
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}

/** Right-hand link in a section header — small, but a real target. */
export function SectionLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-sm font-bold text-brand-700 transition duration-150 ease-out hover:bg-brand-50"
    >
      {children}
      <span aria-hidden>→</span>
    </Link>
  );
}

/* =========================================================================
   TABLES
   ====================================================================== */

/**
 * Scroll box for a table.
 *
 * `sticky` bounds the height on purpose: `.admin-th` is `position: sticky`, and
 * a sticky header only pins against a *scrolling* ancestor. Without a max
 * height the header scrolls away with the page and the stickiness is inert.
 * Use it for anything that can run past ~20 rows.
 */
export function TableShell({
  children,
  sticky = false,
}: {
  children: React.ReactNode;
  sticky?: boolean;
}) {
  return (
    <div className={`table-shell${sticky ? " max-h-[68vh] overflow-y-auto" : ""}`}>{children}</div>
  );
}

/* -- Narrow screens ---------------------------------------------------------

   A nine-column table is not a phone layout, and a horizontal scroll does not
   rescue it: by the time the manager has dragged 700px right to read 単収, the
   ハウス column that says WHICH greenhouse this is has left the screen, and the
   row is six anonymous numbers. Sticky-first-column fixes identity but not the
   ~700px of dragging, and it cannot work at all on the inventory screen, where
   the input needs the full width.

   So every wide table in the console is rendered twice: a card per record
   below `md`, carrying only the fields the screen exists to answer, and the
   real table from `md:` up where the density is an asset. Both are server
   markup — the cost is bytes, and the alternative is a screen a manager
   standing in a greenhouse cannot use.

   Where a table is merely wide rather than unreadable (six columns, ~2x the
   viewport) it keeps the scroll container and freezes its identity column
   instead — see STICKY_CELL.
--------------------------------------------------------------------------- */

/** The card half of the pair. Phones only; the table takes over at `md`. */
export function CardList({ children }: { children: React.ReactNode }) {
  return <ul className="divide-y divide-line md:hidden">{children}</ul>;
}

export function CardItem({ children }: { children: React.ReactNode }) {
  return <li className="flex flex-col gap-2 px-4 py-4">{children}</li>;
}

/** The figures a card is read for, on one baseline so they still compare. */
export function CardFigures({ items }: { items: { label: string; value: React.ReactNode }[] }) {
  return (
    <dl
      className="grid gap-2 rounded-lg border border-line bg-canvas px-3 py-2"
      style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
    >
      {items.map((f) => (
        <div key={f.label} className="min-w-0">
          <dt className="text-xs font-bold text-muted">{f.label}</dt>
          <dd className="truncate text-sm font-black tabular-nums">{f.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The table half of the pair. */
export function WideOnly({ children }: { children: React.ReactNode }) {
  return <div className="hidden md:block">{children}</div>;
}

/** Freeze a table's identity column against a horizontal scroll. Opaque
 *  ground is mandatory — a transparent sticky cell has the rest of the row
 *  slide underneath it. The zebra tint is given up on this one column in
 *  exchange, which reads as a frozen rail rather than a broken stripe. */
export const STICKY_CELL = "sticky left-0 z-[1] border-r border-line bg-white";

/** The matching header cell. `.admin-th` is already `sticky top-0 z-10`; this
 *  adds the horizontal pin and outranks the body cells at the corner. */
export const STICKY_HEAD = "sticky left-0 z-20 border-r border-line";

/* =========================================================================
   EMPTY STATES
   An empty screen is a screen that failed to explain itself: name what is
   missing, say what fills it, and offer the action that resolves it.
   ====================================================================== */

export function EmptyState({
  icon = "📋",
  title,
  text,
  action,
}: {
  icon?: string;
  title: string;
  text?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="empty-state">
      <span className="empty-state-icon" aria-hidden>
        {icon}
      </span>
      <p className="empty-state-title">{title}</p>
      {text && <p className="empty-state-text">{text}</p>}
      {action}
    </div>
  );
}

export function EmptyRow({
  colSpan,
  label = "データがありません",
  icon,
  hint,
  action,
}: {
  colSpan: number;
  label?: string;
  icon?: string;
  hint?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    // Zebra tint and row hover would make the empty state look like a record.
    <tr className="bg-transparent hover:bg-transparent">
      <td colSpan={colSpan} className="p-0">
        <EmptyState icon={icon} title={label} text={hint} action={action} />
      </td>
    </tr>
  );
}

/* =========================================================================
   BADGES / SEGMENTED CONTROLS
   ====================================================================== */

export function Badge({ tone, children }: { tone: string; children: React.ReactNode }) {
  // Semantic tone name → system classes.
  if (isTone(tone)) {
    return (
      <span className={`chip border px-2 py-0.5 text-xs ${TONE_CHIP[tone]}`}>{children}</span>
    );
  }

  // Otherwise it is a data colour (a crop, a task type).
  const rgb = parseHex(tone);
  if (!rgb) return <span className={`chip border px-2 py-0.5 text-xs ${TONE_CHIP.neutral}`}>{children}</span>;

  return (
    <span
      className="chip border px-2 py-0.5 text-xs"
      style={{
        background: mix(rgb, WHITE, 0.88),
        borderColor: mix(rgb, WHITE, 0.62),
        color: mix(rgb, INK, 0.45),
      }}
    >
      <span
        aria-hidden
        className="h-1.5 w-1.5 shrink-0 rounded-full"
        style={{ background: mix(rgb, INK, 0.12) }}
      />
      {children}
    </span>
  );
}

/** Filter pills. Shared as a class function because the QR page needs plain
 *  `<a>` (a full navigation, so the print view starts from a clean document).
 *
 *  `shrink-0 whitespace-nowrap` is load-bearing, not tidiness: without it a
 *  flex row of seven pills squeezes each to ~40px and every Japanese label
 *  wraps to one character per line — 「すべて」 reading top to bottom like a
 *  signboard. A pill is as wide as its label or the group scrolls. */
export function segClass(active: boolean): string {
  return `inline-flex min-h-9 shrink-0 items-center justify-center whitespace-nowrap rounded-lg px-3 text-sm font-bold transition duration-150 ease-out pointer-coarse:min-h-11 ${
    active
      ? "bg-brand-600 text-white shadow-raised"
      : "text-muted hover:bg-earth-100 hover:text-ink"
  }`;
}

/** Scrolls rather than shrinks: a data-driven pill list (blocks, crops) can
 *  grow past any phone's width, and squeezing is never the right answer. */
export function SegGroup({ children }: { children: React.ReactNode }) {
  return (
    <div className="no-scrollbar inline-flex max-w-full gap-1 overflow-x-auto overscroll-x-contain rounded-xl border border-line bg-white p-1 shadow-raised">
      {children}
    </div>
  );
}

export function SegLink({
  href,
  active,
  children,
}: {
  href: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link href={href} aria-current={active ? "page" : undefined} className={segClass(active)}>
      {children}
    </Link>
  );
}

/* =========================================================================
   FORM FIELD CLASSES
   Shared so the two client-side forms cannot drift apart. Deliberately NOT the
   .input-field / .label-field pair: those are 64px+ field-app controls, absurd
   behind a mouse. No `outline-none` here — the global :focus-visible ring is
   the console's keyboard affordance and must survive.
   ====================================================================== */

export const FIELD_LABEL = "mb-2 block text-xs font-bold uppercase tracking-wide text-muted";

/* `min-h-9` is the mouse size and stays. The coarse-pointer bump is additive:
   the same console is opened on an iPad in the packing shed, and 36px is under
   any thumb floor. Placeholders are text, so they take text-muted (6.45:1) —
   text-faint is 3.06:1 and the inventory count field uses "—" as content. */
export const FIELD_CONTROL =
  "w-full min-h-9 pointer-coarse:min-h-11 rounded-input border border-line-strong bg-white px-3 py-2 text-sm font-semibold text-ink transition duration-150 ease-out placeholder:font-normal placeholder:text-muted hover:border-earth-400 focus:border-brand-600 aria-[invalid=true]:border-berry-500 aria-[invalid=true]:bg-berry-50";

/**
 * Console link.
 *
 * `.link` in globals.css is bold + brand green + hover:underline, which means
 * on a touch device — where there is no hover — the underline never arrives
 * and the link is distinguished by colour alone. On coarse pointers it is
 * underlined unconditionally.
 */
export const LINK = "link pointer-coarse:underline";

/** A link inside a dense table row. globals.css's coarse-pointer block
 *  deliberately leaves `.link` alone — an inline link must not become a flex
 *  box mid-sentence — and defers row-link sizing to this constant by name. The
 *  anchor is 19px tall on its own, which is a mis-tap generator in a zebra
 *  list; the negative margin buys a 44px target on touch without changing the
 *  row's height on a desktop. */
export const LINK_ROW =
  "link pointer-coarse:underline inline-flex items-center pointer-coarse:min-h-11 pointer-coarse:-my-2";

export const FIELD_HINT = "mt-1 block text-xs text-muted";

/** "必須" marker — a word, not a red asterisk nobody can read at 12px. */
export function Required() {
  return <span className="ml-1 font-bold text-berry-600">必須</span>;
}

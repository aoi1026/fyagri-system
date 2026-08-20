/**
 * Route-level loading shapes.
 *
 * Every console page is `force-dynamic` and queries Postgres on each request,
 * so a navigation shows nothing until the query lands. These skeletons mirror
 * the shape of what is coming — header, tile row, table — so the layout does
 * not jump when it arrives.
 *
 * Pulse, never a shimmer sweep: a highlight travelling across a farm dashboard
 * reads as a value updating, and a manager will wait for it to settle.
 */

export function HeaderSkeleton({ withFilter = true }: { withFilter?: boolean }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="flex flex-col gap-2">
        <span className="skeleton h-7 w-56" />
        <span className="skeleton-line w-40" />
      </div>
      {withFilter && <span className="skeleton h-10 w-52 rounded-xl" />}
    </div>
  );
}

/**
 * A stat row's shape.
 *
 * `grid` and `leadSpan` are passed in rather than fixed here because the row's
 * column count is what makes its spans close: a five-tile row (six spans) and a
 * four-tile row (five spans) need different ladders, and a skeleton that
 * disagrees with the page it is standing in for makes the layout jump at the
 * exact moment the data lands.
 */
export function TilesSkeleton({
  count = 4,
  lead = true,
  grid = "grid-cols-2 md:grid-cols-4 lg:grid-cols-5",
  leadSpan = "md:col-span-1 lg:col-span-2",
}: {
  count?: number;
  lead?: boolean;
  grid?: string;
  leadSpan?: string;
}) {
  return (
    <div className={`grid gap-4 ${grid}`}>
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className={`admin-card flex flex-col gap-2 ${lead && i === 0 ? `${leadSpan} p-6` : "p-4"}`}
        >
          <span className="skeleton-line w-24" />
          <span className={`skeleton ${lead && i === 0 ? "h-10 w-36" : "h-8 w-28"}`} />
          <span className="skeleton-line w-32" />
        </div>
      ))}
    </div>
  );
}

export function TableSkeleton({ rows = 8, cols = 6 }: { rows?: number; cols?: number }) {
  return (
    <section className="admin-card overflow-hidden">
      <div className="section-header">
        <span className="skeleton h-5 w-32" />
      </div>
      <div className="flex flex-col">
        <div className="flex gap-4 border-b border-line bg-canvas px-4 py-3">
          {Array.from({ length: cols }).map((_, i) => (
            <span key={i} className="skeleton-line h-3 flex-1" />
          ))}
        </div>
        {Array.from({ length: rows }).map((_, r) => (
          <div key={r} className="flex gap-4 border-t border-line/70 px-4 py-3">
            {Array.from({ length: cols }).map((_, c) => (
              <span key={c} className="skeleton-line flex-1" />
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}

export function ListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <section className="admin-card overflow-hidden">
      <div className="section-header">
        <span className="skeleton h-5 w-28" />
      </div>
      <div className="flex flex-col">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="flex items-center gap-4 border-t border-line/70 px-4 py-3">
            <span className="skeleton h-9 w-9 rounded-lg" />
            <span className="flex flex-1 flex-col gap-2">
              <span className="skeleton-line w-1/3" />
              <span className="skeleton-line w-2/3" />
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

/** The default console page shape: header, tiles, one table. */
export function PageSkeleton({
  tiles = 4,
  rows = 8,
  cols = 6,
  withFilter = true,
  grid,
  leadSpan,
}: {
  tiles?: number;
  rows?: number;
  cols?: number;
  withFilter?: boolean;
  grid?: string;
  leadSpan?: string;
}) {
  return (
    <div className="flex flex-col gap-section" aria-busy="true" aria-live="polite">
      <span className="sr-only">読み込み中</span>
      <HeaderSkeleton withFilter={withFilter} />
      <TilesSkeleton count={tiles} grid={grid} leadSpan={leadSpan} />
      <TableSkeleton rows={rows} cols={cols} />
    </div>
  );
}

/**
 * The crop's colour, used as a wayfinding signal rather than as text colour.
 *
 * Crop colours come from the database and are chosen by a manager for their
 * meaning on a printed label, not for their contrast ratio — #16a34a on white
 * is only 3.1:1, which is unreadable at 14px in sunlight. So the colour is
 * carried by a solid dot and a 12%-tint ground while the crop name itself stays
 * ink (or white on a dark hero). The signal survives; the legibility survives.
 *
 * The root is NOT `shrink-0`. It used to be, which meant that on a 320px row the
 * flexbox shrank the house code — the only element that says which greenhouse
 * this is, and the thing the worker is about to start a timed session against —
 * down to "C.." while this decorative chip kept its full width. Under pressure
 * the crop tag is what gives way: its dot keeps the wayfinding signal, the inner
 * `truncate` handles the name, and the crop colour is also already carried by
 * the rail down the left edge of the row. `min-w-0` is what lets that truncate
 * actually engage inside a flex item.
 */
export function CropTag({
  name,
  color,
  onDark = false,
  className = "",
}: {
  name: string;
  color: string;
  onDark?: boolean;
  className?: string;
}) {
  return (
    <span
      className={`chip min-w-0 ${onDark ? "bg-white/15 text-white" : "text-ink"} ${className}`}
      style={onDark ? undefined : { background: `${color}1f` }}
    >
      <span
        aria-hidden
        className="h-2.5 w-2.5 shrink-0 rounded-full"
        style={{ background: color }}
      />
      <span className="truncate">{name}</span>
    </span>
  );
}

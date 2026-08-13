import Image from "next/image";

/**
 * The FY agri mark.
 *
 * Served as a transparent PNG so it sits correctly on the white admin header,
 * the login screen's brand wash, and any future surface — the centre star is
 * negative space, so a version with a baked-in white plate would show a white
 * box the moment the backdrop stopped being white.
 *
 * `next/image` is given an explicit size and `priority` on the two places this
 * appears, because both are above the fold and a late-loading logo is the kind
 * of layout shift people notice on a login screen.
 */
export function BrandMark({
  size = 28,
  className,
  priority = false,
}: {
  size?: number;
  className?: string;
  priority?: boolean;
}) {
  return (
    <Image
      src="/logo.png"
      alt=""
      aria-hidden
      width={size}
      height={size}
      priority={priority}
      className={className}
      // The master is 128px; asking Next to re-encode a tiny already-optimised
      // PNG costs more than it saves.
      unoptimized
    />
  );
}

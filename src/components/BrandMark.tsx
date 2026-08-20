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
 *
 * It is NOT `unoptimized`. The file in public/ is a 128px truecolor PNG (~16KB)
 * for a mark that is six flat colours; it is displayed at 28px in the admin
 * header and 52px on the login screen, where `priority` puts it on the critical
 * path of the first paint a worker's phone ever does. Letting next/image resize
 * and re-encode it turns that into a 2.9KB WebP at 1x and 7.5KB at 2x, instead
 * of the same 16KB at every density.
 *
 * Quality is left at the project default rather than raised for the hard edges
 * of a flat mark: from Next 16 a per-image `quality` has to be declared in
 * next.config.ts as well, and one prop here is not worth an entry in a file
 * every surface shares. Re-encoding public/logo.png itself as an indexed-palette
 * PNG (or an SVG — it is flat geometry) would shrink both ends further.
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
    />
  );
}

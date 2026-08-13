import { HeaderSkeleton, TilesSkeleton, ListSkeleton } from "@/components/admin/Skeletons";

/** The karte's timeline is the slow part (five queries merged), so its rows are
 *  the shape held open while it loads. */
export default function Loading() {
  return (
    <div className="flex flex-col gap-section" aria-busy="true" aria-live="polite">
      <span className="sr-only">読み込み中</span>
      <HeaderSkeleton withFilter={false} />
      <TilesSkeleton count={5} />
      <ListSkeleton rows={8} />
    </div>
  );
}

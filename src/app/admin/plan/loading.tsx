import { HeaderSkeleton, TilesSkeleton, TableSkeleton, ListSkeleton } from "@/components/admin/Skeletons";

/** Plan keeps its sidebar column while loading, so the layout does not jump
 *  sideways when the assignment form lands. */
export default function Loading() {
  return (
    <div className="flex flex-col gap-section" aria-busy="true" aria-live="polite">
      <span className="sr-only">読み込み中</span>
      <HeaderSkeleton />
      <TilesSkeleton count={4} />
      <div className="grid items-start gap-block xl:grid-cols-[1fr_360px]">
        <TableSkeleton rows={8} cols={7} />
        <ListSkeleton rows={4} />
      </div>
    </div>
  );
}

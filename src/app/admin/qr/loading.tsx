import { HeaderSkeleton } from "@/components/admin/Skeletons";

/** Label sheet: every QR is rendered to SVG on the server, so this one really
 *  does take a moment on a large farm. */
export default function Loading() {
  return (
    <div className="flex flex-col gap-section" aria-busy="true" aria-live="polite">
      <span className="sr-only">読み込み中</span>
      <HeaderSkeleton />
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 2xl:grid-cols-8">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="flex flex-col items-center gap-2 rounded-card border border-line bg-white p-4">
            <span className="skeleton h-36 w-36" />
            <span className="skeleton h-7 w-24" />
            <span className="skeleton-line w-16" />
          </div>
        ))}
      </div>
    </div>
  );
}

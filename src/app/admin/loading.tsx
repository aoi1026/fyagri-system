import { PageSkeleton } from "@/components/admin/Skeletons";

/**
 * Default streaming fallback for the whole console. Every page here is
 * `force-dynamic`, so a navigation waits on Postgres; this holds the page's
 * shape (header → tile row → table) instead of leaving the manager on the
 * previous screen wondering whether the click registered.
 */
export default function Loading() {
  return (
    <PageSkeleton
      tiles={5}
      rows={8}
      cols={6}
      // Matches the dashboard's six-span row, so nothing shifts on arrival.
      grid="grid-cols-2 md:grid-cols-3 xl:grid-cols-6"
      leadSpan="col-span-2"
    />
  );
}

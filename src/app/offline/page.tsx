export const dynamic = "force-static";

/** Served by the service worker when a cold navigation happens with no network. */
export default function OfflinePage() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 p-8 text-center">
      <div className="text-7xl">📴</div>
      <h1 className="text-2xl font-bold">オフラインです</h1>
      <p className="text-muted">
        電波のある場所に移動してください。
        <br />
        入力したデータは端末に保存されています。
      </p>
      <p className="text-sm text-muted">
        Offline — your saved records are safe on this device and will send automatically.
      </p>
    </main>
  );
}

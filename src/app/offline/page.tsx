export const dynamic = "force-static";

/** Served by the service worker when a cold navigation happens with no network. */
export default function OfflinePage() {
  return (
    /* Padding and gaps shrink on a small phone, and the copy is held to a
       readable measure instead of stretching across a tablet. The Japanese
       lines get auto-phrase so they break between phrases rather than
       mid-word — the <br> is the intended break, not the only one. */
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 px-6 py-8 text-center sm:gap-6 sm:p-8">
      <div className="text-6xl sm:text-7xl">📴</div>
      <h1 className="text-2xl font-bold">オフラインです</h1>
      <p className="max-w-sm text-muted [word-break:auto-phrase]">
        電波のある場所に移動してください。
        <br />
        入力したデータは端末に保存されています。
      </p>
      <p className="max-w-sm text-sm text-muted">
        Offline — your saved records are safe on this device and will send automatically.
      </p>
    </main>
  );
}

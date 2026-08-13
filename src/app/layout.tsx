import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "FY agri 農場管理",
  description: "ハウス × 栽培ロット × 作業 × 作業者 の農場データ基盤",
  manifest: "/manifest.json",
  // iOS ignores the web manifest's icons entirely and looks for
  // apple-touch-icon, so an installed home-screen shortcut on an iPhone would
  // otherwise fall back to a screenshot of the page.
  icons: {
    // The .ico carries 16-256px so Windows and older browsers pick their own
    // size; the explicit PNGs are what modern browsers and Android actually use.
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/favicon-16.png", sizes: "16x16", type: "image/png" },
      { url: "/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  appleWebApp: { capable: true, statusBarStyle: "default", title: "FY agri" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  // Matches --color-brand-700: the PWA status bar reads as one surface with the
  // app header instead of a strip of a different green.
  themeColor: "#146c39",
  width: "device-width",
  initialScale: 1,
  // Zoom stays enabled: pinch-to-zoom is a genuine accessibility aid for older
  // workers, and locking it out to make the layout tidier is not a trade we make.
  maximumScale: 5,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ja">
      {/* Colours and the Japanese type defaults live in globals.css; these are
          only the two things that must be on the element itself. */}
      <body className="min-h-dvh bg-canvas font-sans text-ink antialiased">{children}</body>
    </html>
  );
}

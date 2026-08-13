import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "FY agri 農場管理",
  description: "ハウス × 栽培ロット × 作業 × 作業者 の農場データ基盤",
  manifest: "/manifest.json",
  appleWebApp: { capable: true, statusBarStyle: "default", title: "FY agri" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#15803d",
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
      <body className="min-h-dvh antialiased">{children}</body>
    </html>
  );
}

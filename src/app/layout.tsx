import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import type { Lang } from "@prisma/client";
import { SESSION_COOKIE, verifySession } from "@/lib/session";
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
    //
    // The .ico is declared WITHOUT `sizes: "any"`. That keyword means "this file
    // is scalable, prefer it" — a convention that exists for SVG favicons — and
    // it made Chrome download all 79.6 KB of the six-image .ico to draw a 16px
    // tab icon in preference to the 900-byte PNG sitting beside it. Without it
    // the browser picks by declared size.
    icon: [
      { url: "/favicon.ico", sizes: "16x16 32x32 48x48", type: "image/x-icon" },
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

/**
 * Prisma's Lang enum → BCP 47. The document language has to be the real one:
 * 26 of the 60 workers read the app in Vietnamese or Indonesian, and a screen
 * reader (or Android TalkBack, or a browser's read-aloud) inside a document
 * declared `lang="ja"` pronounces "Quét mã QR để bắt đầu" with a Japanese
 * synthesizer — unintelligible to exactly the audience the brief singles out.
 * WCAG 3.1.1. It also decides whether the Japanese typesetting rules in
 * globals.css (line-break: strict, word-break: auto-phrase) apply at all.
 */
const HTML_LANG: Record<Lang, string> = {
  JA: "ja",
  EN: "en",
  VI: "vi",
  ID: "id",
  ZH: "zh-Hans",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Read straight from the cookie with the edge-safe verifier rather than
  // `getSession()`, so the root layout does not pull Prisma and bcrypt into
  // every route's server bundle. Before login there is no session and no chosen
  // language yet, so Japanese is the ground state; the login screen's own
  // language picker changes only its own copy, which stays legible either way.
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const session = await verifySession(token);
  const lang = HTML_LANG[session?.lang ?? "JA"] ?? "ja";

  return (
    <html lang={lang}>
      {/* Colours and the Japanese type defaults live in globals.css; these are
          only the things that must be on the element itself.

          `px-cutout` keeps every descendant out of the display cutout: the page
          is `viewport-fit: cover`, so in landscape on a notched iPhone the
          header text and the first tab of the tab bar would otherwise sit under
          the notch. It carries no floor, so nothing moves on a device without
          insets and full-bleed chrome still reaches the screen edge. */}
      <body className="px-cutout min-h-dvh bg-canvas font-sans text-ink antialiased">
        {children}
      </body>
    </html>
  );
}

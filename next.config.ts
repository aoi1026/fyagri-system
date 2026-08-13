import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Photos are uploaded from the field and served back through our own route
  // handler, so remote patterns stay closed by default.
  images: { remotePatterns: [] },
  experimental: {
    // Field devices are old and slow; keep the client bundle lean.
    optimizePackageImports: ["recharts", "date-fns"],
  },
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
    ];
  },
};

export default nextConfig;

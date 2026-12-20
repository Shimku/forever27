import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@luxorai/sandbox", "playwright-core", "better-sqlite3", "postgres"],
  outputFileTracingIncludes: {
    "/api/place": ["./lib/verify/**/*"],
    "/api/grid": ["./lib/verify/**/*"],
  },
  eslint: { ignoreDuringBuilds: true },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "Content-Security-Policy",
            value:
              "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https://app.merryshipmas.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' https://app.merryshipmas.com; frame-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'",
          },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Content-Type-Options", value: "nosniff" },
        ],
      },
    ];
  },
};

export default nextConfig;

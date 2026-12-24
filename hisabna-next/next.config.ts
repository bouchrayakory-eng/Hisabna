import type { NextConfig } from "next";

const config: NextConfig = {
  reactStrictMode: true,
  async redirects() {
    // Locale por defecto. Sustituir por proxy.ts si se quiere detección por Accept-Language.
    return [{ source: "/", destination: "/es/accounts", permanent: false }];
  },
  async headers() {
    return [
      {
        // El SW nunca debe quedar en el HTTP cache para que las actualizaciones lleguen.
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
    ];
  },
};

export default config;

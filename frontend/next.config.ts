import type { NextConfig } from "next";

// Le navigateur n'appelle jamais le backend directement : /api/* est relayé par Next
// (même domaine -> cookie de session « premier parti », pas de CORS, vidéos servies avec Range).
const BACKEND_URL = (process.env.BACKEND_URL ?? "http://localhost:8001").replace(/\/$/, "");

const nextConfig: NextConfig = {
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${BACKEND_URL}/api/:path*` }];
  },
};

export default nextConfig;

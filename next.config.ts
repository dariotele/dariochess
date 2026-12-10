import type { NextConfig } from "next";

const immutable = [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      // Engine + piece assets never change at a given path -> cache aggressively.
      { source: "/stockfish/:path*", headers: immutable },
      { source: "/pieces/:path*", headers: immutable },
    ];
  },
};

export default nextConfig;

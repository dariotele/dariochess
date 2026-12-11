import { copyFileSync, existsSync, mkdirSync, statSync } from "node:fs";
import path from "node:path";
import type { NextConfig } from "next";

/**
 * Stockfish.js derives the WASM URL from its own script URL
 *   /stockfish/stockfish-19-lite-single.js  ->  /stockfish/stockfish-19-lite-single.wasm
 * so BOTH files must exist in /public/stockfish at build time. The .wasm used to be missing from git,
 * which caused "WASM streaming failed: Error: HTTP 404" on Railway.
 *
 * This guard runs whenever Next loads its config (`next build`, `next dev`, `next start`):
 * it (re)creates any missing engine file from the `stockfish` npm dependency and fails the build loudly
 * if the engine cannot be found anywhere, instead of deploying a site whose engine 404s.
 */
const ENGINE_FILES = ["stockfish-19-lite-single.js", "stockfish-19-lite-single.wasm"];

function ensureStockfishAssets() {
  const root = process.cwd();
  const dst = path.join(root, "public", "stockfish");
  const src = path.join(root, "node_modules", "stockfish", "bin");
  mkdirSync(dst, { recursive: true });
  for (const f of ENGINE_FILES) {
    const target = path.join(dst, f);
    const ok = existsSync(target) && statSync(target).size > 1000;
    if (ok) continue;
    const from = path.join(src, f);
    if (!existsSync(from)) {
      throw new Error(
        `[stockfish] public/stockfish/${f} is missing and node_modules/stockfish/bin/${f} was not found. ` +
          `Run "npm install" (the "stockfish" package must be installed) or commit the file.`,
      );
    }
    copyFileSync(from, target);
    console.log(`[stockfish] copied ${f} -> public/stockfish/`);
  }
}

ensureStockfishAssets();

const immutable = [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      // Engine + piece assets never change at a given path (the engine file name embeds its version) -> cache aggressively.
      { source: "/stockfish/:path*", headers: immutable },
      // Explicit MIME type so WebAssembly.instantiateStreaming() always accepts the file.
      { source: "/stockfish/stockfish-19-lite-single.wasm", headers: [{ key: "Content-Type", value: "application/wasm" }] },
      { source: "/pieces/:path*", headers: immutable },
    ];
  },
};

export default nextConfig;

import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { getSecurityHeaders } from "./lib/security-headers.ts";
import { pdfAssets } from "./lib/build/pdf-assets.ts";

const apiProxy = {
  "/api": {
    target: process.env.API_PROXY_TARGET || "http://127.0.0.1:4000",
    changeOrigin: false,
  },
};

// Force fresh preview HTML headers: Vite's 304 path skips preview.headers.
// Hashed assets keep Vite's normal caching; API responses retain backend headers.
const previewDocuments: Plugin = {
  name: "preview-documents",
  configurePreviewServer(server) {
    server.middlewares.use((req, res, next) => {
      const pathname = new URL(req.url || "/", "http://localhost").pathname;
      if (
        (req.method === "GET" || req.method === "HEAD") &&
        !/^\/api(?:\/|$)/.test(pathname) &&
        (req.headers.accept || "").includes("text/html")
      ) {
        delete req.headers["if-none-match"];
        delete req.headers["if-modified-since"];
      }
      next();
    });
  },
};

export default defineConfig({
  plugins: [react(), previewDocuments, pdfAssets()],
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
  // Existing public keys continue to work during migration. Never expose server prefixes.
  envPrefix: ["VITE_", "NEXT_PUBLIC_"],
  server: {
    host: "localhost",
    port: 3000,
    strictPort: true,
    proxy: apiProxy,
  },
  preview: {
    host: "localhost",
    port: 3000,
    strictPort: true,
    proxy: apiProxy,
    headers: Object.fromEntries(
      getSecurityHeaders(true, { localPreview: true }).map((h) => [h.key, h.value]),
    ),
  },
  build: { outDir: "dist", sourcemap: false },
});

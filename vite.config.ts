// Vite, plus /api/* served by the same handler server.js uses, so `npm run dev` is the real thing.
// The API is imported only when the dev server starts: `vite build` (the Render static site) must never load
// Relate's native library, which that build machine can't run.
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const api: Plugin = {
  name: "api",
  async configureServer(server) {
    const { handle } = await import("./server/api.js");
    const { runWeb } = await import("./server/node.js");
    const { mcp } = await import("./server/mcp.js");
    // Connect strips the mount path, so mount at the root and pick /api/ and /mcp here.
    server.middlewares.use((req, res, next) =>
      req.url?.startsWith("/api/") ? void runWeb(handle, req, res) : req.url === "/mcp" ? void runWeb((r: Request) => mcp.fetch(r), req, res) : next());
  },
};

export default defineConfig({ plugins: [react(), api] });

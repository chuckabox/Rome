// Vite, plus /api/* served by the same handler server.js uses, so `npm run dev` is the real thing.
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { handle } from "./server/api.js";
import { runWeb } from "./server/node.js";

const api: Plugin = {
  name: "api",
  configureServer(server) {
    // Connect strips the mount path, so mount at the root and pick /api/ here.
    server.middlewares.use((req, res, next) => (req.url?.startsWith("/api/") ? void runWeb(handle, req, res) : next()));
  },
};

export default defineConfig({ plugins: [react(), api] });

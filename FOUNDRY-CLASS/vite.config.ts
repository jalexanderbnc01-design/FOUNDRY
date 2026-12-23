import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";

// CONNECT-01: same-origin proxy to the Slate host education context API.
// Keeps academic/context traffic off CORS and avoids exposing it on a
// wildcard route — only /slate-api/* is forwarded to http://127.0.0.1:3002.
const slateApiProxy = {
  "/slate-api": {
    target: "http://127.0.0.1:3002",
    changeOrigin: true,
    rewrite: (p: string) => p.replace(/^\/slate-api/, ""),
  },
};

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
    proxy: slateApiProxy,
    hmr: {
      overlay: false,
    },
  },
  preview: {
    proxy: slateApiProxy,
  },
  // Lovable's tagger is authoring-only; the application does not need it to run.
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      // Shared engine modules from FOUNDRY-NOTEBOOK — no logic duplication.
      "@shared-engines": path.resolve(__dirname, "../FOUNDRY-NOTEBOOK/src/lib"),
    },
  },
}));

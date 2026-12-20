import "dotenv/config";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const additionalHosts = (process.env.CREVID_ALLOWED_HOSTS || "")
  .split(",")
  .map((host) => host.trim())
  .filter(Boolean);

export default defineConfig({
  plugins: [react()],
  server: {
    host: process.env.HOST || "0.0.0.0",
    port: 5173,
    strictPort: true,
    allowedHosts: [".e2b.app", ...additionalHosts],
    proxy: {
      "/api": {
        target: "http://127.0.0.1:3001",
        changeOrigin: false,
      },
    },
  },
  build: {
    outDir: "dist",
    sourcemap: true,
  },
});

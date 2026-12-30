import { defineConfig } from "vite";

const shared = {
  proxy: { "/api": "http://localhost:3000" },
  allowedHosts: [".devtunnels.ms"]
};

export default defineConfig({
  server: shared,   // npm run dev
  preview: shared   // npm run preview
});
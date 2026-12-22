import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

// https://vite.dev/config/
export default defineConfig({
  base: "./", // GitHub Pages のサブパス配信でも動くよう相対パス
  server: { allowedHosts: true },
  preview: { allowedHosts: true },
  plugins: [viteSingleFile()],
  build: {
    chunkSizeWarningLimit: 4000,
  },
});

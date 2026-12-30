import { defineConfig } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { nitro } from "nitro/vite";

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  server: {
    host: "0.0.0.0",
    port: 3000,
    watch: {
      ignored: ["**/src-tauri/target/**"],
    },
  },
  plugins: [
    tailwindcss(),
    tanstackStart({
      server: { entry: "server" },
      spa: { enabled: true },
      router: { codeSplittingOptions: { defaultBehavior: [] } },
    }),
    nitro({
      preset: "node-server",
    }),
    viteReact(),
  ],
});
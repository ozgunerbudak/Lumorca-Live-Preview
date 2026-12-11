import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [
    react(),
    {
      name: "lumorca-sample-bridge",
      apply: "serve",
      transformIndexHtml: {
        order: "post",
        handler: () => [
          {
            tag: "script",
            attrs: { src: "/lumorca-bridge.js", defer: true },
            injectTo: "head-prepend",
          },
        ],
      },
    },
  ],
});

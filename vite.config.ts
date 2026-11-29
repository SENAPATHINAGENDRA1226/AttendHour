/// <reference types="vitest" />
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const targetUrl = env.VITE_API_BASE_URL || "https://hourlogix-backend.onrender.com";

  return {
    plugins: [
      react(),
      VitePWA({
        registerType: "autoUpdate",
        includeAssets: ["icons/Attend Final logo.png"],
        manifest: {
          name: "AttendHour - Department Attendance",
          short_name: "AttendHour",
          description: "Faculty attendance register — digital replacement for paper register.",
          theme_color: "#1b2a4a",
          background_color: "#f6f4ee",
          display: "standalone",
          start_url: "/",
          icons: [
            { src: "/icons/Attend Final logo.png", sizes: "192x192 512x512", type: "image/png" }
          ]
        },
        workbox: {
          skipWaiting: true,
          clientsClaim: true,
          globPatterns: ["**/*.{js,css,html,ico,png,svg,woff2}"],
          navigateFallback: "/index.html",
          runtimeCaching: [
            {
              urlPattern: ({ url }) => url.pathname.startsWith("/api"),
              handler: "NetworkFirst",
              options: { cacheName: "api-cache", networkTimeoutSeconds: 5 }
            }
          ]
        }
      })
    ],
    test: {
      globals: true,
      environment: "jsdom",
      setupFiles: "./src/test/setup.ts",
    },
    server: {
      proxy: {
        "/api": {
          target: targetUrl,
          changeOrigin: true,
          secure: false,
          rewrite: (path) => path.replace(/^\/api/, "")
        }
      }
    }
  };
});


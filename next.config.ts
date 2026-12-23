import type { NextConfig } from "next";
import withPWA from "@ducanh2912/next-pwa";

const isDev = process.env.NODE_ENV === "development";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // 静态导出：构建产物输出到 out/，可直接部署到 Cloudflare Pages 等纯静态托管
  output: "export",
  // 静态导出不支持 next/image 内置图片优化服务，直接输出原始图片
  images: { unoptimized: true },
};

const pwa = withPWA({
  dest: "public",
  disable: isDev,
  register: true,
  sw: "sw.js",
  extendDefaultRuntimeCaching: true,
  workboxOptions: {
    skipWaiting: false,
    runtimeCaching: [
      {
        // Questions JSON: prefer network for freshness, fallback to cache when offline
        urlPattern: /\/questions\/.*\.json$/,
        handler: "NetworkFirst",
        options: {
          cacheName: "questions-json",
          expiration: {
            maxEntries: 10,
            maxAgeSeconds: 7 * 24 * 60 * 60, // 7 days
          },
        },
      },
      {
        // Question images: prefer cache but revalidate in background to get new images after updates
        urlPattern: /\/questions\/images\/.*\.(?:png|jpg|jpeg|gif|webp|svg)$/,
        handler: "StaleWhileRevalidate",
        options: {
          cacheName: "question-images",
          expiration: {
            maxEntries: 300,
            maxAgeSeconds: 30 * 24 * 60 * 60, // 30 days
          },
        },
      },
    ],
  },
});

const config: NextConfig = isDev ? nextConfig : pwa(nextConfig);

export default config;

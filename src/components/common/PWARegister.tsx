"use client";

import { useEffect } from "react";

/**
 * 在生产环境注册 Service Worker（静态导出模式下 next-pwa 的 register 选项
 * 不会向导出的 HTML 注入注册脚本，因此这里显式注册）。
 * 开发模式（next dev）下 sw.js 不参与构建，跳过注册避免缓存脏数据。
 */
export function PWARegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
    const register = () => {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // sw.js 不可用时静默失败，应用仍按普通网页工作
      });
    };
    if (document.readyState === "complete") {
      register();
    } else {
      window.addEventListener("load", register, { once: true });
    }
  }, []);
  return null;
}

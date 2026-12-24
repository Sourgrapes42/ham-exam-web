"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { flushNow, installStorageSyncHook } from "@/lib/cloud-sync";

/**
 * 云端同步：
 *  - 安装 Storage 写拦截（同步键自动推送到 D1）
 *  - 页面隐藏/关闭时立即冲刷队列
 *  - 云端数据覆盖本地时提示刷新页面
 */
export function CloudSync() {
  const [showRefresh, setShowRefresh] = useState(false);

  useEffect(() => {
    installStorageSyncHook();

    const onOverwritten = () => setShowRefresh(true);
    const onVisibility = () => {
      if (document.visibilityState === "hidden") void flushNow(true);
    };
    const onPageHide = () => void flushNow(true);

    window.addEventListener("cloudsync:overwritten", onOverwritten);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      window.removeEventListener("cloudsync:overwritten", onOverwritten);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, []);

  if (!showRefresh) return null;
  return (
    <div className="fixed bottom-20 left-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 rounded-lg border bg-background/95 p-3 shadow-lg backdrop-blur supports-[backdrop-filter]:bg-background/80 sm:bottom-6">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">已从云端恢复你的最新进度，刷新页面加载。</p>
        <div className="flex shrink-0 items-center gap-2">
          <Button size="sm" variant="ghost" onClick={() => setShowRefresh(false)}>
            稍后
          </Button>
          <Button size="sm" onClick={() => window.location.reload()}>刷新</Button>
        </div>
      </div>
    </div>
  );
}

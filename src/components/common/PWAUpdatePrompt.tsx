"use client";

import { useEffect, useRef, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

/**
 * 检测到 waiting service worker 时提示用户更新。
 * 「立即更新」发送 SKIP_WAITING 消息后**不直接 reload**：等待新 SW
 * 真正接管页面（controllerchange 事件）再刷新。直接 reload 会打断
 * skipWaiting 流程，waiting 状态原样保留，提示会无限重现。
 */
export function PWAUpdatePrompt() {
  const [open, setOpen] = useState(false);
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);
  const updateRequestedRef = useRef(false);
  const reloadingRef = useRef(false);

  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;

    let removeVisibility: (() => void) | undefined;

    // 新 SW 调用 skipWaiting() + clientsClaim() 后触发 controllerchange：
    // 此时刷新才是安全的。仅在用户明确点击过「立即更新」时刷新，
    // 避免首次注册（controller 从无到有）误触发无限刷新。
    const onControllerChange = () => {
      if (!updateRequestedRef.current || reloadingRef.current) return;
      reloadingRef.current = true;
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);

    navigator.serviceWorker.ready
      .then((reg) => {
        // proactively check for update when page becomes visible
        const onVisibility = () => {
          if (document.visibilityState === "visible") {
            try {
              reg.update();
            } catch {}
          }
        };
        document.addEventListener("visibilitychange", onVisibility);
        removeVisibility = () => document.removeEventListener("visibilitychange", onVisibility);

        const onUpdate = () => {
          const installingWorker = reg.installing;
          if (installingWorker) {
            installingWorker.onstatechange = () => {
              if (installingWorker.state === "installed" && navigator.serviceWorker.controller) {
                setWaitingWorker(installingWorker);
                setOpen(true);
              }
            };
          }
        };

        // First time registration may have waiting worker
        if (reg.waiting) {
          setWaitingWorker(reg.waiting);
          setOpen(true);
        }

        reg.addEventListener("updatefound", onUpdate);
      })
      .catch(() => {});

    return () => {
      navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
      removeVisibility?.();
    };
  }, []);

  function reloadWithNewSW() {
    const worker = waitingWorker;
    if (!worker) return;
    // 标记用户已请求更新：controllerchange 后由监听器负责刷新
    updateRequestedRef.current = true;
    try {
      worker.postMessage({ type: "SKIP_WAITING" });
    } catch {}
    // 兜底：若 3 秒后仍未接管（消息异常丢失），退化为直接刷新
    window.setTimeout(() => {
      if (reloadingRef.current) return;
      reloadingRef.current = true;
      window.location.reload();
    }, 3000);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>发现新版本</DialogTitle>
          <DialogDescription>有可用更新，刷新以加载最新题库与功能。</DialogDescription>
        </DialogHeader>
        <div className="flex items-center gap-2 justify-end">
          <Button variant="outline" onClick={() => setOpen(false)}>稍后</Button>
          <Button onClick={reloadWithNewSW}>立即更新</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

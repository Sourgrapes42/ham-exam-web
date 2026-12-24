"use client";

import * as React from "react";

/** 滑动到头的轻量提示浮层 */
export function EdgeToast({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div className="pointer-events-none fixed left-1/2 top-16 z-50 -translate-x-1/2 animate-in fade-in slide-in-from-top-2 rounded-full border bg-background/95 px-4 py-1.5 text-xs shadow-lg backdrop-blur">
      {message}
    </div>
  );
}

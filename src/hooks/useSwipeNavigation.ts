import { useCallback, useEffect, useRef } from "react";

export type SwipeNavigationOptions = {
  /** 手指左滑 → 下一题 */
  onSwipeLeft: () => void;
  /** 手指右滑 → 上一题 */
  onSwipeRight: () => void;
  /** 运行时开关（false 时手势不触发） */
  enabled?: boolean;
  /** 触发切题的最小横向位移，默认 56px */
  threshold?: number;
  /** 横向位移需超过纵向位移的倍数，避免与纵向滚动冲突，默认 1.5 */
  horizontalDominance?: number;
  /** 命中这些元素（或其祖先）时忽略滑动，CSS 选择器 */
  ignoreSelector?: string;
};

const DEFAULT_IGNORE_SELECTOR = "input, textarea, select, [data-no-swipe]";

/**
 * 左右滑动切换题目的触摸手势。返回 ref callback，挂到页面主容器上：
 *
 *   const swipeRef = useSwipeNavigation({ onSwipeLeft: next, onSwipeRight: prev });
 *   <div ref={swipeRef}>...</div>
 *
 * 仅监听触摸事件（移动端），passive 监听不影响页面滚动；
 * 斜向滑动（纵向位移占比大）与输入元素内的滑动不会触发切题。
 */
export function useSwipeNavigation<T extends HTMLElement = HTMLDivElement>(
  options: SwipeNavigationOptions,
) {
  const optionsRef = useRef(options);
  useEffect(() => {
    optionsRef.current = options;
  });
  const cleanupRef = useRef<(() => void) | null>(null);

  const attach = useCallback((node: T | null) => {
    cleanupRef.current?.();
    cleanupRef.current = null;
    if (!node) return;

    let startX = 0;
    let startY = 0;
    let tracking = false;

    const shouldIgnore = (target: EventTarget | null): boolean => {
      const el = target as Element | null;
      if (!el || typeof el.closest !== "function") return true;
      return !!el.closest(optionsRef.current.ignoreSelector ?? DEFAULT_IGNORE_SELECTOR);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (optionsRef.current.enabled === false || e.touches.length !== 1 || shouldIgnore(e.target)) {
        tracking = false;
        return;
      }
      const touch = e.touches[0];
      startX = touch.clientX;
      startY = touch.clientY;
      tracking = true;
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (!tracking) return;
      tracking = false;
      if (optionsRef.current.enabled === false) return;
      const touch = e.changedTouches[0];
      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;
      const threshold = optionsRef.current.threshold ?? 56;
      const dominance = optionsRef.current.horizontalDominance ?? 1.5;
      if (Math.abs(dx) < threshold) return;
      if (Math.abs(dx) < Math.abs(dy) * dominance) return;
      if (dx < 0) optionsRef.current.onSwipeLeft();
      else optionsRef.current.onSwipeRight();
    };

    const onTouchCancel = () => {
      tracking = false;
    };

    node.addEventListener("touchstart", onTouchStart, { passive: true });
    node.addEventListener("touchend", onTouchEnd, { passive: true });
    node.addEventListener("touchcancel", onTouchCancel, { passive: true });
    cleanupRef.current = () => {
      node.removeEventListener("touchstart", onTouchStart);
      node.removeEventListener("touchend", onTouchEnd);
      node.removeEventListener("touchcancel", onTouchCancel);
    };
  }, []);

  return attach;
}

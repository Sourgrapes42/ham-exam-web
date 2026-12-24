"use client";

import * as React from "react";
import { AnimatePresence, motion, type Variants } from "motion/react";
import { cn } from "@/lib/utils";

type Direction = 1 | -1;

const variants: Variants = {
  enter: (dir: Direction) => ({
    x: dir === 1 ? "30%" : "-30%",
    opacity: 0.4,
    transition: { duration: 0.2, ease: "easeOut" },
  }),
  center: { x: "0%", opacity: 1 },
  exit: (dir: Direction) => ({
    x: dir === 1 ? "-26%" : "26%",
    opacity: 0,
    transition: { duration: 0.15, ease: "easeIn" },
  }),
};

type Props = {
  /** 当前题目下标（受控；变化触发进出卡动画） */
  index: number;
  /** 题目总数（用于边界判断） */
  totalCount: number;
  onPrev: () => void;
  onNext: () => void;
  /** 滑动到头被弹性挡住时回调（edge: "first"=已是第一题, "last"=已是最后一题） */
  onEdgeBlocked?: (edge: "first" | "last") => void;
  className?: string;
  children: React.ReactNode;
};

const THRESHOLD_PX = 72;
const FLING_VELOCITY = 600; // px/s，快滑判定

/**
 * 左右滑动切题容器（motion 驱动）：
 *  - 拖拽跟手；到题组两端有弹性阻尼（不产生页面横向滚动）
 *  - 松手超过阈值（或快滑）切换题目，旧卡滑出、新卡从对侧滑入
 *  - 外层 overflow-x-hidden，滑出部分不会撑出横向滚动条
 *  - drag="x" 自动 touch-action: pan-y，纵向滚动不受影响
 */
export function SwipeDeck({
  index,
  totalCount,
  onPrev,
  onNext,
  onEdgeBlocked,
  className,
  children,
}: Props) {
  const [direction, setDirection] = React.useState<Direction>(1);
  const canPrev = index > 0;
  const canNext = index < totalCount - 1;

  const go = (dir: Direction) => {
    setDirection(dir);
    if (dir === 1) onNext();
    else onPrev();
  };

  return (
    <div className={cn("overflow-x-hidden", className)}>
      <AnimatePresence initial={false} custom={direction} mode="wait">
        <motion.div
          className="space-y-4"
          key={index}
          custom={direction}
          variants={variants}
          initial="enter"
          animate="center"
          exit="exit"

          drag="x"
          dragDirectionLock
          dragConstraints={{ left: 0, right: 0 }}
          dragElastic={0.26}
          onDragEnd={(_, info) => {
            const flingLeft = info.offset.x < 0 && info.velocity.x < -FLING_VELOCITY;
            const flingRight = info.offset.x > 0 && info.velocity.x > FLING_VELOCITY;
            const pastThreshold = Math.abs(info.offset.x) > THRESHOLD_PX;
            if ((info.offset.x < -THRESHOLD_PX || flingLeft) && canNext) go(1);
            else if ((info.offset.x > THRESHOLD_PX || flingRight) && canPrev) go(-1);
            else if (pastThreshold || flingLeft) onEdgeBlocked?.("last");
            else if (pastThreshold || flingRight) onEdgeBlocked?.("first");
          }}
        >
          {children}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

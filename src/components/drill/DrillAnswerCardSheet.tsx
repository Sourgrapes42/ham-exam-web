"use client";

import * as React from "react";
import type { QuestionItem } from "@/types/question";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";
import type { DrillAnswersMap, DrillResultsMap } from "@/store/drill";

type AnswerCardFilter = "all" | "undone" | "wrong" | "favorite";

type Props = {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  /** 当前轮次题目集合 */
  questions: QuestionItem[];
  currentIndex: number;
  answers: DrillAnswersMap;
  results: DrillResultsMap;
  favorites: Set<string>;
  onJumpTo: (index: number) => void;
  /** 题目 key 计算函数（与判题/错题本一致） */
  keyOf: (q: QuestionItem) => string;
};

export function DrillAnswerCardSheet({
  open,
  onOpenChange,
  questions,
  currentIndex,
  answers,
  results,
  favorites,
  onJumpTo,
  keyOf,
}: Props) {
  const [filter, setFilter] = React.useState<AnswerCardFilter>("all");

  const counts = React.useMemo(() => {
    let done = 0;
    let wrong = 0;
    let favorite = 0;
    for (const q of questions) {
      const key = keyOf(q);
      if (results.get(key)) done++;
      if (results.get(key) === "wrong") wrong++;
      if (favorites.has(key)) favorite++;
    }
    return { done, wrong, favorite, undone: questions.length - done };
  }, [questions, results, favorites, keyOf]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right">
        <SheetHeader>
          <SheetTitle>答题卡</SheetTitle>
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pb-8">
          <div className="text-sm text-muted-foreground">
            已判 {counts.done} / {questions.length}｜答错 {counts.wrong}｜收藏 {counts.favorite}
          </div>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant={filter === "all" ? "default" : "outline"}
              onClick={() => setFilter("all")}
            >
              全部
            </Button>
            <Button
              size="sm"
              variant={filter === "undone" ? "default" : "outline"}
              onClick={() => setFilter("undone")}
            >
              未做
            </Button>
            <Button
              size="sm"
              variant={filter === "wrong" ? "default" : "outline"}
              onClick={() => setFilter("wrong")}
            >
              答错
            </Button>
            <Button
              size="sm"
              variant={filter === "favorite" ? "default" : "outline"}
              onClick={() => setFilter("favorite")}
            >
              收藏
            </Button>
          </div>
          <Separator />
          <div className="text-sm text-muted-foreground">点击题号跳转</div>
          <div className="grid grid-cols-6 gap-2 sm:grid-cols-8">
            {questions.map((q, i) => {
              const key = keyOf(q);
              const result = results.get(key);
              const draft = (answers.get(key) ?? []).length > 0;
              const isFavorite = favorites.has(key);
              if (filter === "undone" && result) return null;
              if (filter === "wrong" && result !== "wrong") return null;
              if (filter === "favorite" && !isFavorite) return null;
              return (
                <button
                  key={key}
                  className={cn(
                    "relative h-9 w-full rounded-md border text-sm font-medium transition-colors",
                    result === "correct" && "bg-green-600 text-white",
                    result === "wrong" && "bg-red-600 text-white",
                    !result && draft && "bg-primary/15 text-foreground border-primary/40",
                    !result && !draft && "bg-muted text-foreground",
                    i === currentIndex && "ring-2 ring-primary ring-offset-1",
                  )}
                  title={q.codes?.J || undefined}
                  onClick={() => {
                    onJumpTo(i);
                    onOpenChange(false);
                  }}
                >
                  <span>{i + 1}</span>
                  {isFavorite ? (
                    <span className="absolute -top-1 -right-1 inline-block size-3 rounded-full bg-yellow-400" />
                  ) : null}
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-2 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <span className="inline-block size-2 rounded-full bg-green-600" /> 答对
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="inline-block size-2 rounded-full bg-red-600" /> 答错
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="inline-block size-2 rounded-full bg-primary/40" /> 已选择
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="inline-block size-2 rounded-full bg-yellow-400" /> 已收藏
            </span>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}

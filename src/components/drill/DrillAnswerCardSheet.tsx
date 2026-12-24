"use client";

import * as React from "react";
import type { QuestionItem } from "@/types/question";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
  /** 作答内容（学习/练习模式均为草稿语义） */
  answers: DrillAnswersMap;
  /** 判题结果；学习模式无判题时传 null/undefined */
  results?: DrillResultsMap | null;
  /** 收藏集合；无收藏功能时传 null/undefined */
  favorites?: Set<string> | null;
  onJumpTo: (index: number) => void;
  /** 题目 key 计算函数（与作答状态一致） */
  keyOf: (q: QuestionItem, index: number) => string;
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
  const hasResults = !!results;
  const hasFavorites = !!favorites;
  const [filter, setFilter] = React.useState<AnswerCardFilter>("all");
  const [jumpInput, setJumpInput] = React.useState("");
  const [jumpError, setJumpError] = React.useState("");

  const counts = React.useMemo(() => {
    let done = 0;
    let wrong = 0;
    let favorite = 0;
    for (const [i, q] of questions.entries()) {
      const key = keyOf(q, i);
      if (results?.get(key)) done++;
      if (results?.get(key) === "wrong") wrong++;
      if (favorites?.has(key)) favorite++;
    }
    return { done, wrong, favorite, undone: questions.length - done };
  }, [questions, results, favorites, keyOf]);

  const jumpTo = React.useCallback(
    (index: number) => {
      onJumpTo(Math.max(0, Math.min(index, questions.length - 1)));
      onOpenChange(false);
    },
    [onJumpTo, onOpenChange, questions.length],
  );

  /** 题号直达：纯数字按序号（1 起），否则按 J 题号/题干关键词匹配 */
  const handleJumpInput = React.useCallback(() => {
    const raw = jumpInput.trim();
    if (!raw) return;
    if (/^\d+$/.test(raw)) {
      jumpTo(Number(raw) - 1);
      setJumpInput("");
      setJumpError("");
      return;
    }
    const query = raw.toUpperCase();
    const index = questions.findIndex((q) => {
      const j = (q.codes?.J ?? "").toUpperCase();
      return (j && j.split(",").map((s) => s.trim()).some((p) => p.includes(query))) || q.question.toUpperCase().includes(query);
    });
    if (index >= 0) {
      jumpTo(index);
      setJumpInput("");
      setJumpError("");
    } else {
      setJumpError(`未找到「${raw}」对应的题目`);
    }
  }, [jumpInput, questions, jumpTo]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right">
        <SheetHeader>
          <SheetTitle>题目跳转</SheetTitle>
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pb-8">
          <div className="text-sm text-muted-foreground">
            {hasResults
              ? `已判 ${counts.done} / ${questions.length}｜答错 ${counts.wrong}｜收藏 ${counts.favorite}`
              : `已作答 ${answers.size} / ${questions.length}`}
          </div>

          {/* 题号直达输入 */}
          <div className="flex items-center gap-2">
            <Input
              value={jumpInput}
              onChange={(e) => {
                setJumpInput(e.target.value);
                setJumpError("");
              }}
              placeholder="输入序号或题号，如 12 / LK0001"
              inputMode="text"
              className="h-8 text-sm"
              onKeyDown={(e) => {
                if (e.key === "Enter") handleJumpInput();
              }}
            />
            <Button size="sm" onClick={handleJumpInput} disabled={!jumpInput.trim()}>
              跳转
            </Button>
          </div>
          {jumpError ? <div className="text-xs text-destructive">{jumpError}</div> : null}

          <Separator />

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
              {hasResults ? "未判" : "未答"}
            </Button>
            {hasResults ? (
              <Button
                size="sm"
                variant={filter === "wrong" ? "default" : "outline"}
                onClick={() => setFilter("wrong")}
              >
                答错
              </Button>
            ) : null}
            {hasFavorites ? (
              <Button
                size="sm"
                variant={filter === "favorite" ? "default" : "outline"}
                onClick={() => setFilter("favorite")}
              >
                收藏
              </Button>
            ) : null}
          </div>
          <Separator />
          <div className="text-sm text-muted-foreground">点击题号跳转</div>
          <div className="grid grid-cols-6 gap-2 sm:grid-cols-8">
            {questions.map((q, i) => {
              const key = keyOf(q, i);
              const result = results?.get(key) ?? null;
              const draft = (answers.get(key) ?? []).length > 0;
              const isFavorite = favorites?.has(key) ?? false;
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
              <span className="inline-block size-2 rounded-full bg-primary/40" /> 已作答
            </span>
            {hasFavorites ? (
              <span className="inline-flex items-center gap-1">
                <span className="inline-block size-2 rounded-full bg-yellow-400" /> 已收藏
              </span>
            ) : null}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}

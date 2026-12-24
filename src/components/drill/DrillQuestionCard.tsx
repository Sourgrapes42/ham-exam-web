"use client";

import * as React from "react";
import { useId } from "react";
import type { QuestionItem } from "@/types/question";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CheckCircle, XCircle, RefreshCw, Star } from "lucide-react";
import { cn } from "@/lib/utils";
import { PreviewableImage } from "@/components/common/PreviewableImage";
import type { DrillResult } from "@/lib/drill-storage";

type Props = {
  index: number;
  total: number;
  question: QuestionItem;
  /** 当前选择（提交前为草稿，提交后为最终答案） */
  selected: string[];
  onChange: (keys: string[]) => void;
  onSubmit: () => void;
  onRedo: () => void;
  /** 是否已提交判题 */
  submitted: boolean;
  result: DrillResult | null;
  /** 是否已收藏 */
  favorite: boolean;
  onToggleFavorite: () => void;
};

export function DrillQuestionCard({
  index,
  total,
  question,
  selected,
  onChange,
  onSubmit,
  onRedo,
  submitted,
  result,
  favorite,
  onToggleFavorite,
}: Props) {
  const isMultiple = question.type === "multiple";
  const baseId = useId();
  const answerSet = React.useMemo(() => new Set(question.answer_keys), [question]);

  const selectedSet = React.useMemo(() => new Set(selected), [selected]);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          <span>
            第 {index + 1} / {total} 题
          </span>
          <Badge variant="secondary">
            {question.type === "single" ? "单选" : question.type === "multiple" ? "多选" : "判断"}
          </Badge>
          {question.pages?.start ? (
            <Badge variant="outline">
              P.{question.pages.start}
              {question.pages?.end && question.pages.end !== question.pages.start
                ? `-${question.pages.end}`
                : ""}
            </Badge>
          ) : null}
          {question.codes?.J ? (
            <Badge variant="outline" title="题号">
              {question.codes.J}
            </Badge>
          ) : null}
          <Button
            size="icon"
            variant="ghost"
            aria-label={favorite ? "取消收藏" : "收藏本题"}
            title={favorite ? "取消收藏" : "收藏本题"}
            className="ml-auto h-8 w-8"
            onClick={onToggleFavorite}
          >
            <Star
              className={cn("h-4 w-4", favorite ? "fill-yellow-400 text-yellow-500" : "text-muted-foreground")}
            />
          </Button>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="whitespace-pre-line">{question.question}</div>
        {question.imageUrl ? (
          <div className="mt-2">
            <PreviewableImage
              src={question.imageUrl}
              alt={question.codes?.J ? `题号 ${question.codes.J} 附图` : "题目附图"}
              title={question.codes?.J ? `题号 ${question.codes.J} 题图` : "题目附图"}
            />
          </div>
        ) : null}

        {submitted ? (
          // 已提交：锁定并高亮每个选项的对错状态
          <div className="space-y-2">
            {question.options.map((opt) => {
              const inAnswer = answerSet.has(opt.key);
              const inSelected = selectedSet.has(opt.key);
              return (
                <div
                  key={`${index}-${opt.key}`}
                  className={cn(
                    "flex items-start gap-2 rounded-md border p-2",
                    inAnswer && inSelected && "border-green-600 bg-green-500/10",
                    inSelected && !inAnswer && "border-red-600 bg-red-500/10",
                    !inSelected && inAnswer && "border-blue-500/60 bg-blue-500/5",
                  )}
                >
                  <span className="whitespace-pre-line leading-6">
                    <strong className="mr-2">{opt.key}.</strong>
                    {opt.text}
                  </span>
                  <span className="ml-auto flex shrink-0 items-center gap-1 pt-0.5">
                    {inAnswer && !inSelected ? (
                      <Badge variant="outline" className="text-blue-600">漏选</Badge>
                    ) : null}
                    {inAnswer && inSelected ? (
                      <CheckCircle className="h-4 w-4 text-green-600" />
                    ) : null}
                    {inSelected && !inAnswer ? (
                      <XCircle className="h-4 w-4 text-red-600" />
                    ) : null}
                  </span>
                </div>
              );
            })}
          </div>
        ) : isMultiple ? (
          // 未提交：多选
          <div className="grid gap-2">
            {question.options.map((opt) => (
              <label key={`${index}-${opt.key}`} className="flex items-start gap-2">
                <Checkbox
                  className="mt-1"
                  checked={selected.includes(opt.key)}
                  onCheckedChange={(v) => {
                    const set = new Set(selected);
                    if (v) set.add(opt.key);
                    else set.delete(opt.key);
                    onChange(Array.from(set));
                  }}
                />
                <span className="whitespace-pre-line leading-6">
                  <strong className="mr-2">{opt.key}.</strong>
                  {opt.text}
                </span>
              </label>
            ))}
          </div>
        ) : (
          // 未提交：单选
          <RadioGroup
            key={`rg-${index}`}
            name={`q-${index}`}
            value={selected[0] ?? ""}
            onValueChange={(v) => {
              onChange(v ? [v] : []);
            }}
          >
            {question.options.map((opt) => (
              <div key={opt.key} className="flex items-start gap-2">
                <RadioGroupItem
                  className="mt-1"
                  value={opt.key}
                  id={`${baseId}-${index}-${opt.key}`}
                />
                <Label
                  htmlFor={`${baseId}-${index}-${opt.key}`}
                  className="cursor-pointer whitespace-pre-line leading-6"
                >
                  <strong className="mr-2">{opt.key}.</strong>
                  {opt.text}
                </Label>
              </div>
            ))}
          </RadioGroup>
        )}

        {submitted && result ? (
          <div
            className={cn(
              "flex items-center justify-between gap-2 rounded-md border p-3 text-sm",
              result === "correct"
                ? "border-green-600 bg-green-500/10 text-green-700 dark:text-green-400"
                : "border-red-600 bg-red-500/10 text-red-700 dark:text-red-400",
            )}
          >
            <span className="flex flex-wrap items-center gap-2">
              {result === "correct" ? (
                <CheckCircle className="h-4 w-4" />
              ) : (
                <XCircle className="h-4 w-4" />
              )}
              {result === "correct"
                ? "回答正确"
                : `回答错误，正确答案：${question.answer_keys.join("、")}`}
            </span>
            {result === "wrong" ? (
              <Button size="sm" variant="outline" onClick={onRedo}>
                <RefreshCw className="mr-1 h-3.5 w-3.5" />
                重做本题
              </Button>
            ) : null}
          </div>
        ) : null}

        {!submitted ? (
          <div>
            <Button
              className="w-full sm:w-auto"
              onClick={onSubmit}
              disabled={selected.length === 0}
            >
              提交判题
            </Button>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

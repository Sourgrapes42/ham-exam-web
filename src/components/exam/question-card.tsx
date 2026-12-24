"use client";

import * as React from "react";
import { useId, useMemo } from "react";
import type { QuestionItem } from "@/types/question";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Badge } from "@/components/ui/badge";
import { arraysEqual, sorted } from "@/lib/utils";
import { displayQuestion } from "@/lib/option-shuffle";
import { PreviewableImage } from "@/components/common/PreviewableImage";

type Props = {
  index: number;
  total: number;
  question: QuestionItem;
  selected: string[];
  onChange: (keys: string[]) => void;
  showImmediateAnswer?: boolean;
  readOnly?: boolean;
  /** 选项乱序（贴近真实 CRAC 机考）；默认关闭 */
  shuffleOptions?: boolean;
};

export function QuestionCard({
  index,
  total,
  question,
  selected,
  onChange,
  showImmediateAnswer,
  readOnly,
  shuffleOptions,
}: Props) {
  const isMultiple = question.type === "multiple";
  const baseId = useId();
  // 按题目种子确定性乱序：同一题在任何会话/设备/刷新后顺序一致
  const display = useMemo(
    () => displayQuestion(question, shuffleOptions ?? false),
    [question, shuffleOptions],
  );
  const options = display.options;

  // multi-select handled inline via onCheckedChange

  const showAnswer = showImmediateAnswer ?? false;
  const isCorrect =
    selected.length > 0 && arraysEqual(sorted(selected), sorted(question.answer_keys));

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
        <div className="space-y-2">
          {isMultiple ? (
            <div className="grid gap-2">
              {options.map((opt) => (
                <label key={`${index}-${opt.key}`} className="flex items-start gap-2">
                  <Checkbox
                    className="mt-1"
                    checked={selected.includes(opt.key)}
                    disabled={!!readOnly}
                    onCheckedChange={(v) => {
                      if (readOnly) return;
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
            <RadioGroup
              key={`rg-${index}`}
              name={`q-${index}`}
              value={selected[0] ?? ""}
              onValueChange={(v) => {
                if (!readOnly) {
                  onChange(v ? [v] : []);
                }
              }}
            >
              {options.map((opt) => (
                <div key={opt.key} className="flex items-start gap-2">
                  <RadioGroupItem
                    className="mt-1"
                    value={opt.key}
                    id={`${baseId}-${index}-${opt.key}`}
                    disabled={!!readOnly}
                  />
                  <Label
                    htmlFor={`${baseId}-${index}-${opt.key}`}
                    className={`whitespace-pre-line leading-6 ${readOnly ? "cursor-default" : "cursor-pointer"}`}
                  >
                    <strong className="mr-2">{opt.key}.</strong>
                    {opt.text}
                  </Label>
                </div>
              ))}
            </RadioGroup>
          )}
        </div>

        {showAnswer && (
          <div className="text-sm text-muted-foreground">
            正确答案：{question.answer_keys.join(", ")}
            {selected.length > 0 ? (
              <span className={`ml-2 ${isCorrect ? "text-green-600" : "text-red-600"}`}>
                {isCorrect ? "已答对" : `作答：${selected.join(", ")}`}
              </span>
            ) : null}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

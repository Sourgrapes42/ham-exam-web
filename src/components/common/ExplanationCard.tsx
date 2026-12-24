"use client";

import * as React from "react";
import type { QuestionItem } from "@/types/question";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type Props = {
  question: QuestionItem | undefined;
  title?: string;
};

/**
 * 高亮解析文本中的选项字母引用（如「（A）」「故D错」「B项」），
 * 选项乱序后字母标签仍与内容绑定，高亮帮助快速定位。
 * 前后为字母/数字时不命中（不误伤 5A 呼号、CW、SSB、AC/DC 等词），
 * 紧跟「类」字时不命中（不误伤 A 类/B 类 操作证、AB 类放大器）。
 */
const LETTER_REF = /(?<![A-Za-z0-9])[A-D](?![A-Za-z0-9])(?!\s*类)/g;

function renderWithLetterHighlights(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  let last = 0;
  let key = 0;
  for (const match of text.matchAll(LETTER_REF)) {
    const start = match.index;
    if (start > last) parts.push(text.slice(last, start));
    parts.push(
      <span
        key={key++}
        className="mx-px rounded bg-amber-100 px-1 font-semibold text-amber-900 dark:bg-amber-900/40 dark:text-amber-200"
      >
        {match[0]}
      </span>,
    );
    last = start + match[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

export function ExplanationCard({ question, title }: Props) {
  const text = question?.explanation?.trim();
  const mnemonic = question?.mnemonic?.trim();
  if (!text && !mnemonic) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{title || "答案解析"}</CardTitle>
      </CardHeader>
      <CardContent>
        {text ? (
          <div className="whitespace-pre-line text-sm leading-6">{renderWithLetterHighlights(text)}</div>
        ) : null}
        {mnemonic ? (
          <div className="mt-3 rounded-md border border-dashed px-3 py-2 text-sm leading-6">
            <span className="font-medium">💡 助记：</span>
            <span className="whitespace-pre-line">{renderWithLetterHighlights(mnemonic)}</span>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}


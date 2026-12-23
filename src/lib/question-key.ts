import type { QuestionItem } from "@/types/question";

/**
 * 生成题目唯一键，跨会话稳定（用于判题状态与错题本）。
 * 优先级：id > J 题号 > 位置兜底。
 */
export function questionKey(q: QuestionItem | undefined, pos: number): string {
  if (!q) return `pos:${pos}`;
  if (q.id) return `id:${q.id}`;
  const j = q.codes?.J;
  if (j) return `J:${j}`;
  return `pos:${pos}`;
}

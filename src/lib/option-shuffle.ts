import type { QuestionItem } from "@/types/question";

/**
 * 选项确定性乱序（贴近真实 CRAC 机考：题干不变、选项顺序随机）。
 * 以题目自身（id > J 题号 > 题干）为随机种子，同一道题在任何会话、
 * 任何设备、刷新后打乱结果都一致；判分基于选项 key 集合，与显示顺序无关。
 */

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededShuffle<T>(arr: T[], seed: number): T[] {
  const copy = [...arr];
  let state = seed || 1;
  const next = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function questionSeed(q: QuestionItem): number {
  return hashString(q.id ?? q.codes?.J ?? q.question);
}

/** 返回带乱序选项的题目副本；选项 key 与判分不受影响 */
export function withShuffledOptions(q: QuestionItem): QuestionItem {
  if (q.options.length <= 1) return q;
  return { ...q, options: seededShuffle(q.options, questionSeed(q)) };
}

/** 按开关返回原题或乱序副本 */
export function displayQuestion(q: QuestionItem, shuffle: boolean): QuestionItem {
  return shuffle ? withShuffledOptions(q) : q;
}

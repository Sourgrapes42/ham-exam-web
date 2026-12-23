import type { QuestionVersionId } from "@/types/question-bank";

export type WrongBookEntry = {
  /** 累计答错次数 */
  wrongCount: number;
  /** 最后一次答错时间 */
  lastWrongAt: number;
  /** 最后一次的错误答案 */
  lastWrongAnswer: string[];
  /** 答对后标记已掌握（列表默认不再显示） */
  masteredAt?: number;
};

export type WrongBookData = {
  version: 1;
  entries: Record<string, WrongBookEntry>;
  updatedAt: number;
};

function emptyBook(): WrongBookData {
  return { version: 1, entries: {}, updatedAt: 0 };
}

function storageKey(bank: string | null, versionId?: string): string {
  return `wrongbook:${versionId ?? "default"}:${bank ?? "default"}`;
}

export function loadWrongBook(
  bank: string | null,
  versionId?: QuestionVersionId,
): WrongBookData {
  if (typeof window === "undefined") return emptyBook();
  try {
    const raw = window.localStorage.getItem(storageKey(bank, versionId));
    if (!raw) return emptyBook();
    const parsed = JSON.parse(raw) as WrongBookData;
    if (parsed && parsed.version === 1 && parsed.entries) return parsed;
    return emptyBook();
  } catch {
    return emptyBook();
  }
}

function saveWrongBook(bank: string | null, versionId: QuestionVersionId | undefined, data: WrongBookData) {
  if (typeof window === "undefined") return;
  try {
    data.updatedAt = Date.now();
    window.localStorage.setItem(storageKey(bank, versionId), JSON.stringify(data));
  } catch {
    // ignore
  }
}

/** 记录一次答错（已在错题本中的题目重新变为未掌握） */
export function recordWrong(
  bank: string | null,
  versionId: QuestionVersionId | undefined,
  key: string,
  wrongAnswer: string[],
) {
  const data = loadWrongBook(bank, versionId);
  const prev = data.entries[key];
  data.entries[key] = {
    wrongCount: (prev?.wrongCount ?? 0) + 1,
    lastWrongAt: Date.now(),
    lastWrongAnswer: [...wrongAnswer],
    masteredAt: undefined,
  };
  saveWrongBook(bank, versionId, data);
}

/** 记录答对：若题目在错题本中，标记为已掌握（自动移出列表） */
export function recordCorrect(
  bank: string | null,
  versionId: QuestionVersionId | undefined,
  key: string,
) {
  const data = loadWrongBook(bank, versionId);
  const prev = data.entries[key];
  if (!prev) return;
  data.entries[key] = { ...prev, masteredAt: Date.now() };
  saveWrongBook(bank, versionId, data);
}

/** 未掌握的错题条目，按最后答错时间倒序 */
export function getUnmastered(
  bank: string | null,
  versionId?: QuestionVersionId,
): [string, WrongBookEntry][] {
  return Object.entries(loadWrongBook(bank, versionId).entries)
    .filter(([, e]) => !e.masteredAt)
    .sort((a, b) => b[1].lastWrongAt - a[1].lastWrongAt);
}

export function countUnmastered(bank: string | null, versionId?: QuestionVersionId): number {
  return getUnmastered(bank, versionId).length;
}

/** 手动移除单题 */
export function removeEntry(
  bank: string | null,
  versionId: QuestionVersionId | undefined,
  key: string,
) {
  const data = loadWrongBook(bank, versionId);
  if (!(key in data.entries)) return;
  delete data.entries[key];
  saveWrongBook(bank, versionId, data);
}

/** 清空整个错题本 */
export function clearWrongBook(bank: string | null, versionId?: QuestionVersionId) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(storageKey(bank, versionId));
  } catch {
    // ignore
  }
}

/** 将全部历史错题恢复为未掌握，用于整体重练；返回恢复数量 */
export function restoreAllMastered(
  bank: string | null,
  versionId?: QuestionVersionId,
): number {
  const data = loadWrongBook(bank, versionId);
  let n = 0;
  for (const entry of Object.values(data.entries)) {
    if (entry.masteredAt) {
      entry.masteredAt = undefined;
      n++;
    }
  }
  if (n > 0) saveWrongBook(bank, versionId, data);
  return n;
}

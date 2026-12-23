import type { QuestionVersionId } from "@/types/question-bank";

export type FavoritesData = {
  version: 1;
  keys: string[];
};

function storageKey(bank: string | null, versionId?: string): string {
  return `favorites:${versionId ?? "default"}:${bank ?? "default"}`;
}

function readRaw(bank: string | null, versionId?: QuestionVersionId): FavoritesData {
  if (typeof window === "undefined") return { version: 1, keys: [] };
  try {
    const raw = window.localStorage.getItem(storageKey(bank, versionId));
    if (!raw) return { version: 1, keys: [] };
    const parsed = JSON.parse(raw) as FavoritesData;
    if (parsed && parsed.version === 1 && Array.isArray(parsed.keys)) return parsed;
    return { version: 1, keys: [] };
  } catch {
    return { version: 1, keys: [] };
  }
}

/** 收藏题目 key 集合 */
export function loadFavorites(bank: string | null, versionId?: QuestionVersionId): Set<string> {
  return new Set(readRaw(bank, versionId).keys);
}

export function saveFavorites(bank: string | null, versionId: QuestionVersionId | undefined, keys: string[]) {
  if (typeof window === "undefined") return;
  try {
    const data: FavoritesData = { version: 1, keys: [...keys] };
    window.localStorage.setItem(storageKey(bank, versionId), JSON.stringify(data));
  } catch {
    // ignore
  }
}

/** 切换收藏状态，返回切换后是否收藏 */
export function toggleFavorite(
  bank: string | null,
  versionId: QuestionVersionId | undefined,
  key: string,
): boolean {
  const set = loadFavorites(bank, versionId);
  if (set.has(key)) set.delete(key);
  else set.add(key);
  saveFavorites(bank, versionId, [...set]);
  return set.has(key);
}

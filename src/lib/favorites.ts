import type { QuestionVersionId } from "@/types/question-bank";

/**
 * 收藏记录（v2）：每条收藏带 addedAt/removedAt 时间戳，
 * 便于云端按字段合并（增删均可跨设备传播）。
 * 状态判定：removedAt 不存在或 removedAt <= addedAt 视为已收藏。
 */
export type FavEntry = { addedAt: number; removedAt?: number };

export type FavoritesData = {
  version: 2;
  entries: Record<string, FavEntry>;
};

type LegacyFavoritesData = { version?: number; keys?: string[] };

function storageKey(bank: string | null, versionId?: string): string {
  return `favorites:${versionId ?? "default"}:${bank ?? "default"}`;
}

function normalizeEntries(data: { entries?: Record<string, FavEntry>; keys?: string[] } | null): Record<string, FavEntry> {
  if (data?.entries) return data.entries;
  const out: Record<string, FavEntry> = {};
  for (const key of data?.keys ?? []) out[key] = { addedAt: 0 };
  return out;
}

function readEntries(bank: string | null, versionId?: QuestionVersionId): Record<string, FavEntry> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(storageKey(bank, versionId));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as FavoritesData | LegacyFavoritesData;
    if (!parsed) return {};
    return normalizeEntries(parsed);
  } catch {
    return {};
  }
}

function isFavorited(entry: FavEntry | undefined): boolean {
  if (!entry) return false;
  return !entry.removedAt || entry.removedAt <= entry.addedAt;
}

/** 已收藏题目 key 集合 */
export function loadFavorites(bank: string | null, versionId?: QuestionVersionId): Set<string> {
  const entries = readEntries(bank, versionId);
  const set = new Set<string>();
  for (const [key, entry] of Object.entries(entries)) {
    if (isFavorited(entry)) set.add(key);
  }
  return set;
}

/** 切换收藏状态，返回切换后是否收藏 */
export function toggleFavorite(
  bank: string | null,
  versionId: QuestionVersionId | undefined,
  key: string,
): boolean {
  const entries = readEntries(bank, versionId);
  const now = Date.now();
  const prev = entries[key];
  const wasFavorited = isFavorited(prev);
  if (wasFavorited) {
    entries[key] = { addedAt: prev?.addedAt ?? now, removedAt: now };
  } else {
    entries[key] = { addedAt: prev?.addedAt ?? now };
  }
  writeEntries(bank, versionId, entries);
  return !wasFavorited;
}

function writeEntries(
  bank: string | null,
  versionId: QuestionVersionId | undefined,
  entries: Record<string, FavEntry>,
) {
  if (typeof window === "undefined") return;
  try {
    const data: FavoritesData = { version: 2, entries };
    window.localStorage.setItem(storageKey(bank, versionId), JSON.stringify(data));
  } catch {
    // ignore
  }
}

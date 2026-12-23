import type { QuestionBankType, QuestionVersionId } from "@/types/question-bank";
import type { DrillResult, DrillScope, DrillOrder } from "@/store/drill";

export type { DrillResult, DrillScope, DrillOrder };

export type SavedDrillState = {
  version: 2;
  bank: QuestionBankType;
  versionId?: QuestionVersionId;
  timestamp: number;
  index: number;
  /** 练习范围：全部/未做/错题/收藏 */
  scope: DrillScope;
  /** 出题顺序：顺序/随机 */
  order: DrillOrder;
  /** questions[i] 对应全库题目下标 */
  orderIndices: number[];
  /** 每题当前选择（未作答为 null） */
  answersByPosition: (string[] | null)[];
  /** 每题判题结果（未提交为 null） */
  resultsByPosition: (DrillResult | null)[];
  total: number;
  autoNext: boolean;
};

function storageKey(bank: string | null, versionId?: string): string {
  return `drill:${versionId ?? "default"}:${bank ?? "default"}`;
}

export function loadSavedDrill(
  bank: string | null,
  versionId?: QuestionVersionId,
): SavedDrillState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(storageKey(bank, versionId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedDrillState> & { version?: number };
    if (!parsed || !Array.isArray(parsed.resultsByPosition)) return null;
    const v = parsed.version as number | undefined;
    if (v === 2 && Array.isArray(parsed.orderIndices)) return parsed as SavedDrillState;
    // 兼容 v1：无范围/顺序信息，视作全库顺序练习
    if (v === 1) {
      const total = parsed.total || parsed.resultsByPosition.length;
      return {
        ...(parsed as SavedDrillState),
        version: 2,
        scope: "all",
        order: "sequential",
        orderIndices: Array.from({ length: total }, (_, i) => i),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveDrillState(state: SavedDrillState) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(storageKey(state.bank, state.versionId), JSON.stringify(state));
  } catch {
    // ignore
  }
}

export function clearSavedDrill(bank: string | null, versionId?: QuestionVersionId) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(storageKey(bank, versionId));
  } catch {
    // ignore
  }
}

export const DRILL_RESUME_EXPIRY_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export function shouldResumeDrill(saved: SavedDrillState): boolean {
  const now = Date.now();
  if (now - saved.timestamp > DRILL_RESUME_EXPIRY_MS) return false;
  const submitted = (saved.resultsByPosition || []).filter(Boolean).length;
  if (submitted <= 0) return false;
  // 已完成全部题目时不再提示续答
  if (submitted >= (saved.total || 0)) return false;
  if (saved.index <= 0) return false;
  return true;
}

// ---------- Per-bank "no resume prompt" preference ----------
function noResumeKey(bank: string | null, versionId?: string): string {
  return `drill:noResumePrompt:${versionId ?? "default"}:${bank ?? "default"}`;
}

export function loadNoResumeDrill(bank: string | null, versionId?: QuestionVersionId): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(noResumeKey(bank, versionId)) === "1";
  } catch {
    return false;
  }
}

export function saveNoResumeDrill(bank: string | null, value: boolean, versionId?: QuestionVersionId) {
  if (typeof window === "undefined") return;
  try {
    if (value) window.localStorage.setItem(noResumeKey(bank, versionId), "1");
    else window.localStorage.removeItem(noResumeKey(bank, versionId));
  } catch {
    // ignore
  }
}

// ---------- 答对自动下一题偏好 ----------
const AUTO_NEXT_KEY = "drill:autoNext";

export function loadAutoNext(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(AUTO_NEXT_KEY) === "1";
  } catch {
    return false;
  }
}

export function saveAutoNext(v: boolean) {
  if (typeof window === "undefined") return;
  try {
    if (v) window.localStorage.setItem(AUTO_NEXT_KEY, "1");
    else window.localStorage.removeItem(AUTO_NEXT_KEY);
  } catch {
    // ignore
  }
}

// ---------- 出题顺序偏好 ----------
const LAST_ORDER_KEY = "drill:lastOrder";

export function loadLastOrder(): DrillOrder {
  if (typeof window === "undefined") return "sequential";
  try {
    return window.localStorage.getItem(LAST_ORDER_KEY) === "random" ? "random" : "sequential";
  } catch {
    return "sequential";
  }
}

export function saveLastOrder(order: DrillOrder) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LAST_ORDER_KEY, order);
  } catch {
    // ignore
  }
}

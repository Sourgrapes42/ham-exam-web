import { create } from "zustand";
import type { QuestionItem } from "@/types/question";
import type { QuestionBankType, QuestionVersionId } from "@/types/question-bank";
import { arraysEqual, sorted } from "@/lib/utils";

export type DrillResult = "correct" | "wrong";
export type DrillScope = "all" | "undone" | "wrong" | "favorite";
export type DrillOrder = "sequential" | "random";
export type DrillAnswersMap = Map<string, string[]>;
export type DrillResultsMap = Map<string, DrillResult>;

/** 判题：选项集合与正确答案完全一致才算对 */
export function judgeAnswer(question: QuestionItem, selected: string[]): boolean {
  if (selected.length === 0) return false;
  return arraysEqual(sorted(selected), sorted(question.answer_keys));
}

export interface DrillState {
  bank: QuestionBankType | null;
  versionId?: QuestionVersionId;
  allQuestions: QuestionItem[];
  /** 当前轮次的题目集合（可能为范围筛选/随机打乱后的子集） */
  questions: QuestionItem[];
  currentIndex: number;
  answers: DrillAnswersMap;
  results: DrillResultsMap;
  /** 当前练习范围 */
  scope: DrillScope;
  /** 出题顺序 */
  order: DrillOrder;
  /** 收藏题目 key 集合 */
  favorites: Set<string>;
  autoNext: boolean;
  isLoading: boolean;
}

export interface DrillActions {
  loadBank: (
    bank: QuestionBankType,
    versionId: QuestionVersionId | undefined,
    questions: QuestionItem[],
    autoNext: boolean,
  ) => void;
  /** 开始新一轮：替换题目集合并清空作答与判题记录 */
  startRound: (params: { scope: DrillScope; order: DrillOrder; questions: QuestionItem[] }) => void;
  /** 未提交前自由修改选择 */
  select: (key: string, answer: string[]) => void;
  /** 提交判题并锁定当前题 */
  submitCurrent: (key: string) => void;
  /** 重做本题：清除判题结果与选择 */
  redoCurrent: (key: string) => void;
  nextQuestion: () => void;
  prevQuestion: () => void;
  jumpToQuestion: (index: number) => void;
  setAutoNext: (v: boolean) => void;
  /** 用本地存储内容初始化收藏集合 */
  setFavorites: (keys: string[]) => void;
  /** 切换单题收藏（仅内存；持久化由调用方处理） */
  toggleFavorite: (key: string) => void;
  applySaved: (saved: {
    questions: QuestionItem[];
    answers: DrillAnswersMap;
    results: DrillResultsMap;
    currentIndex: number;
    autoNext: boolean;
    scope: DrillScope;
    order: DrillOrder;
  }) => void;
  reset: () => void;
}

export type DrillStore = DrillState & DrillActions;

const initialState: DrillState = {
  bank: null,
  versionId: undefined,
  allQuestions: [],
  questions: [],
  currentIndex: 0,
  answers: new Map(),
  results: new Map(),
  scope: "all",
  order: "sequential",
  favorites: new Set(),
  autoNext: false,
  isLoading: true,
};

export const useDrillStore = create<DrillStore>((set, get) => ({
  ...initialState,

  loadBank: (bank, versionId, questions, autoNext) => {
    set({
      ...initialState,
      bank,
      versionId,
      allQuestions: questions,
      questions,
      autoNext,
      isLoading: false,
    });
  },

  startRound: ({ scope, order, questions }) => {
    set({
      scope,
      order,
      questions,
      currentIndex: 0,
      answers: new Map(),
      results: new Map(),
    });
  },

  select: (key, answer) => {
    const { results } = get();
    // 已提交判题的题目锁定，不允许修改
    if (results.has(key)) return;
    set((state) => ({ answers: new Map(state.answers).set(key, answer) }));
  },

  submitCurrent: (key) => {
    const { questions, currentIndex, answers, results } = get();
    if (results.has(key)) return;
    const q = questions[currentIndex];
    if (!q) return;
    const selected = answers.get(key) ?? [];
    if (selected.length === 0) return;
    const ok = judgeAnswer(q, selected);
    set((state) => ({
      results: new Map(state.results).set(key, ok ? "correct" : "wrong"),
    }));
  },

  redoCurrent: (key) => {
    set((state) => {
      const results = new Map(state.results);
      results.delete(key);
      const answers = new Map(state.answers);
      answers.delete(key);
      return { results, answers };
    });
  },

  nextQuestion: () => {
    set((state) => ({
      currentIndex: Math.min(state.currentIndex + 1, state.questions.length - 1),
    }));
  },

  prevQuestion: () => {
    set((state) => ({
      currentIndex: Math.max(state.currentIndex - 1, 0),
    }));
  },

  jumpToQuestion: (index) => {
    set((state) => ({
      currentIndex: Math.max(0, Math.min(index, state.questions.length - 1)),
    }));
  },

  setAutoNext: (v) => {
    set({ autoNext: v });
  },

  setFavorites: (keys) => {
    set({ favorites: new Set(keys) });
  },

  toggleFavorite: (key) => {
    set((state) => {
      const favorites = new Set(state.favorites);
      if (favorites.has(key)) favorites.delete(key);
      else favorites.add(key);
      return { favorites };
    });
  },

  applySaved: (saved) => {
    set({
      questions: saved.questions,
      answers: saved.answers,
      results: saved.results,
      currentIndex: saved.currentIndex,
      autoNext: saved.autoNext,
      scope: saved.scope,
      order: saved.order,
    });
  },

  reset: () => {
    set(initialState);
  },
}));

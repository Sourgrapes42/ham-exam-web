"use client";

import * as React from "react";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { BookOpen, LayoutGrid, Settings } from "lucide-react";
import { loadQuestionsWithVersion, shuffle, type QuestionBank } from "@/lib/load-questions";
import type { QuestionVersionId } from "@/types/question-bank";
import type { QuestionItem } from "@/types/question";
import { DrillQuestionCard } from "@/components/drill/DrillQuestionCard";
import { DrillResumeDialog } from "@/components/drill/DrillResumeDialog";
import { DrillSettingsDialog } from "@/components/drill/DrillSettingsDialog";
import { DrillAnswerCardSheet } from "@/components/drill/DrillAnswerCardSheet";
import { EdgeToast } from "@/components/common/EdgeToast";
import { SwipeDeck } from "@/components/common/SwipeDeck";
import { QuestionProgressHeader } from "@/components/common/question-progress-header";
import { ExplanationCard } from "@/components/common/ExplanationCard";
import { BottomBar } from "@/components/exam/bottom-bar";
import { MessageDialog } from "@/components/common/MessageDialog";
import { Button } from "@/components/ui/button";
import { useNoSiteFooter } from "@/hooks/useNoSiteFooter";
import { useQuestionShortcuts } from "@/hooks/useQuestionShortcuts";
import { questionKey } from "@/lib/question-key";
import {
  judgeAnswer,
  useDrillStore,
  type DrillAnswersMap,
  type DrillOrder,
  type DrillResultsMap,
  type DrillScope,
} from "@/store/drill";
import {
  clearSavedDrill,
  loadAutoNext,
  loadLastOrder,
  loadNoResumeDrill,
  loadSavedDrill,
  saveAutoNext,
  saveDrillState,
  saveLastOrder,
  saveNoResumeDrill,
  shouldResumeDrill,
  type DrillResult,
  type SavedDrillState,
} from "@/lib/drill-storage";
import { countUnmastered, getUnmastered, recordCorrect, recordWrong } from "@/lib/wrong-book";
import { loadFavorites, toggleFavorite as toggleFavoriteInStorage } from "@/lib/favorites";
import { initCloudSync } from "@/lib/cloud-sync";

const SCOPE_LABELS: Record<DrillScope, string> = {
  all: "全部题目",
  undone: "只练未做",
  wrong: "只练错题",
  favorite: "只练收藏",
};

function DrillClient() {
  useNoSiteFooter();
  const router = useRouter();
  const [resumeOpen, setResumeOpen] = useState(false);
  const [pendingResume, setPendingResume] = useState<null | SavedDrillState>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [answerCardOpen, setAnswerCardOpen] = useState(false);
  const [noPromptThisBank, setNoPromptThisBank] = useState(false);
  const [errorOpen, setErrorOpen] = useState(false);
  const [errorText, setErrorText] = useState<string>("");
  const [noticeOpen, setNoticeOpen] = useState(false);
  const [noticeText, setNoticeText] = useState<string>("");
  const autoNextTimerRef = useRef<number | null>(null);
  const [wrongBookCount, setWrongBookCount] = useState(0);

  const search = useSearchParams();
  const versionParam = search.get("version") as QuestionVersionId | null;
  const bankParam = (search.get("bank") as QuestionBank | null) ?? "A";
  const version = versionParam || undefined;

  const {
    allQuestions,
    questions,
    currentIndex,
    answers,
    results,
    scope,
    order,
    favorites,
    autoNext,
    isLoading,
    loadBank,
    startRound,
    select,
    submitCurrent,
    redoCurrent,
    nextQuestion,
    prevQuestion,
    jumpToQuestion,
    setAutoNext,
    setFavorites: applyFavorites,
    toggleFavorite: toggleFavoriteInStore,
    applySaved,
    reset,
  } = useDrillStore();

  const [edgeTip, setEdgeTip] = useState<string | null>(null);
  const edgeTimerRef = useRef<number | null>(null);
  function showEdgeTip(message: string) {
    setEdgeTip(message);
    if (edgeTimerRef.current !== null) window.clearTimeout(edgeTimerRef.current);
    edgeTimerRef.current = window.setTimeout(() => {
      setEdgeTip(null);
      edgeTimerRef.current = null;
    }, 1400);
  }
  // 滑动切题：先取消"答对自动下一题"计时器，避免连续跳两题
  function cancelAutoNextTimer() {
    if (autoNextTimerRef.current !== null) {
      window.clearTimeout(autoNextTimerRef.current);
      autoNextTimerRef.current = null;
    }
  }

  // 全库题目 → 下标映射（key 稳定基于全库位置）
  const indexOfAll = useMemo(() => {
    const m = new Map<QuestionItem, number>();
    allQuestions.forEach((q, i) => m.set(q, i));
    return m;
  }, [allQuestions]);

  const keyOfAll = useCallback(
    (q: QuestionItem | undefined) => {
      if (!q) return "pos:-1";
      return questionKey(q, indexOfAll.get(q) ?? -1);
    },
    [indexOfAll],
  );

  // 加载题库、收藏与续答检查
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        // 先完成云端同步，避免读到过期的本地数据
        await initCloudSync();
        const qs = await loadQuestionsWithVersion(version, bankParam, { strict: true });
        if (cancelled) return;
        const noResume = loadNoResumeDrill(bankParam, version);
        const saved = loadSavedDrill(bankParam, version);
        const favoriteSet = loadFavorites(bankParam, version);
        const resume =
          !noResume && saved && saved.total === qs.length && shouldResumeDrill(saved) ? saved : null;
        loadBank(bankParam, version, qs, loadAutoNext());
        applyFavorites(Array.from(favoriteSet));
        setWrongBookCount(countUnmastered(bankParam, version));
        setNoPromptThisBank(noResume);
        if (resume) {
          setPendingResume(resume);
          setResumeOpen(true);
        } else if (loadLastOrder() === "random") {
          startRound({ scope: "all", order: "random", questions: shuffle(qs) });
        }
      } catch {
        if (cancelled) return;
        setErrorText(`题库 ${bankParam} 暂不可用`);
        setErrorOpen(true);
      }
    };
    load();
    return () => {
      cancelled = true;
      reset();
      if (autoNextTimerRef.current !== null) {
        window.clearTimeout(autoNextTimerRef.current);
        autoNextTimerRef.current = null;
      }
      if (edgeTimerRef.current !== null) {
        window.clearTimeout(edgeTimerRef.current);
        edgeTimerRef.current = null;
      }
    };
  }, [version, bankParam, loadBank, startRound, applyFavorites, reset]);

  const currentQuestion = questions[currentIndex];
  const qKey = keyOfAll(currentQuestion);
  const selectedAnswers = currentQuestion ? answers.get(qKey) ?? [] : [];
  const currentResult = currentQuestion ? results.get(qKey) ?? null : null;
  const submitted = currentResult !== null;

  // 统计信息
  const stats = useMemo(() => {
    let done = 0;
    let correct = 0;
    let wrong = 0;
    results.forEach((r) => {
      done++;
      if (r === "correct") correct++;
      else wrong++;
    });
    const accuracy = done > 0 ? Math.round((correct / done) * 100) : 0;
    return { done, correct, wrong, accuracy };
  }, [results]);
  const percent = questions.length ? Math.round((stats.done / questions.length) * 100) : 0;

  /** 按范围与顺序构建题目集合（undone/wrong 基于给定判题记录） */
  const buildQuestions = useCallback(
    (nextScope: DrillScope, nextOrder: DrillOrder): QuestionItem[] => {
      let list: QuestionItem[];
      if (nextScope === "all") {
        list = allQuestions;
      } else if (nextScope === "undone") {
        list = allQuestions.filter((q) => !results.has(keyOfAll(q)));
      } else if (nextScope === "wrong") {
        const wrongKeys = new Set<string>();
        results.forEach((r, k) => {
          if (r === "wrong") wrongKeys.add(k);
        });
        // 本轮没有错题时回退到错题本记录
        if (wrongKeys.size === 0) {
          getUnmastered(bankParam, version).forEach(([k]) => wrongKeys.add(k));
        }
        list = allQuestions.filter((q) => wrongKeys.has(keyOfAll(q)));
      } else {
        list = allQuestions.filter((q) => favorites.has(keyOfAll(q)));
      }
      return nextOrder === "random" ? shuffle(list) : [...list];
    },
    [allQuestions, results, favorites, keyOfAll, bankParam, version],
  );

  function handleSelect(newAnswer: string[]) {
    select(qKey, newAnswer);
  }

  function handleSubmit() {
    if (!currentQuestion || submitted) return;
    if (selectedAnswers.length === 0) return;
    const ok = judgeAnswer(currentQuestion, selectedAnswers);
    submitCurrent(qKey);
    if (ok) {
      // 答对：若在错题本中则自动移出（标记已掌握）
      recordCorrect(bankParam, version, qKey);
      if (autoNext && currentIndex < questions.length - 1) {
        if (autoNextTimerRef.current !== null) window.clearTimeout(autoNextTimerRef.current);
        autoNextTimerRef.current = window.setTimeout(() => {
          autoNextTimerRef.current = null;
          nextQuestion();
        }, 600);
      }
    } else {
      // 答错：自动收录进错题本
      recordWrong(bankParam, version, qKey, selectedAnswers);
    }
    // 答对移出、答错收录，均会改变错题本，提交后刷新计数
    setWrongBookCount(countUnmastered(bankParam, version));
  }

  function handleRedo() {
    redoCurrent(qKey);
  }

  function handleToggleFavorite() {
    toggleFavoriteInStorage(bankParam, version, qKey);
    toggleFavoriteInStore(qKey);
  }

  // 持久化练习进度
  useEffect(() => {
    if (isLoading || !questions.length) return;
    const answersByPosition: (string[] | null)[] = [];
    const resultsByPosition: (DrillResult | null)[] = [];
    const orderIndices: number[] = [];
    for (let i = 0; i < questions.length; i++) {
      const q = questions[i];
      const key = keyOfAll(q);
      const ans = answers.get(key);
      const res = results.get(key);
      answersByPosition.push(ans && ans.length > 0 ? [...ans] : null);
      resultsByPosition.push(res ?? null);
      orderIndices.push(indexOfAll.get(q) ?? -1);
    }
    if (orderIndices.some((i) => i < 0)) return; // 题目不在全库中，跳过保存
    const submittedCount = resultsByPosition.filter(Boolean).length;
    if (submittedCount === 0 && currentIndex === 0) {
      clearSavedDrill(bankParam, version);
      return;
    }
    const payload: SavedDrillState = {
      version: 2,
      bank: bankParam,
      versionId: version,
      timestamp: Date.now(),
      index: currentIndex,
      scope,
      order,
      orderIndices,
      answersByPosition,
      resultsByPosition,
      total: questions.length,
      autoNext,
    };
    saveDrillState(payload);
  }, [
    questions,
    currentIndex,
    answers,
    results,
    scope,
    order,
    autoNext,
    isLoading,
    bankParam,
    version,
    keyOfAll,
    indexOfAll,
  ]);

  function handleResume() {
    if (!pendingResume) return;
    const restoredAnswers: DrillAnswersMap = new Map();
    const restoredResults: DrillResultsMap = new Map();
    const reconstructed = pendingResume.orderIndices
      .map((i) => allQuestions[i])
      .filter(Boolean) as QuestionItem[];
    pendingResume.answersByPosition.forEach((ans, pos) => {
      const q = reconstructed[pos];
      if (!q || !ans || !ans.length) return;
      restoredAnswers.set(keyOfAll(q), ans);
    });
    pendingResume.resultsByPosition.forEach((res, pos) => {
      const q = reconstructed[pos];
      if (!q || !res) return;
      restoredResults.set(keyOfAll(q), res);
    });
    applySaved({
      questions: reconstructed,
      answers: restoredAnswers,
      results: restoredResults,
      currentIndex: Math.min(Math.max(pendingResume.index, 0), reconstructed.length - 1),
      autoNext: pendingResume.autoNext,
      scope: pendingResume.scope,
      order: pendingResume.order,
    });
    if (noPromptThisBank) saveNoResumeDrill(bankParam, true, version);
    setResumeOpen(false);
    setPendingResume(null);
  }

  function handleRestart() {
    clearSavedDrill(bankParam, version);
    loadBank(bankParam, version, allQuestions, autoNext);
    if (order === "random") startRound({ scope: "all", order: "random", questions: shuffle(allQuestions) });
    if (noPromptThisBank) saveNoResumeDrill(bankParam, true, version);
    setResumeOpen(false);
    setPendingResume(null);
  }

  function handleResetProgress() {
    clearSavedDrill(bankParam, version);
    startRound({ scope, order, questions: scope === "all" ? (order === "random" ? shuffle(allQuestions) : [...allQuestions]) : buildQuestions(scope, order) });
    setSettingsOpen(false);
  }

  function handleChangeOrder(next: DrillOrder) {
    saveLastOrder(next);
    startRound({ scope, order: next, questions: buildQuestions(scope, next) });
  }

  function handleChangeScope(next: DrillScope) {
    const list = buildQuestions(next, order);
    if (list.length === 0) {
      setNoticeText(`${SCOPE_LABELS[next]}范围内暂无题目`);
      setNoticeOpen(true);
      return;
    }
    startRound({ scope: next, order, questions: list });
    setSettingsOpen(false);
  }

  // Enter：未提交时提交判题，已提交时进入下一题
  function handleEnterAction() {
    if (submitted) nextQuestion();
    else handleSubmit();
  }

  useQuestionShortcuts({
    onPrev: prevQuestion,
    onNext: nextQuestion,
    onSelectDigit: (n, detail) => {
      if (submitted) return; // 已判题锁定
      const opt = currentQuestion?.options?.[n - 1];
      if (!opt) return;
      if (currentQuestion?.type === "multiple") {
        const isStrict = detail?.shiftKey === true || detail?.metaKey === true;
        if (isStrict) {
          handleSelect([opt.key]);
        } else {
          const newSelection = new Set(selectedAnswers);
          if (newSelection.has(opt.key)) newSelection.delete(opt.key);
          else newSelection.add(opt.key);
          handleSelect(Array.from(newSelection));
        }
      } else {
        handleSelect([opt.key]);
      }
    },
    enableEnterSearch: true,
    onEnterSearch: handleEnterAction,
  });

  if (isLoading) return <div className="p-6">加载题库中...</div>;
  if (!questions.length) return <div className="p-6">题库暂不可用或为空</div>;

  return (
    <div className="container mx-auto overflow-x-hidden px-4 py-6 max-w-4xl space-y-4 pb-24 sm:pb-20">
      <DrillResumeDialog
        open={resumeOpen}
        onOpenChange={setResumeOpen}
        noPromptThisBank={noPromptThisBank}
        setNoPromptThisBank={setNoPromptThisBank}
        onRestart={handleRestart}
        onResume={handleResume}
      />
      <QuestionProgressHeader
        percent={percent}
        meta={`已判 ${stats.done} 题 · 正确率 ${stats.accuracy}%`}
        right={
          <>
            <Button
              size="icon"
              variant="outline"
              aria-label="答题卡"
              title="答题卡"
              onClick={() => setAnswerCardOpen(true)}
            >
              <LayoutGrid className="h-4 w-4" />
            </Button>
            <Button
              size="icon"
              variant="outline"
              aria-label="错题本"
              title="错题本"
              onClick={() => {
                const params = new URLSearchParams();
                if (versionParam) params.set("version", versionParam);
                params.set("bank", bankParam);
                router.push(`/wrong?${params.toString()}`);
              }}
            >
              <BookOpen className="h-4 w-4" />
            </Button>
            <Button
              size="icon"
              variant="outline"
              aria-label="设置"
              title="设置"
              onClick={() => setSettingsOpen(true)}
            >
              <Settings className="h-4 w-4" />
            </Button>
          </>
        }
      />
      <EdgeToast message={edgeTip} />
      <DrillSettingsDialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        autoNext={autoNext}
        onChangeAutoNext={(v) => {
          setAutoNext(v);
          saveAutoNext(v);
        }}
        order={order}
        onChangeOrder={handleChangeOrder}
        scope={scope}
        onChangeScope={handleChangeScope}
        onResetProgress={handleResetProgress}
        wrongCount={wrongBookCount}
        onOpenWrongBook={() => {
          const params = new URLSearchParams();
          if (versionParam) params.set("version", versionParam);
          params.set("bank", bankParam);
          router.push(`/wrong?${params.toString()}`);
        }}
      />
      <DrillAnswerCardSheet
        open={answerCardOpen}
        onOpenChange={setAnswerCardOpen}
        questions={questions}
        currentIndex={currentIndex}
        answers={answers}
        results={results}
        favorites={favorites}
        onJumpTo={jumpToQuestion}
        keyOf={keyOfAll}
      />

      <SwipeDeck
        index={currentIndex}
        totalCount={questions.length}
        onPrev={() => {
          cancelAutoNextTimer();
          prevQuestion();
        }}
        onNext={() => {
          cancelAutoNextTimer();
          nextQuestion();
        }}
        onEdgeBlocked={showEdgeTip}
      >
      <DrillQuestionCard
        index={currentIndex}
        total={questions.length}
        question={currentQuestion}
        selected={selectedAnswers}
        onChange={handleSelect}
        onSubmit={handleSubmit}
        onRedo={handleRedo}
        submitted={submitted}
        result={currentResult}
        favorite={favorites.has(qKey)}
        onToggleFavorite={handleToggleFavorite}
      />

      {submitted ? <ExplanationCard question={currentQuestion} /> : null}
      </SwipeDeck>

      <BottomBar
        statsNode={
          <>
            <span className="hidden sm:inline">
              题库：{bankParam} 类｜{SCOPE_LABELS[scope]}·{order === "random" ? "随机" : "顺序"}｜已判题：{stats.done} / {questions.length}（答对 {stats.correct} · 答错 {stats.wrong}）｜错题本：{wrongBookCount} 题
            </span>
            <span className="sm:hidden">
              已判 {stats.done}/{questions.length} · 对 {stats.correct} 错 {stats.wrong} · 错题本 {wrongBookCount}
            </span>
          </>
        }
        left={
          <Button
            onClick={prevQuestion}
            disabled={currentIndex === 0}
            variant="secondary"
            className="active:scale-[0.98] transition-transform"
          >
            上一题
          </Button>
        }
        right={
          <Button
            onClick={nextQuestion}
            disabled={currentIndex === questions.length - 1}
            className="active:scale-[0.98] transition-transform"
          >
            下一题
          </Button>
        }
        mobileTop={
          <div className="grid grid-cols-2 gap-2">
            <Button
              className="w-full active:scale-[0.98] transition-transform"
              onClick={prevQuestion}
              disabled={currentIndex === 0}
              variant="secondary"
            >
              上一题
            </Button>
            <Button
              className="w-full active:scale-[0.98] transition-transform"
              onClick={nextQuestion}
              disabled={currentIndex === questions.length - 1}
            >
              下一题
            </Button>
          </div>
        }
      />

      <MessageDialog
        open={errorOpen}
        onOpenChange={setErrorOpen}
        title="加载失败"
        description={errorText}
        confirmText="知道了"
      />
      <MessageDialog
        open={noticeOpen}
        onOpenChange={setNoticeOpen}
        title="提示"
        description={noticeText}
        confirmText="知道了"
      />
    </div>
  );
}

export default function DrillPage() {
  return (
    <Suspense fallback={<div className="p-6">加载中...</div>}>
      <DrillClient />
    </Suspense>
  );
}

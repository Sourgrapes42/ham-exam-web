"use client";

import * as React from "react";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { RefreshCw, Trash2 } from "lucide-react";
import type { QuestionItem } from "@/types/question";
import type { QuestionBankType, QuestionVersionId } from "@/types/question-bank";
import { loadQuestionsWithVersion } from "@/lib/load-questions";
import { questionKey } from "@/lib/question-key";
import { judgeAnswer } from "@/store/drill";
import {
  clearWrongBook,
  getUnmastered,
  recordCorrect,
  recordWrong,
  removeEntry,
  type WrongBookEntry,
} from "@/lib/wrong-book";
import type { DrillResult } from "@/lib/drill-storage";
import { loadFavorites, toggleFavorite as toggleFavoriteInStorage } from "@/lib/favorites";
import { initCloudSync } from "@/lib/cloud-sync";
import { DrillQuestionCard } from "@/components/drill/DrillQuestionCard";
import { ExplanationCard } from "@/components/common/ExplanationCard";
import { MessageDialog } from "@/components/common/MessageDialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useNoSiteFooter } from "@/hooks/useNoSiteFooter";

type DrillItem = { question: QuestionItem; key: string };

function formatTime(ts: number): string {
  try {
    return new Date(ts).toLocaleString("zh-CN", { hour12: false });
  } catch {
    return "";
  }
}

function WrongBookClient() {
  useNoSiteFooter();
  const router = useRouter();
  const search = useSearchParams();
  const versionParam = search.get("version") as QuestionVersionId | null;
  const bankParam = (search.get("bank") as QuestionBankType | null) ?? "A";
  const version = versionParam || undefined;

  const [loading, setLoading] = useState(true);
  const [bankQuestions, setBankQuestions] = useState<QuestionItem[]>([]);
  const [entries, setEntries] = useState<[string, WrongBookEntry][]>([]);
  const [favKeys, setFavKeys] = useState<Set<string>>(new Set());
  const [clearOpen, setClearOpen] = useState(false);
  const [noticeOpen, setNoticeOpen] = useState(false);
  const [noticeText, setNoticeText] = useState("");

  // 重练状态
  const [drillList, setDrillList] = useState<DrillItem[] | null>(null);
  const [drillIndex, setDrillIndex] = useState(0);
  const [drillSelected, setDrillSelected] = useState<string[]>([]);
  const [drillSubmitted, setDrillSubmitted] = useState(false);
  const [drillResult, setDrillResult] = useState<DrillResult | null>(null);
  const [roundCorrect, setRoundCorrect] = useState(0);
  const [roundWrongItems, setRoundWrongItems] = useState<DrillItem[]>([]);
  // 一轮重练结束后的总结视图（显式状态：最后一题提交后仍先展示题目与解析）
  const [showSummary, setShowSummary] = useState(false);

  const refreshEntries = useCallback(() => {
    setEntries(getUnmastered(bankParam, version));
  }, [bankParam, version]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        // 先完成云端同步，避免读到过期的本地数据
        await initCloudSync();
        const qs = await loadQuestionsWithVersion(version, bankParam, { strict: false });
        if (cancelled) return;
        setBankQuestions(qs);
      } catch {
        // 题库不可用时仍展示错题记录（仅缺少题干）
      } finally {
        if (!cancelled) {
          setEntries(getUnmastered(bankParam, version));
          setFavKeys(loadFavorites(bankParam, version));
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [version, bankParam]);

  // key → 题目映射
  const questionByKey = useMemo(() => {
    const m = new Map<string, QuestionItem>();
    bankQuestions.forEach((q, i) => m.set(questionKey(q, i), q));
    return m;
  }, [bankQuestions]);

  const rows = useMemo(
    () =>
      entries
        .map(([key, entry]) => ({ key, entry, question: questionByKey.get(key) ?? null }))
        .sort((a, b) => b.entry.lastWrongAt - a.entry.lastWrongAt),
    [entries, questionByKey],
  );
  const missingCount = rows.filter((r) => !r.question).length;

  // 题库切换
  function switchBank(next: QuestionBankType) {
    const params = new URLSearchParams();
    if (versionParam) params.set("version", versionParam);
    params.set("bank", next);
    router.replace(`/wrong?${params.toString()}`);
    setBankQuestions([]);
    setLoading(true);
  }

  function startDrill(items: DrillItem[]) {
    if (items.length === 0) return;
    setDrillList(items);
    setDrillIndex(0);
    setDrillSelected([]);
    setDrillSubmitted(false);
    setDrillResult(null);
    setRoundCorrect(0);
    setRoundWrongItems([]);
    setShowSummary(false);
  }

  function startDrillAll() {
    const items = rows
      .filter((r) => r.question)
      .map((r) => ({ question: r.question as QuestionItem, key: r.key }));
    if (items.length === 0) {
      setNoticeText("当前没有待重练的错题");
      setNoticeOpen(true);
      return;
    }
    startDrill(items);
  }

  function handleRemove(key: string) {
    removeEntry(bankParam, version, key);
    refreshEntries();
  }

  function handleClear() {
    clearWrongBook(bankParam, version);
    refreshEntries();
    setClearOpen(false);
  }

  function handleDrillSelect(keys: string[]) {
    if (drillSubmitted) return;
    setDrillSelected(keys);
  }

  function handleDrillSubmit() {
    const item = drillList?.[drillIndex];
    if (!item || drillSubmitted || drillSelected.length === 0) return;
    const ok = judgeAnswer(item.question, drillSelected);
    if (ok) {
      // 答对：自动移出错题本
      recordCorrect(bankParam, version, item.key);
      setRoundCorrect((n) => n + 1);
    } else {
      // 答错：更新记录（次数+1，重新变为未掌握）
      recordWrong(bankParam, version, item.key, drillSelected);
      setRoundWrongItems((arr) => [...arr, item]);
    }
    setDrillSubmitted(true);
    setDrillResult(ok ? "correct" : "wrong");
  }

  function handleDrillToggleFavorite(key: string) {
    toggleFavoriteInStorage(bankParam, version, key);
    setFavKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function handleDrillRedo() {
    setDrillSubmitted(false);
    setDrillResult(null);
    setDrillSelected([]);
  }

  function handleDrillNext() {
    if (!drillList) return;
    if (drillIndex >= drillList.length - 1) {
      handleFinishRound();
      return;
    }
    setDrillIndex((i) => i + 1);
    setDrillSelected([]);
    setDrillSubmitted(false);
    setDrillResult(null);
  }

  /** 一轮重练完成：刷新错题列表并显示总结 */
  function handleFinishRound() {
    refreshEntries();
    setShowSummary(true);
  }

  /** 退出重练视图 */
  function exitDrill() {
    setDrillList(null);
    setDrillIndex(0);
    setDrillSelected([]);
    setDrillSubmitted(false);
    setDrillResult(null);
    setShowSummary(false);
  }

  if (loading) return <div className="p-6">加载中...</div>;

  // ---------- 重练视图 ----------
  if (drillList && drillList.length > 0) {
    const item = drillList[drillIndex];
    const lastQuestion = drillIndex === drillList.length - 1;
    return (
      <div className="container mx-auto px-4 py-6 max-w-4xl space-y-4 pb-24 sm:pb-20">
        <div className="flex items-center justify-between gap-2">
          <Button variant="outline" onClick={exitDrill}>
            返回错题本
          </Button>
          <div className="text-sm text-muted-foreground">
            重练 {drillIndex + 1} / {drillList.length} · 本轮答对 {roundCorrect}
          </div>
        </div>

        {showSummary ? (
          <Card>
            <CardContent className="space-y-3 p-6">
              <div className="text-lg font-semibold">本轮重练完成</div>
              <div className="text-sm text-muted-foreground">
                共 {drillList.length} 题：答对 {roundCorrect} 题，答错 {roundWrongItems.length} 题。
                答对的题目已自动移出错题本。
              </div>
              <div className="flex flex-wrap gap-2">
                {roundWrongItems.length > 0 ? (
                  <Button onClick={() => startDrill(roundWrongItems)}>只练答错的（{roundWrongItems.length} 题）</Button>
                ) : null}
                <Button variant="outline" onClick={exitDrill}>
                  返回错题本
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : (
          <>
            <DrillQuestionCard
              index={drillIndex}
              total={drillList.length}
              question={item.question}
              selected={drillSelected}
              onChange={handleDrillSelect}
              onSubmit={handleDrillSubmit}
              onRedo={handleDrillRedo}
              submitted={drillSubmitted}
              result={drillResult}
              favorite={favKeys.has(item.key)}
              onToggleFavorite={() => handleDrillToggleFavorite(item.key)}
            />
            {drillSubmitted ? <ExplanationCard question={item.question} /> : null}
          </>
        )}

        {!showSummary ? (
          <div className="fixed left-0 right-0 bottom-0 z-40 border-t bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/60" style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
            <div className="container mx-auto max-w-4xl px-4 py-2">
              {drillSubmitted ? (
                <Button className="w-full" onClick={lastQuestion ? handleFinishRound : handleDrillNext}>
                  {lastQuestion ? "完成重练" : "下一题"}
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    );
  }

  // ---------- 列表视图 ----------
  return (
    <div className="container mx-auto px-4 py-6 max-w-4xl space-y-4 pb-24 sm:pb-20">
      <div className="flex items-center justify-between gap-2">
        <Button asChild variant="outline">
          <Link href="/">返回首页</Link>
        </Button>
        <div className="flex items-center gap-1">
          {(["A", "B", "C"] as QuestionBankType[]).map((b) => (
            <Button
              key={b}
              size="sm"
              variant={b === bankParam ? "default" : "ghost"}
              onClick={() => switchBank(b)}
            >
              {b} 类
            </Button>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <BookTitle />
          <Badge variant="secondary">{rows.length} 题待重练</Badge>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" onClick={startDrillAll} disabled={rows.length === 0}>
            <RefreshCw className="mr-1 h-3.5 w-3.5" />
            重练全部
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={rows.length === 0}
            onClick={() => setClearOpen(true)}
          >
            <Trash2 className="mr-1 h-3.5 w-3.5" />
            清空
          </Button>
        </div>
      </div>

      {rows.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center text-muted-foreground">
            错题本是空的。去「开始练习」刷题，答错的题目会自动收录到这里。
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {rows.map((row, i) => (
            <Card key={row.key}>
              <CardContent className="space-y-2 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="text-sm font-medium leading-6">
                    <span className="text-muted-foreground mr-2">{i + 1}.</span>
                    {row.question ? row.question.question : "（题目不在当前题库中）"}
                  </div>
                  <Badge variant="destructive" className="shrink-0">错 {row.entry.wrongCount} 次</Badge>
                </div>
                {row.question ? (
                  <div className="text-xs text-muted-foreground">
                    正确答案：{row.question.answer_keys.join("、")}
                    {row.entry.lastWrongAnswer.length > 0 ? ` · 上次作答：${row.entry.lastWrongAnswer.join("、") || "未作答"}` : ""}
                  </div>
                ) : null}
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-muted-foreground">最后答错：{formatTime(row.entry.lastWrongAt)}</span>
                  <div className="flex items-center gap-2">
                    {row.question ? (
                      <Button size="sm" variant="outline" onClick={() => startDrill([{ question: row.question as QuestionItem, key: row.key }])}>
                        重练此题
                      </Button>
                    ) : null}
                    <Button size="sm" variant="ghost" onClick={() => handleRemove(row.key)}>
                      移除
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {missingCount > 0 ? (
        <div className="text-xs text-muted-foreground">另有 {missingCount} 条错题记录不在当前题库中，可能来自旧版本题库。</div>
      ) : null}

      <Dialog open={clearOpen} onOpenChange={setClearOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>清空错题本</DialogTitle>
            <DialogDescription>
              将删除 {bankParam} 类题库的全部 {rows.length} 条错题记录，此操作不可恢复。
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setClearOpen(false)}>取消</Button>
            <Button variant="destructive" onClick={handleClear}>确认清空</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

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

function BookTitle() {
  return <span className="text-lg font-semibold">错题本</span>;
}

export default function WrongBookPage() {
  return (
    <Suspense fallback={<div className="p-6">加载中...</div>}>
      <WrongBookClient />
    </Suspense>
  );
}

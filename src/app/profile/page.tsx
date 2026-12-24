"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CloudUpload, RefreshCw, Trash2, User } from "lucide-react";
import {
  flushNow,
  initCloudSync,
  syncNow,
  storageKeyOf,
  type SyncTarget,
} from "@/lib/cloud-sync";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type CloudEntry = { ns: string; key: string; value: string; updatedAt: number };

type SectionStat = {
  ns: string;
  label: string;
  icon: "drill" | "practice" | "wrongbook" | "favorites" | "exam" | "prefs";
  items: { title: string; detail: string; updatedAt: number }[];
};

function formatTime(ts: number): string {
  try {
    return new Date(ts).toLocaleString("zh-CN", { hour12: false });
  } catch {
    return "-";
  }
}

function safeParse<T>(value: string): T | null {
  try {
    return JSON.parse(value) as T;
  } catch {
    return null;
  }
}

const NS_LABELS: Record<string, string> = {
  drill: "✍️ 练习进度",
  practice: "📖 学习进度",
  wrongbook: "📕 错题本",
  favorites: "⭐ 收藏",
  exam: "📝 考试进度",
  prefs: "⚙️ 偏好设置",
};

function statFor(ns: string, key: string, value: string): { title: string; detail: string } {
  const o = safeParse<Record<string, unknown>>(value);
  if (!o) return { title: key, detail: "无法解析的内容" };
  switch (ns) {
    case "drill": {
      const results = Array.isArray(o.resultsByPosition) ? (o.resultsByPosition as unknown[]) : [];
      const done = results.filter(Boolean).length;
      const correct = results.filter((r) => r === "correct").length;
      const scope = typeof o.scope === "string" ? o.scope : "all";
      const order = typeof o.order === "string" ? (o.order === "random" ? "随机" : "顺序") : "顺序";
      return {
        title: `${key}（${scope === "all" ? "全部题目" : scope === "undone" ? "只练未做" : scope === "wrong" ? "只练错题" : "只练收藏"}·${order}）`,
        detail: `已判题 ${done} / ${results.length} · 答对 ${correct} · 正确率 ${done > 0 ? Math.round((correct / done) * 100) : 0}%`,
      };
    }
    case "practice": {
      const answers = Array.isArray(o.answersByPosition) ? (o.answersByPosition as unknown[]) : [];
      const answered = answers.filter(Boolean).length;
      return {
        title: `${key}`,
        detail: `已作答 ${answered} / ${answers.length}`,
      };
    }
    case "wrongbook": {
      const entries = (o.entries ?? {}) as Record<string, { wrongCount?: number; masteredAt?: number; lastWrongAt?: number }>;
      const all = Object.values(entries);
      const unmastered = all.filter((e) => !e.masteredAt || (e.lastWrongAt ?? 0) > e.masteredAt).length;
      const totalWrong = all.reduce((sum, e) => sum + (e.wrongCount ?? 0), 0);
      return {
        title: `${key}`,
        detail: `待重练 ${unmastered} 题 · 累计答错 ${totalWrong} 次`,
      };
    }
    case "favorites": {
      const entries = (o.entries ?? {}) as Record<string, { addedAt?: number; removedAt?: number }>;
      const all = Object.values(entries);
      const active = all.filter((e) => !e.removedAt || e.removedAt <= (e.addedAt ?? 0)).length;
      return { title: `${key}`, detail: `已收藏 ${active} 题` };
    }
    case "exam": {
      const answers = Array.isArray(o.answersByPosition) ? (o.answersByPosition as unknown[]) : [];
      const answered = answers.filter(Boolean).length;
      return { title: `${key}`, detail: `考试进行中 · 已作答 ${answered} / ${answers.length}` };
    }
    default:
      return { title: key, detail: `${value.length} 字符` };
  }
}

function ProfileClient() {
  const search = useSearchParams();
  // 保留查询参数习惯（version/bank），页面本身展示全部题库数据
  void search;

  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState<string | null>(null);
  const [sections, setSections] = useState<SectionStat[]>([]);
  const [entryCount, setEntryCount] = useState(0);
  const [lastUpdated, setLastUpdated] = useState(0);
  const [cloudAvailable, setCloudAvailable] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string>("");
  const [clearOpen, setClearOpen] = useState(false);

  const loadFromCloud = useCallback(async () => {
    const [meRes, kvRes] = await Promise.all([
      fetch("/api/me", { credentials: "include" }),
      fetch("/api/kv", { credentials: "include" }),
    ]);
    if (!meRes.ok || !kvRes.ok) {
      setCloudAvailable(false);
      setEmail(null);
      return;
    }
    const me = (await meRes.json()) as { user?: string };
    const kv = (await kvRes.json()) as { entries?: CloudEntry[] };
    setCloudAvailable(true);
    setEmail(me.user ?? null);

    const byNs = new Map<string, SectionStat>();
    let count = 0;
    let latest = 0;
    for (const e of kv.entries ?? []) {
      count++;
      latest = Math.max(latest, e.updatedAt);
      let stat = byNs.get(e.ns);
      if (!stat) {
        stat = { ns: e.ns, label: NS_LABELS[e.ns] ?? e.ns, icon: "prefs", items: [] };
        byNs.set(e.ns, stat);
      }
      const { title, detail } = statFor(e.ns, e.key, e.value);
      stat.items.push({ title, detail, updatedAt: e.updatedAt });
    }
    const nsOrder = ["drill", "practice", "wrongbook", "favorites", "exam", "prefs"];
    setSections(
      nsOrder
        .map((ns) => byNs.get(ns))
        .filter((s): s is SectionStat => !!s)
        .map((s) => ({
          ...s,
          items: s.items.sort((a, b) => b.updatedAt - a.updatedAt),
        })),
    );
    setEntryCount(count);
    setLastUpdated(latest);
  }, []);

  useEffect(() => {
    const run = async () => {
      try {
        await initCloudSync();
        await loadFromCloud();
      } catch {
        setCloudAvailable(false);
      } finally {
        setLoading(false);
      }
    };
    void run();
  }, [loadFromCloud]);

  async function handleSync() {
    setSyncing(true);
    try {
      const result = await syncNow();
      await loadFromCloud();
      if (result) {
        setSyncNotice(
          result.pushed > 0
            ? `同步完成：本地上推 ${result.pushed} 项${result.overwrittenKeys.length > 0 ? `，云端恢复 ${result.overwrittenKeys.length} 项` : ""}`
            : result.overwrittenKeys.length > 0
              ? `同步完成：云端恢复 ${result.overwrittenKeys.length} 项（建议刷新相关页面）`
              : "已是最新状态",
        );
      } else {
        setSyncNotice("同步进行中，请稍后");
      }
    } finally {
      setSyncing(false);
    }
  }

  async function handleClearCloud() {
    try {
      const res = await fetch("/api/kv", {
        method: "GET",
        credentials: "include",
      });
      if (!res.ok) return;
      const kv = (await res.json()) as { entries?: { ns: string; key: string }[] };
      const targets: SyncTarget[] = (kv.entries ?? []).map((e) => ({ ns: e.ns, key: e.key }));
      if (targets.length === 0) {
        setClearOpen(false);
        setSyncNotice("云端已经是空的");
        return;
      }
      // 先冲刷本地待推送队列，避免清空后被回推
      await flushNow(false);
      const delRes = await fetch("/api/kv", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entries: targets }),
        credentials: "include",
      });
      if (delRes.ok) {
        // 清除本地同步键与时间戳索引，防止下次打开被回推
        clearLocalSyncData(targets);
        setSyncNotice(`已清空云端 ${targets.length} 项数据（本地也已清除）`);
        await loadFromCloud();
      }
      setClearOpen(false);
    } catch {
      setClearOpen(false);
    }
  }

  return (
    <div className="container mx-auto px-4 py-6 max-w-3xl space-y-4 pb-16">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button asChild variant="outline">
          <Link href="/">返回首页</Link>
        </Button>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => void flushNow(true).then(() => loadFromCloud())}>
            <RefreshCw className="mr-1 h-3.5 w-3.5" />
            刷新
          </Button>
          <Button size="sm" onClick={() => void handleSync()} disabled={syncing || !cloudAvailable}>
            <CloudUpload className="mr-1 h-3.5 w-3.5" />
            {syncing ? "同步中..." : "立即同步"}
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <User className="h-5 w-5" />
            个人信息
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {loading ? (
            <div className="text-sm text-muted-foreground">加载中...</div>
          ) : cloudAvailable && email ? (
            <>
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
                  <User className="h-5 w-5 text-primary" />
                </div>
                <div>
                  <div className="text-sm font-medium break-all">{email}</div>
                  <div className="text-xs text-muted-foreground">通过 Cloudflare Access 登录 · 数据按账号隔离存储在 D1</div>
                </div>
              </div>
              <Separator />
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">云端数据</span>
                <span>
                  {entryCount} 项{lastUpdated > 0 ? ` · 最后更新 ${formatTime(lastUpdated)}` : ""}
                </span>
              </div>
            </>
          ) : (
            <div className="text-sm text-muted-foreground">
              未连接云端服务（本地开发模式，或尚未通过 Cloudflare Access 登录）。当前数据仅保存在本设备浏览器中。
            </div>
          )}
          {syncNotice ? <div className="text-xs text-muted-foreground">{syncNotice}</div> : null}
        </CardContent>
      </Card>

      {sections.map((section) => (
        <Card key={section.ns}>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              {section.label}
              <Badge variant="secondary">{section.items.length} 项</Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {section.items.map((item) => (
              <div key={`${section.ns}-${item.title}`} className="rounded-md border p-3">
                <div className="text-sm font-medium">{item.title}</div>
                <div className="mt-1 text-xs text-muted-foreground">
                  {item.detail}
                  {item.updatedAt > 0 ? ` · 更新于 ${formatTime(item.updatedAt)}` : ""}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      ))}

      {cloudAvailable ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base text-destructive">危险操作</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <p className="text-sm text-muted-foreground">
              清空云端数据会删除该账号在 D1 中的全部同步记录（本设备数据同时清除），各设备将回到独立本地状态。此操作不可恢复。
            </p>
            <Button variant="destructive" size="sm" onClick={() => setClearOpen(true)}>
              <Trash2 className="mr-1 h-3.5 w-3.5" />
              清空云端数据
            </Button>
          </CardContent>
        </Card>
      ) : null}

      <Dialog open={clearOpen} onOpenChange={setClearOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>清空云端数据</DialogTitle>
            <DialogDescription>
              将删除 {email ?? "当前账号"} 在云端 D1 中的全部 {entryCount} 项同步数据，并清除本设备对应数据。此操作不可恢复，确定继续吗？
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setClearOpen(false)}>取消</Button>
            <Button variant="destructive" onClick={() => void handleClearCloud()}>确认清空</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </div>
  );
}

/** 清除本地同步键与时间戳索引 */
function clearLocalSyncData(targets: SyncTarget[]) {
  try {
    window.localStorage.removeItem("cloudsync:ts");
    for (const t of targets) {
      window.localStorage.removeItem(storageKeyOf(t));
    }
  } catch {
    // ignore
  }
}

export default function ProfilePage() {
  return (
    <Suspense fallback={<div className="p-6">加载中...</div>}>
      <ProfileClient />
    </Suspense>
  );
}

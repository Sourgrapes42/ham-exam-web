/**
 * 云端同步（Cloudflare D1，按 CF Access 身份隔离）
 *
 * 多设备同步策略（时间戳一律使用服务端时钟，规避设备时钟偏差）：
 *  - wrongbook / favorites：服务端字段级合并（错误次数取最大、收藏增删可传播）
 *  - drill / practice / exam：服务端按已完成题数比较，进度大者赢，防止倒退
 *  - prefs 等：后来者赢
 *  - 键删除写墓碑：「清空 / 重开」跨设备生效；本地较新时回推并清除墓碑
 *
 * 流程：
 *  - initCloudSync()：页面数据加载前调用（幂等）。拉取云端 → 云端较新覆盖本地
 *    （派发 cloudsync:overwritten 提示刷新）、本地较新或云端缺失则回推本地。
 *  - installStorageSyncHook()：拦截 localStorage.setItem/removeItem，
 *    同步键写入自动防抖批量推送。
 *
 * API 不可用（本地 dev、未登录、离线）时静默降级为纯本地存储。
 */

const TS_INDEX_KEY = "cloudsync:ts";
const API_PATH = "/api/kv";
const PUSH_DEBOUNCE_MS = 900;
const KEEPALIVE_BODY_LIMIT = 60_000;

export type SyncTarget = { ns: string; key: string };

// 固定的偏好键（无版本/题库维度）
const PREFS_KEYS = new Set(["drill:autoNext", "drill:lastOrder", "practice:lastMode"]);

// 动态键前缀规则（fullKey: 以完整 storageKey 作为 ns=prefs 下的 key）
const PREFIX_RULES: { prefix: string; ns: string; fullKey?: boolean }[] = [
  { prefix: "drill:noResumePrompt:", ns: "prefs", fullKey: true },
  { prefix: "practice:noResumePrompt:", ns: "prefs", fullKey: true },
  { prefix: "drill:", ns: "drill" },
  { prefix: "practice:", ns: "practice" },
  { prefix: "wrongbook:", ns: "wrongbook" },
  { prefix: "favorites:", ns: "favorites" },
  { prefix: "exam:savedState:", ns: "exam" },
];

const NS_TO_PREFIX: Record<string, string> = {
  drill: "drill:",
  practice: "practice:",
  wrongbook: "wrongbook:",
  favorites: "favorites:",
  exam: "exam:savedState:",
};

/** localStorage key → 云端 (ns, key)；不参与同步的键返回 null */
export function toSyncTarget(storageKey: string): SyncTarget | null {
  if (storageKey === TS_INDEX_KEY) return null;
  if (PREFS_KEYS.has(storageKey)) return { ns: "prefs", key: storageKey };
  for (const rule of PREFIX_RULES) {
    if (storageKey.startsWith(rule.prefix) && storageKey.length > rule.prefix.length) {
      return rule.fullKey
        ? { ns: rule.ns, key: storageKey }
        : { ns: rule.ns, key: storageKey.slice(rule.prefix.length) };
    }
  }
  return null;
}

export function storageKeyOf(target: SyncTarget): string {
  if (target.ns === "prefs") return target.key;
  const prefix = NS_TO_PREFIX[target.ns];
  return prefix ? `${prefix}${target.key}` : target.key;
}

// ---------- 本地时间戳索引（记录服务端时间戳，用于比较新旧） ----------

type TsIndex = Record<string, number>;

function readTsIndex(): TsIndex {
  try {
    const raw = window.localStorage.getItem(TS_INDEX_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as TsIndex;
  } catch {
    return {};
  }
}

function writeTsIndex(index: TsIndex) {
  try {
    origStorage.setItem.call(window.localStorage, TS_INDEX_KEY, JSON.stringify(index));
  } catch {
    // ignore
  }
}

// ---------- 原始 Storage 方法（绕过拦截使用） ----------

const origStorage: Pick<Storage, "getItem" | "setItem" | "removeItem"> =
  typeof window === "undefined"
    ? { getItem: () => null, setItem: () => undefined, removeItem: () => undefined }
    : {
        getItem: Storage.prototype.getItem,
        setItem: Storage.prototype.setItem,
        removeItem: Storage.prototype.removeItem,
      };

function collectLocalSyncKeys(): string[] {
  const keys: string[] = [];
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (key && toSyncTarget(key)) keys.push(key);
    }
  } catch {
    // ignore
  }
  return keys;
}

// ---------- 推送队列 ----------

type PushEntry = SyncTarget & { value: string };

const pendingPuts = new Map<string, PushEntry>();
const pendingDeletes = new Map<string, SyncTarget>();
let flushTimer: number | null = null;
let flushBusy = false;
let pullBusy = false;

function enqueuePut(target: SyncTarget, value: string) {
  const storageKey = storageKeyOf(target);
  pendingDeletes.delete(storageKey);
  pendingPuts.set(storageKey, { ...target, value });
  scheduleFlush();
}

function enqueueDelete(target: SyncTarget) {
  const storageKey = storageKeyOf(target);
  pendingPuts.delete(storageKey);
  pendingDeletes.set(storageKey, target);
  scheduleFlush();
}

function scheduleFlush() {
  if (flushTimer !== null || flushBusy) return;
  flushTimer = window.setTimeout(() => {
    flushTimer = null;
    void flushNow(false);
  }, PUSH_DEBOUNCE_MS);
}

async function putEntries(entries: PushEntry[], keepalive: boolean): Promise<boolean> {
  // 时间戳由服务端生成（服务端时钟权威，规避多设备时钟偏差）
  const body = JSON.stringify({
    entries: entries.map((e) => ({ ns: e.ns, key: e.key, value: e.value })),
  });
  const res = await fetch(API_PATH, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body,
    credentials: "include",
    keepalive: keepalive && body.length < KEEPALIVE_BODY_LIMIT,
  });
  if (!res.ok) return false;
  const data = (await res.json()) as { entries?: { ns: string; key: string; updatedAt: number }[] };
  const index = readTsIndex();
  for (const e of data.entries ?? []) {
    index[storageKeyOf(e)] = e.updatedAt;
  }
  writeTsIndex(index);
  return true;
}

async function deleteEntries(targets: SyncTarget[], keepalive: boolean): Promise<boolean> {
  const body = JSON.stringify({ entries: targets });
  const res = await fetch(API_PATH, {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body,
    credentials: "include",
    keepalive: keepalive && body.length < KEEPALIVE_BODY_LIMIT,
  });
  return res.ok;
}

/** 立即推送待同步队列（页面隐藏/卸载时 keepalive=true） */
export async function flushNow(keepalive = false): Promise<void> {
  if (flushBusy) return;
  if (pendingPuts.size === 0 && pendingDeletes.size === 0) return;
  flushBusy = true;
  const puts = [...pendingPuts.values()];
  const deletes = [...pendingDeletes.values()];
  pendingPuts.clear();
  pendingDeletes.clear();
  try {
    if (puts.length > 0) {
      const ok = await putEntries(puts, keepalive);
      if (!ok) {
        // 失败回队（期间若有新写入以队列中的新值为准）
        for (const e of puts) {
          if (!pendingPuts.has(storageKeyOf(e))) pendingPuts.set(storageKeyOf(e), e);
        }
      }
    }
    if (deletes.length > 0) {
      const ok = await deleteEntries(deletes, keepalive);
      if (!ok) {
        for (const t of deletes) {
          if (!pendingDeletes.has(storageKeyOf(t))) pendingDeletes.set(storageKeyOf(t), t);
        }
      }
    }
  } catch {
    // 离线等异常：回队，等待下一次触发
    for (const e of puts) {
      if (!pendingPuts.has(storageKeyOf(e))) pendingPuts.set(storageKeyOf(e), e);
    }
    for (const t of deletes) {
      if (!pendingDeletes.has(storageKeyOf(t))) pendingDeletes.set(storageKeyOf(t), t);
    }
  } finally {
    flushBusy = false;
  }
}

// ---------- 拉取合并 ----------

let initPromise: Promise<void> | null = null;
let installed = false;

/**
 * 页面读取本地数据之前调用（幂等）：
 * 拉取云端 → 云端较新则覆盖本地（并派发 cloudsync:overwritten），本地较新则回推。
 */
export function initCloudSync(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (initPromise) return initPromise;
  initPromise = pullNow()
    .then(() => undefined)
    .catch(() => {
      // API 不可用（本地开发 / 未登录 / 网络异常）：静默降级为纯本地
    });
  return initPromise;
}

async function pullNow(): Promise<SyncResult> {
  if (pullBusy) return { overwrittenKeys: [], pushed: 0 };
  pullBusy = true;
  try {
    const res = await fetch(API_PATH, { credentials: "include" });
    if (!res.ok) return { overwrittenKeys: [], pushed: 0 }; // 401 未通过 Access、404 本地开发等
    const data = (await res.json()) as {
      entries?: { ns: string; key: string; value: string; updatedAt: number }[];
      tombstones?: { ns: string; key: string; deletedAt: number }[];
    };
    const entries = data.entries ?? [];

    const index = readTsIndex();
    const overwrittenKeys: string[] = [];
    const cloudKeys = new Set<string>();

    for (const e of entries) {
      const storageKey = storageKeyOf(e);
      cloudKeys.add(storageKey);
      const localTs = index[storageKey] ?? 0;
      const localValue = origStorage.getItem.call(window.localStorage, storageKey);
      if (e.updatedAt > localTs && localValue !== e.value) {
        // 云端较新：覆盖本地（绕过写拦截，避免回推）
        origStorage.setItem.call(window.localStorage, storageKey, e.value);
        overwrittenKeys.push(storageKey);
      }
      if (e.updatedAt > (index[storageKey] ?? 0)) index[storageKey] = e.updatedAt;
    }

    // 墓碑：其他设备的删除（清空错题本 / 重开练习等）跨设备传播
    for (const t of data.tombstones ?? []) {
      const storageKey = storageKeyOf(t);
      if (cloudKeys.has(storageKey)) continue; // 数据行与墓碑互斥，保险跳过
      cloudKeys.add(storageKey);
      const localTs = index[storageKey] ?? 0;
      if (t.deletedAt > localTs) {
        if (origStorage.getItem.call(window.localStorage, storageKey) !== null) {
          origStorage.removeItem.call(window.localStorage, storageKey);
          overwrittenKeys.push(storageKey);
        }
        if (t.deletedAt > (index[storageKey] ?? 0)) index[storageKey] = t.deletedAt;
      }
      // localTs > deletedAt：本地删除后又写入新数据，走下方回推（回推会清除墓碑）
    }

    // 云端缺失而本地存在的键（新设备 / 墓碑之后重新写入）：回推本地
    const toPush: PushEntry[] = [];
    for (const storageKey of collectLocalSyncKeys()) {
      if (cloudKeys.has(storageKey)) continue;
      const target = toSyncTarget(storageKey);
      const value = origStorage.getItem.call(window.localStorage, storageKey);
      if (target && value != null) {
        toPush.push({ ...target, value });
      }
    }

    writeTsIndex(index);
    if (toPush.length > 0) await putEntries(toPush, false);

    if (overwrittenKeys.length > 0) {
      window.dispatchEvent(new CustomEvent("cloudsync:overwritten", { detail: { keys: overwrittenKeys } }));
    }
    return { overwrittenKeys, pushed: toPush.length };
  } finally {
    pullBusy = false;
  }
}

export type SyncResult = { overwrittenKeys: string[]; pushed: number };

/**
 * 手动同步：先推送待写队列，再拉取合并。个人信息页等场景使用（可重复调用）。
 */
export async function syncNow(): Promise<SyncResult | null> {
  if (typeof window === "undefined") return null;
  await flushNow(false);
  if (pullBusy) return null;
  try {
    return await pullNow();
  } catch {
    return null;
  }
}

/**
 * 拦截 Storage 写入，使所有同步键的变更自动进入推送队列。
 * 在布局层挂载一次即可。
 */
export function installStorageSyncHook(): void {
  if (installed || typeof window === "undefined") return;
  installed = true;
  const proto = Storage.prototype;
  const origSet = proto.setItem;
  const origRemove = proto.removeItem;
  proto.setItem = function (key: string, value: string) {
    origSet.call(this, key, value);
    const target = toSyncTarget(key);
    if (target) enqueuePut(target, value);
  };
  proto.removeItem = function (key: string) {
    origRemove.call(this, key);
    const target = toSyncTarget(key);
    if (target) enqueueDelete(target);
  };
}

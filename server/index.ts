/**
 * 数据同步 API（CF Workers + D1）
 *
 * 身份来源：Cloudflare Access 注入的 Cf-Access-Jwt-Assertion 请求头。
 * 站点经 Access 保护后，凡能到达本 worker 的请求都已通过 Access 网关验证；
 * 配置 ACCESS_TEAM_DOMAIN 与 ACCESS_AUD 后会对 JWT 验签（推荐），
 * 未配置时仅解码 payload 取身份。
 *
 * 多设备合并策略（时间戳一律使用服务端时钟，规避设备时钟偏差）：
 *   - wrongbook（错题本）：字段级合并——错误次数/最后答错时间取最大，
 *     掌握状态按「最后答错时间是否晚于掌握时间」推导
 *   - favorites（收藏）：addedAt/removedAt 各取最大，增删均可跨设备传播
 *   - drill/practice/exam（进度）：按已完成题数比较，进度大者赢，防止倒退；
     相等时后来者赢
 *   - prefs 及其他：后来者赢
 *   - 键删除写入墓碑（user_kv_tombstones），使「清空/重开」跨设备生效；
     本地数据晚于墓碑时回推并清除墓碑
 *
 * 接口：
 *   GET    /api/kv   → { entries: [{ ns, key, value, updatedAt }], tombstones: [{ ns, key, deletedAt }] }
 *   PUT    /api/kv   ← { entries: [{ ns, key, value }] }（服务端合并 + 服务端时间戳）
 *   DELETE /api/kv   ← { entries: [{ ns, key }] }（写墓碑）
 *   GET    /api/me   → { user }
 */

interface D1Result<T = unknown> {
  results?: T[];
  success: boolean;
  meta?: unknown;
}

interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = unknown>(): Promise<T | null>;
  run<T = unknown>(): Promise<D1Result<T>>;
  all<T = unknown>(): Promise<D1Result<T>>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch<T = unknown>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]>;
}

interface Env {
  DB: D1Database;
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_AUD?: string;
}

const MAX_ENTRIES = 100;
const MAX_NS_LEN = 32;
const MAX_KEY_LEN = 200;
const MAX_VALUE_LEN = 600_000; // ~600KB per entry
const JSON_HEADERS = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };

const PROGRESS_NS = new Set(["drill", "practice", "exam"]);

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
}

// ---------- JWT（CF Access） ----------

function base64UrlDecodeToString(input: string): string {
  let b64 = input.replace(/-/g, "+").replace(/_/g, "/");
  const pad = b64.length % 4;
  if (pad) b64 += "=".repeat(4 - pad);
  return atob(b64);
}

function base64UrlDecodeToBytes(input: string): Uint8Array<ArrayBuffer> {
  const raw = base64UrlDecodeToString(input);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    return JSON.parse(base64UrlDecodeToString(parts[1])) as Record<string, unknown>;
  } catch {
    return null;
  }
}

async function verifyAccessJwt(
  token: string,
  env: Env,
): Promise<Record<string, unknown> | null> {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  let header: { kid?: string };
  try {
    header = JSON.parse(base64UrlDecodeToString(parts[0])) as { kid?: string };
  } catch {
    return null;
  }

  let jwks: { keys: (JsonWebKey & { kid?: string })[] };
  try {
    const res = await fetch(`https://${env.ACCESS_TEAM_DOMAIN}/cdn-cgi/access/certs`);
    if (!res.ok) return null;
    jwks = (await res.json()) as { keys: (JsonWebKey & { kid?: string })[] };
  } catch {
    return null;
  }
  const jwk = jwks.keys.find((k) => k.kid === header.kid && (!k.alg || k.alg === "RS256"));
  if (!jwk) return null;

  let key: CryptoKey;
  try {
    key = await crypto.subtle.importKey(
      "jwk",
      jwk,
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"],
    );
  } catch {
    return null;
  }

  const ok = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5",
    key,
    base64UrlDecodeToBytes(parts[2]),
    new TextEncoder().encode(`${parts[0]}.${parts[1]}`),
  );
  if (!ok) return null;

  const payload = decodeJwtPayload(token);
  if (!payload) return null;
  if (env.ACCESS_AUD && payload.aud !== env.ACCESS_AUD) return null;
  const exp = typeof payload.exp === "number" ? payload.exp : 0;
  if (exp > 0 && Math.floor(Date.now() / 1000) > exp) return null;
  return payload;
}

async function getUserId(request: Request, env: Env): Promise<string | null> {
  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!token) return null;
  const verify = !!(env.ACCESS_TEAM_DOMAIN && env.ACCESS_AUD);
  const payload = verify ? await verifyAccessJwt(token, env) : decodeJwtPayload(token);
  if (!payload) return null;
  const email = payload.email;
  const sub = payload.sub;
  if (typeof email === "string" && email.length > 0) return email;
  if (typeof sub === "string" && sub.length > 0) return sub;
  return null;
}

// ---------- 合并逻辑 ----------

function parseJsonSafe<T>(value: string): T | null {
  try {
    return JSON.parse(value) as T;
  } catch {
    return null;
  }
}

type WrongBookEntry = {
  wrongCount?: number;
  lastWrongAt?: number;
  lastWrongAnswer?: string[];
  masteredAt?: number;
};

type WrongBookShape = { entries?: Record<string, WrongBookEntry> };

export function mergeWrongBook(a: string, b: string): string {
  const pa = parseJsonSafe<WrongBookShape>(a);
  const pb = parseJsonSafe<WrongBookShape>(b);
  if (!pa?.entries) return b;
  if (!pb?.entries) return a;

  const entries: Record<string, WrongBookEntry> = { ...pa.entries };
  for (const [key, eb] of Object.entries(pb.entries)) {
    const ea = entries[key];
    if (!ea) {
      entries[key] = eb;
      continue;
    }
    const wrongCount = Math.max(ea.wrongCount ?? 0, eb.wrongCount ?? 0);
    const lastWrongAt = Math.max(ea.lastWrongAt ?? 0, eb.lastWrongAt ?? 0);
    const lastWrongAnswer =
      (eb.lastWrongAt ?? 0) >= (ea.lastWrongAt ?? 0)
        ? eb.lastWrongAnswer ?? []
        : ea.lastWrongAnswer ?? [];
    // 掌握状态：取较晚的掌握时间；若合并后最后答错时间更晚，则视为重新答错（未掌握）
    const masteredCandidates = [ea.masteredAt, eb.masteredAt].filter(
      (v): v is number => typeof v === "number",
    );
    let masteredAt: number | undefined;
    if (masteredCandidates.length > 0) {
      const latest = Math.max(...masteredCandidates);
      if (latest >= lastWrongAt) masteredAt = latest;
    }
    entries[key] = {
      wrongCount,
      lastWrongAt,
      lastWrongAnswer,
      ...(masteredAt !== undefined ? { masteredAt } : {}),
    };
  }
  return JSON.stringify({ version: 1, entries });
}

type FavEntry = { addedAt?: number; removedAt?: number };
type FavShape = { version?: number; entries?: Record<string, FavEntry>; keys?: string[] };

function normalizeFavEntries(shape: FavShape): Record<string, FavEntry> {
  if (shape.entries) return shape.entries;
  const out: Record<string, FavEntry> = {};
  for (const key of shape.keys ?? []) out[key] = { addedAt: 0 };
  return out;
}

export function mergeFavorites(a: string, b: string): string {
  const pa = parseJsonSafe<FavShape>(a);
  const pb = parseJsonSafe<FavShape>(b);
  if (!pa) return b;
  if (!pb) return a;

  const entries: Record<string, FavEntry> = { ...normalizeFavEntries(pa) };
  for (const [key, fb] of Object.entries(normalizeFavEntries(pb))) {
    const fa = entries[key];
    if (!fa) {
      entries[key] = fb;
      continue;
    }
    const addedAt = Math.max(fa.addedAt ?? 0, fb.addedAt ?? 0);
    const removedAt = Math.max(fa.removedAt ?? 0, fb.removedAt ?? 0);
    entries[key] = {
      addedAt,
      ...(removedAt > 0 ? { removedAt } : {}),
    };
  }
  return JSON.stringify({ version: 2, entries });
}

export function progressOf(ns: string, value: string): number {
  const o = parseJsonSafe<Record<string, unknown>>(value);
  if (!o) return -1;
  const field = ns === "drill" ? "resultsByPosition" : "answersByPosition";
  const arr = o[field];
  if (!Array.isArray(arr)) return -1;
  return arr.filter(Boolean).length;
}

export function mergeValues(
  ns: string,
  existingValue: string | null,
  incomingValue: string,
): string {
  if (existingValue === null) return incomingValue;
  if (ns === "wrongbook") return mergeWrongBook(existingValue, incomingValue);
  if (ns === "favorites") return mergeFavorites(existingValue, incomingValue);
  if (PROGRESS_NS.has(ns)) {
    // 进度大者赢，防止多设备交替刷题时进度倒退；相等时后来者赢
    const pExisting = progressOf(ns, existingValue);
    const pIncoming = progressOf(ns, incomingValue);
    if (pExisting > pIncoming) return existingValue;
    return incomingValue;
  }
  return incomingValue;
}

// ---------- 请求处理 ----------

function isValidEntry(e: unknown): e is { ns: string; key: string; value?: string } {
  if (typeof e !== "object" || e === null) return false;
  const o = e as Record<string, unknown>;
  return typeof o.ns === "string" && typeof o.key === "string";
}

type RequestEntry = { ns: string; key: string; value: string };
type DeleteEntry = { ns: string; key: string };

function collectValidEntries(rawEntries: unknown[], opts: { requireValue: true }): RequestEntry[];
function collectValidEntries(rawEntries: unknown[], opts: { requireValue: false }): DeleteEntry[];
function collectValidEntries(
  rawEntries: unknown[],
  opts: { requireValue: boolean },
): (RequestEntry | DeleteEntry)[] {
  const out: (RequestEntry | DeleteEntry)[] = [];
  for (const raw of rawEntries) {
    if (!isValidEntry(raw)) continue;
    const { ns, key } = raw;
    if (!ns || !key || ns.length > MAX_NS_LEN || key.length > MAX_KEY_LEN) continue;
    if (opts.requireValue) {
      const value = typeof raw.value === "string" ? raw.value : "";
      if (value.length === 0 || value.length > MAX_VALUE_LEN) continue;
      out.push({ ns, key, value });
    } else {
      out.push({ ns, key });
    }
  }
  return out;
}

async function readBodyEntries(request: Request): Promise<unknown[] | null> {
  try {
    const body = (await request.json()) as { entries?: unknown[] };
    return Array.isArray(body.entries) ? body.entries : [];
  } catch {
    return null;
  }
}

async function handleGet(request: Request, env: Env, user: string): Promise<Response> {
  const dataResult = await env.DB.prepare(
    "SELECT ns, key, value, updated_at FROM user_kv WHERE user_id = ?",
  )
    .bind(user)
    .all<{ ns: string; key: string; value: string; updated_at: number }>();
  const tombstoneResult = await env.DB.prepare(
    "SELECT ns, key, deleted_at FROM user_kv_tombstones WHERE user_id = ?",
  )
    .bind(user)
    .all<{ ns: string; key: string; deleted_at: number }>();

  return json({
    entries: (dataResult.results ?? []).map((r) => ({
      ns: r.ns,
      key: r.key,
      value: r.value,
      updatedAt: r.updated_at,
    })),
    tombstones: (tombstoneResult.results ?? []).map((r) => ({
      ns: r.ns,
      key: r.key,
      deletedAt: r.deleted_at,
    })),
  });
}

async function handlePut(request: Request, env: Env, user: string): Promise<Response> {
  const rawEntries = await readBodyEntries(request);
  if (rawEntries === null) return json({ error: "invalid json" }, 400);
  if (rawEntries.length > MAX_ENTRIES) return json({ error: "too many entries" }, 413);
  const valid = collectValidEntries(rawEntries, { requireValue: true });
  if (valid.length === 0) return json({ error: "no valid entries" }, 400);

  const serverNow = Date.now();

  // 读取现有值
  const conditions = valid.map(() => "(ns = ? AND key = ?)").join(" OR ");
  const binds: unknown[] = [user];
  for (const e of valid) binds.push(e.ns, e.key);
  const existingResult = await env.DB.prepare(
    `SELECT ns, key, value, updated_at FROM user_kv WHERE user_id = ? AND (${conditions})`,
  )
    .bind(...binds)
    .all<{ ns: string; key: string; value: string; updated_at: number }>();
  const existingMap = new Map<string, { value: string; updatedAt: number }>();
  for (const row of existingResult.results ?? []) {
    existingMap.set(`${row.ns}\u0000${row.key}`, { value: row.value, updatedAt: row.updated_at });
  }

  // 逐条合并（服务端时钟权威 + 类型感知合并）
  const statements: D1PreparedStatement[] = [];
  const merged: { ns: string; key: string; value: string; updatedAt: number }[] = [];
  for (const e of valid) {
    const existing = existingMap.get(`${e.ns}\u0000${e.key}`) ?? null;
    const value = mergeValues(e.ns, existing?.value ?? null, e.value);
    merged.push({ ns: e.ns, key: e.key, value, updatedAt: serverNow });
    statements.push(
      env.DB.prepare(
        "INSERT INTO user_kv (user_id, ns, key, value, updated_at) VALUES (?, ?, ?, ?, ?) " +
          "ON CONFLICT(user_id, ns, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
      ).bind(user, e.ns, e.key, value, serverNow),
    );
    // 写入数据即清除墓碑（本地比墓碑新）
    statements.push(
      env.DB.prepare("DELETE FROM user_kv_tombstones WHERE user_id = ? AND ns = ? AND key = ?").bind(
        user,
        e.ns,
        e.key,
      ),
    );
  }

  try {
    await env.DB.batch(statements);
  } catch (err) {
    console.error("[api] put failed", err);
    return json({ error: "d1 write failed" }, 500);
  }
  return json({ entries: merged });
}

async function handleDelete(request: Request, env: Env, user: string): Promise<Response> {
  const rawEntries = await readBodyEntries(request);
  if (rawEntries === null) return json({ error: "invalid json" }, 400);
  const valid = collectValidEntries(rawEntries, { requireValue: false }).slice(0, MAX_ENTRIES);
  if (valid.length === 0) return json({ ok: true });

  const serverNow = Date.now();
  const statements: D1PreparedStatement[] = [];
  for (const e of valid) {
    statements.push(
      env.DB.prepare("DELETE FROM user_kv WHERE user_id = ? AND ns = ? AND key = ?").bind(
        user,
        e.ns,
        e.key,
      ),
    );
    statements.push(
      env.DB.prepare(
        "INSERT INTO user_kv_tombstones (user_id, ns, key, deleted_at) VALUES (?, ?, ?, ?) " +
          "ON CONFLICT(user_id, ns, key) DO UPDATE SET deleted_at = excluded.deleted_at",
      ).bind(user, e.ns, e.key, serverNow),
    );
  }
  try {
    await env.DB.batch(statements);
  } catch (err) {
    console.error("[api] delete failed", err);
    return json({ error: "d1 delete failed" }, 500);
  }
  return json({ ok: true });
}

export const worker = {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) {
      return new Response("Not found", { status: 404 });
    }

    const user = await getUserId(request, env);
    if (!user) {
      return json({ error: "unauthorized" }, 401);
    }

    try {
      if (request.method === "GET" && url.pathname === "/api/kv") return await handleGet(request, env, user);
      if (request.method === "PUT" && url.pathname === "/api/kv") return await handlePut(request, env, user);
      if (request.method === "DELETE" && url.pathname === "/api/kv") return await handleDelete(request, env, user);
      if (request.method === "GET" && url.pathname === "/api/me") return json({ user });
      return json({ error: "not found" }, 404);
    } catch (err) {
      console.error("[api]", err);
      return json({ error: "internal error" }, 500);
    }
  },
};

export default worker;

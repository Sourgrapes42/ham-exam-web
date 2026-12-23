#!/usr/bin/env node
/**
 * 零依赖静态文件服务器，用于本地伺服 next build（output: "export"）的 out/ 产物，
 * 以便在安全上下文（localhost 或 HTTPS）中安装 PWA。
 *
 * 用法：
 *   node ./scripts/serve-static.mjs                 # http://localhost:3000
 *   PORT=3000 node ./scripts/serve-static.mjs
 *   HTTPS=1 PORT=3443 node ./scripts/serve-static.mjs   # 需要自签证书
 *   CERT=./cert.pem KEY=./key.pem HTTPS=1 PORT=3443 node ./scripts/serve-static.mjs
 */
import { createServer } from "node:http";
import { createServer as createHttpsServer } from "node:https";
import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = process.env.SERVE_DIR ? path.resolve(process.env.SERVE_DIR) : path.resolve(__dirname, "../out");
const port = Number(process.env.PORT || 3000);
const useHttps = process.env.HTTPS === "1";
const certFile = process.env.CERT || path.resolve(__dirname, "../.pwa-certs/cert.pem");
const keyFile = process.env.KEY || path.resolve(__dirname, "../.pwa-certs/key.pem");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".map": "application/json",
  ".csv": "text/csv; charset=utf-8",
};

async function resolveFile(urlPath) {
  let pathname;
  try {
    pathname = decodeURIComponent(urlPath.split("?")[0]);
  } catch {
    return null;
  }
  const safe = path.normalize(pathname).replace(/^\.\.(?:\/|\\|$)/g, "");
  const full = path.join(root, safe);
  if (!full.startsWith(root)) return null; // 防目录穿越

  const candidates = pathname.endsWith("/")
    ? [path.join(full, "index.html")]
    : [full, `${full}.html`, path.join(full, "index.html")];
  for (const candidate of candidates) {
    try {
      const stat = await fs.stat(candidate);
      if (stat.isFile()) return candidate;
    } catch {
      // try next candidate
    }
  }
  return null;
}

async function handle(req, res) {
  try {
    const file = (await resolveFile(req.url || "/")) ?? path.join(root, "404.html");
    const ext = path.extname(file).toLowerCase();
    const body = await fs.readFile(file);
    res.writeHead(file.endsWith("404.html") ? 404 : 200, {
      "Content-Type": MIME[ext] ?? "application/octet-stream",
      "Cache-Control": ext === ".html" ? "no-cache" : "public, max-age=3600",
    });
    res.end(body);
  } catch {
    res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Internal Server Error");
  }
}

let server;
if (useHttps) {
  const [cert, key] = await Promise.all([fs.readFile(certFile), fs.readFile(keyFile)]);
  server = createHttpsServer({ cert, key }, handle);
} else {
  server = createServer(handle);
}

server.listen(port, "0.0.0.0", () => {
  const scheme = useHttps ? "https" : "http";
  console.log(`[serve-static] serving ${root} at ${scheme}://localhost:${port}`);
});

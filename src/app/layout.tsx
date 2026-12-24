import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Script from "next/script";
import { readFileSync } from "node:fs";
import path from "node:path";
import "./globals.css";
import { PWAUpdatePrompt } from "@/components/common/PWAUpdatePrompt";
import { PWARegister } from "@/components/common/PWARegister";
import { CloudSync } from "@/components/common/CloudSync";
import { ConditionalNavigation } from "@/components/common/ConditionalNavigation";
import { ThemeProvider, ThemeScript } from "@/components/common/theme-provider";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

/**
 * 构建内联 manifest（data URL）。
 * 站点受 Cloudflare Access 保护时，Chrome 获取 /manifest.json 与图标文件
 * 的请求不带会话 cookie，会被 Access 重定向到登录页（CORS 报错），导致 PWA
 * 无法安装。将 manifest 与图标以 data URL 内联进 HTML（HTML 本身已通过
 * Access），彻底绕开这两个请求；Service Worker 脚本请求自带同源凭据，不受影响。
 */
function buildManifestHref(): string {
  try {
    const icon192 = readFileSync(path.resolve(process.cwd(), "public/pwa-icon-192.png")).toString("base64");
    const icon512 = readFileSync(path.resolve(process.cwd(), "public/pwa-icon-512.png")).toString("base64");
    const manifest = {
      name: "业余无线电执照考试模拟练习",
      short_name: "无线电考试",
      description: "业余无线电执照考试模拟练习 | 2025年10月题库",
      id: "/",
      scope: "/",
      start_url: "/",
      display: "standalone",
      background_color: "#ffffff",
      theme_color: "#ffffff",
      icons: [
        {
          src: `data:image/png;base64,${icon192}`,
          sizes: "192x192",
          type: "image/png",
          purpose: "any maskable",
        },
        {
          src: `data:image/png;base64,${icon512}`,
          sizes: "512x512",
          type: "image/png",
          purpose: "any maskable",
        },
      ],
    };
    return `data:application/manifest+json;base64,${Buffer.from(JSON.stringify(manifest)).toString("base64")}`;
  } catch {
    // 图标读取失败时回退到静态文件（非 Access 部署场景）
    return "/manifest.json";
  }
}

const MANIFEST_HREF = buildManifestHref();

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"),
  title: "业余无线电执照考试模拟练习",
  description: "业余无线电执照考试模拟练习| 2025年10月题库",
  manifest: MANIFEST_HREF,
  icons: {
    icon: "/pwa-icon.svg",
    shortcut: "/pwa-icon.svg",
    apple: "/apple-touch-icon.png",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "无线电考试",
  },
  openGraph: {
    title: "业余无线电执照考试模拟练习",
    description: "业余无线电执照考试模拟练习｜支持 A/B/C 类题库、真实规则抽题与计时交卷",
    url: "/",
    siteName: "业余无线电执照考试模拟练习",
    locale: "zh_CN",
    type: "website",
    images: [
      {
        url: "/pwa-icon-512.png",
        width: 512,
        height: 512,
        alt: "业余无线电执照考试模拟练习",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "业余无线电执照考试模拟练习",
    description: "业余无线电执照考试模拟练习｜支持 A/B/C 类题库、真实规则抽题与计时交卷",
    images: ["/pwa-icon-512.png"],
  },
};

export const viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#09090b" },
  ],
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased min-h-[100dvh] flex flex-col`}
      >
        <ThemeScript />
        <ThemeProvider>
          <Script
            async
            src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-5453400863646747"
            crossOrigin="anonymous"
            strategy="afterInteractive"
          />
          <PWAUpdatePrompt />
          <PWARegister />
          <CloudSync />
          <ConditionalNavigation />
          <main className="flex-1">{children}</main>
          <footer className="mt-8 border-t bg-secondary/40">
            <div className="max-w-screen-lg mx-auto px-4">
              <div className="py-6 flex flex-col sm:flex-row items-center justify-between gap-3">
                <div className="text-xs sm:text-sm text-muted-foreground">
                  业余无线电执照考试模拟 · 2025
                </div>
                <nav className="text-xs sm:text-sm">
                  <ul className="inline-flex flex-wrap items-center gap-2 sm:gap-3 text-muted-foreground">
                    <li>
                      <a
                        href="https://github.com/AlliotTech/ham-exam-web"
                        rel="nofollow"
                        className="hover:underline underline-offset-4 hover:text-foreground transition-colors"
                        aria-label="仓库地址"
                      >
                        GitHub 仓库
                      </a>
                    </li>
                    <li aria-hidden="true" className="text-border">
                      ·
                    </li>
                    <li>
                      <a
                        href="https://www.iots.vip"
                        className="hover:underline underline-offset-4 hover:text-foreground transition-colors"
                        aria-label="Alliot's blog"
                      >
                        Alliot&apos;s blog
                      </a>
                    </li>
                    <li aria-hidden="true" className="text-border">
                      ·
                    </li>
                    <li>
                      <a
                        href="http://www.crac.org.cn/News/List?type=6&y="
                        rel="nofollow"
                        className="hover:underline underline-offset-4 hover:text-foreground transition-colors"
                        aria-label="CRAC 题库来源"
                      >
                        CRAC 题库
                      </a>
                    </li>
                  </ul>
                </nav>
              </div>
            </div>
          </footer>
        </ThemeProvider>
      </body>
    </html>
  );
}

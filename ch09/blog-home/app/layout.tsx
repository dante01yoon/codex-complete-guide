import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUp, BookOpen } from "lucide-react";
import { AboutLink } from "@/components/about-link";
import { ThemeMenu } from "@/components/theme-menu";
import { themeInit } from "@/lib/theme";
import "./globals.css";

const siteName = "개발 공부 기록";

export const metadata: Metadata = {
  title: { default: siteName, template: `%s | ${siteName}` },
  description: "개발을 공부하며 배운 개념과 코드를 정리하는 한국어 개발 노트입니다.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
      </head>
      <body>
        <a className="skip-link" href="#content">본문으로 건너뛰기</a>
        <header className="site-header" id="top">
          <div className="site-shell site-header-inner">
            <Link href="/" className="site-name">
              <span className="brand-mark"><BookOpen size={19} aria-hidden="true" /></span>
              {siteName}
            </Link>
            <div className="site-header-actions">
              <nav aria-label="사이트 탐색">
                <AboutLink />
              </nav>
              <ThemeMenu />
            </div>
          </div>
        </header>
        {children}
        <footer className="site-footer">
          <div className="site-shell site-footer-inner">
            <p>© {siteName}</p>
            <a href="#top">맨 위로 <ArrowUp size={16} aria-hidden="true" /></a>
          </div>
        </footer>
      </body>
    </html>
  );
}

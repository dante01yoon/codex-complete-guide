import type { Metadata } from "next";
import Link from "next/link";
import { Separator } from "@/components/ui/separator";

export const metadata: Metadata = {
  title: "소개",
  description: "개발 공부 기록을 쓰는 단테와 블로그에서 다루는 주제를 소개합니다.",
};

export default function AboutPage() {
  return (
    <main id="content" className="site-shell about-main">
      <div className="reading-column article-body">
        <div className="article-header">
          <h1 className="article-title">소개</h1>
          <p>안녕하세요, 단테입니다.</p>
          <p>개발을 공부하며 배운 개념과 직접 해결한 문제를 코드와 함께 기록합니다.</p>
        </div>
        <section className="article-section" aria-labelledby="about-topics">
          <h2 id="about-topics" className="section-title">이 블로그에서 다루는 내용</h2>
          <p>JavaScript, TypeScript, React, CSS, Git을 공부하며 배운 내용을 정리합니다.</p>
          <p>작은 코드 예제를 따라 해 보고, 시행착오와 해결 과정을 다시 확인할 수 있도록 남깁니다.</p>
        </section>
        <div className="about-posts">
          <Separator />
          <Link href="/#posts" className="back-link">전체 글 보기</Link>
        </div>
      </div>
    </main>
  );
}

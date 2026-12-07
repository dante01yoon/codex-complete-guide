import { Suspense } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { PostDate, TagLink } from "@/components/post-meta";
import { Badge } from "@/components/ui/badge";
import { Empty, EmptyContent, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Separator } from "@/components/ui/separator";
import { posts, tagHref, tags } from "@/lib/posts";

export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <main id="content" className="site-shell home-main">
      <div className="reading-column">
        <section className="home-intro" aria-labelledby="home-title">
          <h1 id="home-title" className="article-title">개발 공부 기록</h1>
          <p>안녕하세요, 단테입니다. 개발을 공부하며 배운 개념과 직접 해결한 문제를 코드와 함께 기록합니다.</p>
        </section>
        <section id="posts" className="post-index" aria-labelledby="latest-title">
          <h2 id="latest-title" className="section-title">최신 글</h2>
          <Suspense fallback={<PostIndex />}>
            <FilteredPosts searchParams={searchParams} />
          </Suspense>
        </section>
      </div>
    </main>
  );
}

async function FilteredPosts({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  const { tag } = await searchParams;
  return <PostIndex tag={Array.isArray(tag) ? tag[0] : tag} />;
}

function PostIndex({ tag }: { tag?: string }) {
  const visiblePosts = tag ? posts.filter((post) => post.tags.some((value) => value === tag)) : posts;

  return (
    <>
      <nav className="tag-nav" aria-label="주제별 글 보기">
        <Badge
          variant={tag ? "tag" : "tagSelected"}
          render={<Link href={tagHref()} aria-current={tag ? undefined : "true"} />}
        >
          전체
        </Badge>
        {tags.map((item) => <TagLink key={item} tag={item} selected={item === tag} />)}
      </nav>
      <Separator />
      {visiblePosts.length > 0 ? (
        <ul className="post-list">
          {visiblePosts.map((post, index) => (
            <li key={post.slug}>
              <article className="post-row">
                <PostDate date={post.date} />
                <h3 className="post-title">
                  <Link href={`/posts/${post.slug}`}>
                    <span>{post.title}</span>
                    <ArrowUpRight size={17} aria-hidden="true" />
                  </Link>
                </h3>
                <p>{post.summary}</p>
              </article>
              {index < visiblePosts.length - 1 && <Separator />}
            </li>
          ))}
        </ul>
      ) : (
        <Empty>
          <EmptyHeader><EmptyTitle>해당 태그의 글이 없습니다.</EmptyTitle></EmptyHeader>
          <EmptyContent><Link href={tagHref()}>전체 글 보기</Link></EmptyContent>
        </Empty>
      )}
    </>
  );
}

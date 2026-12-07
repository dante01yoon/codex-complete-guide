import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { ArticleToc } from "@/components/article-toc";
import { CodeBlock } from "@/components/code-block";
import { PostDate, TagLink } from "@/components/post-meta";
import { Separator } from "@/components/ui/separator";
import { posts } from "@/lib/posts";

type PostPageProps = PageProps<"/posts/[slug]">;

export function generateStaticParams() {
  return posts.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: PostPageProps): Promise<Metadata> {
  const { slug } = await params;
  const post = posts.find((item) => item.slug === slug);
  if (!post) notFound();
  return { title: post.title, description: post.summary };
}

export const instant = false;

export default async function PostPage({ params }: PostPageProps) {
  const { slug } = await params;
  const post = posts.find((item) => item.slug === slug);
  if (!post) notFound();

  const headings = post.sections.map(({ id, title }) => ({ id, title }));
  const related = posts
    .filter((item) => item.slug !== slug)
    .sort((first, second) => {
      const sharedTags = (item: typeof post) => item.tags.filter((tag) => post.tags.includes(tag)).length;
      return sharedTags(second) - sharedTags(first);
    })
    .slice(0, 2);

  return (
    <main id="content" className="site-shell article-main">
      <div className="article-grid">
        <div className="article-header">
          <Link href="/#posts" className="back-link"><ArrowLeft size={17} aria-hidden="true" /> 글 목록</Link>
          <h1 className="article-title" id="article-title">{post.title}</h1>
          <div className="article-meta">
            <PostDate date={post.date} />
            <ul className="article-tags" aria-label="글 태그">
              {post.tags.map((tag) => <li key={tag}><TagLink tag={tag} /></li>)}
            </ul>
          </div>
          <Separator />
        </div>
        {headings.length >= 3 && <ArticleToc headings={headings} />}
        <article className="article-body" aria-labelledby="article-title">
          <p className="article-lead">{post.summary}</p>
          {post.sections.map(({ id, title, paragraphs, example }) => (
            <section className="article-section" key={id} aria-labelledby={id}>
              <h2 id={id} tabIndex={-1} className="section-title">{title}</h2>
              {paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
              {example && <CodeBlock {...example} />}
            </section>
          ))}
          {post.sources && (
            <section className="related-posts" aria-labelledby="sources-title">
              <h2 id="sources-title" className="section-title">출처</h2>
              <ul>
                {post.sources.map(({ href, title }) => <li key={href}><a href={href}>{title}</a></li>)}
              </ul>
            </section>
          )}
          <section className="related-posts" aria-labelledby="related-title">
            <Separator />
            <h2 id="related-title" className="section-title">관련 글</h2>
            <ul>
              {related.map((item) => (
                <li key={item.slug}><Link href={`/posts/${item.slug}`}>{item.title}</Link></li>
              ))}
            </ul>
          </section>
        </article>
      </div>
    </main>
  );
}

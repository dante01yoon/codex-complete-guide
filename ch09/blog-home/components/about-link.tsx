"use client";

import Link from "next/link";
import { useSelectedLayoutSegment } from "next/navigation";

export function AboutLink() {
  const isAboutPage = useSelectedLayoutSegment() === "about";

  return (
    <Link href="/about" className="site-nav-link" aria-current={isAboutPage ? "page" : undefined}>
      소개
    </Link>
  );
}

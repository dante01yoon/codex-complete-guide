"use client";

import { ChevronDown, List } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

type Heading = { id: string; title: string };

export function ArticleToc({ headings }: { headings: Heading[] }) {
  const [active, setActive] = useState<string | undefined>(headings[0]?.id);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const sections = headings
      .map(({ id }) => document.getElementById(id))
      .filter((section) => section !== null);

    function update() {
      const passed = sections.filter((section) => section.getBoundingClientRect().top <= 96);
      const limit = document.documentElement.scrollHeight - window.innerHeight;
      const target = sections.find((section) => `#${section.id}` === window.location.hash);
      if (target) {
        const margin = Number.parseFloat(getComputedStyle(target).scrollMarginTop);
        const destination = Math.min(limit, target.getBoundingClientRect().top + window.scrollY - margin);
        if (Math.abs(window.scrollY - destination) <= 2) {
          setActive(target.id);
          return;
        }
      }

      const atBottom = limit > 0 && Math.ceil(window.scrollY) >= limit;
      const current = atBottom ? sections.at(-1) : passed.at(-1) ?? sections[0];
      setActive(current?.id);
    }

    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    window.addEventListener("hashchange", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      window.removeEventListener("hashchange", update);
    };
  }, [headings]);

  const links = (
    <ol className="toc-links">
      {headings.map(({ id, title }) => (
        <li key={id}>
          <a href={`#${id}`} aria-current={active === id ? "location" : undefined}>{title}</a>
        </li>
      ))}
    </ol>
  );

  return (
    <>
      <aside className="toc-desktop">
        <nav className="toc-sticky" aria-label="글 목차">
          <p><List size={17} aria-hidden="true" /> 목차</p>
          {links}
        </nav>
      </aside>
      <Collapsible className="toc-mobile" open={open} onOpenChange={setOpen}>
        <CollapsibleTrigger render={<Button variant="outline" className="w-full justify-between" />}>
          <List data-icon="inline-start" aria-hidden="true" />
          <span>{open ? "목차 접기" : "목차 펼치기"}</span>
          <ChevronDown data-icon="inline-end" aria-hidden="true" />
        </CollapsibleTrigger>
        <CollapsibleContent>
          <nav aria-label="글 목차">{links}</nav>
        </CollapsibleContent>
      </Collapsible>
    </>
  );
}

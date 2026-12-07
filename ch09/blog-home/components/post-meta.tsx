import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { tagHref } from "@/lib/posts";

export function PostDate({ date }: { date: string }) {
  return <time dateTime={date}>{date.replaceAll("-", ".")}</time>;
}

export function TagLink({ tag, selected = false }: { tag: string; selected?: boolean }) {
  return (
    <Badge
      variant={selected ? "tagSelected" : "tag"}
      render={<Link href={tagHref(tag)} aria-current={selected ? "true" : undefined} />}
    >
      {tag}
    </Badge>
  );
}

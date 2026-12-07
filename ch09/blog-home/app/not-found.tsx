import Link from "next/link";
import { Empty, EmptyContent, EmptyHeader } from "@/components/ui/empty";

export default function NotFound() {
  return (
    <main id="content" className="site-shell home-main">
      <Empty>
        <EmptyHeader><h1 className="section-title">페이지를 찾을 수 없습니다.</h1></EmptyHeader>
        <EmptyContent><Link href="/">홈으로 돌아가기</Link></EmptyContent>
      </Empty>
    </main>
  );
}

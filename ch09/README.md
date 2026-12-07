# 9장 나만의 웹사이트 디자인하고 배포하기

『코덱스 완벽 가이드』 9장 실습 자료입니다. 챗GPT 앱(macOS)과 GPT-6.2-Sol(medium)로 진행했습니다. 작성 기준일은 2026년 12월 7일입니다.

`blog-home/`은 [실습 08]에서 만든 블로그 홈입니다. Next.js 16.5.1(App Router), 타입스크립트 5.9, 테일윈드 v4, shadcn/ui로 만들었습니다.

| 파일 | 내용 |
|---|---|
| `blog-home/DESIGN.md` | UI UX Pro Max 스킬로 만든 디자인 기준(`google-labs-code/design.md` 형식, CLI 검사 오류·경고 0건) |
| `blog-home/lib/posts.ts` | 예시 글 데이터(09.6 예약 작업이 추가한 `Codex CLI에서 클라우드 채팅 시작하고 이어가기` 포함) |
| `blog-home/app/page.tsx` | 블로그 홈 화면(자기소개, 최신 글 목록, 태그 필터) |
| `blog-home/app/posts/[slug]/page.tsx` | 09.3 Figma 프레임 기반으로 다듬은 글 상세 페이지(본문 672px, 오른쪽 목차 192px, 코드 복사) |
| `blog-home/app/about/page.tsx` | 09.3 Build Web Apps 플러그인으로 만든 소개 페이지(콘셉트 이미지 승인 후 구현) |
| `blog-home/docs/figma-post-detail.png` | 09.3에서 피그마에 생성한 1280px 글 상세 프레임 원본 이미지 |

## 실행 방법

```sh
cd blog-home
npm install
npm run dev
```

http://localhost:3000 에서 확인합니다. 디자인 스킬(`shadcn`, `ui-ux-pro-max`)은 저장소에 넣지 않았습니다. 책의 [실습 08] 02단계처럼 챗GPT 앱에서 [프로젝트 선택]으로 폴더를 연 뒤 코덱스에게 설치를 요청하세요.

## 책에서 사용한 프롬프트

모든 실습은 챗GPT 앱에서 `[프로젝트 선택]`으로 `blog-home` 폴더(‘블로그 홈’ 프로젝트)를 연 새 채팅에서 진행했습니다.

### [실습 08] 블로그 홈을 만들고 Vercel로 배포하기

02 프로젝트 준비와 스킬 설치(2분 18초):

```text
이 폴더에 Next.js(App Router, 타입스크립트, 테일윈드) 프로젝트를 만들고 shadcn/ui를 초기화해줘. .agents/skills에 shadcn/ui 공식 스킬과 UI UX Pro Max 스킬(github.com/nextlevelbuilder/ui-ux-pro-max-skill)을 설치 전 안전 점검 후 설치하고, 화면은 아직 만들지 말고 최종 폴더 구조를 보여줘.
```

03 `DESIGN.md` 작성(3분 11초):

```text
$ui-ux-pro-max 한국어 개발 공부 기록 블로그의 디자인 시스템을 추천받아 루트에 DESIGN.md(google-labs-code/design.md 형식)로 정리해줘. 다크 모드를 지원하고, 보라색 그라데이션 같은 AI스러운 스타일은 Don'ts에 적어줘.
```

04 블로그 홈·글 상세 화면 제작(9분 6초):

```text
$shadcn DESIGN.md 기준으로 블로그 홈 화면(머리글, 다크 모드 전환, 자기소개, 예시 글 6개, 태그, 바닥글)과 글 상세 페이지를 만들어줘. 개발 서버를 띄워 390px·768px·1280px 화면과 빌드·타입 검사를 확인해줘.
```

06 Vercel 프로덕션 배포(3분 57초):

```text
@Vercel 이 블로그 홈을 Vercel 프로덕션으로 배포해줘(프로젝트 이름: blog-home). 배포 전 빌드를 확인하고, 완료되면 배포 주소를 내장 브라우저에서 390px·1280px로 확인해줘.
```

### 09.2 21st.dev 컴포넌트 활용 시연

`Stats cards with links` 1px 구분선 그리드를 `DESIGN.md`에 맞춰 `/about`에 적용(2분):

```text
21st.dev의 'Stats cards with links'(https://21st.dev/@ephraimduncan/components/stats-cards-with-links/stats-with-trending) 1px 구분선 그리드 구조를 참고해, DESIGN.md 색과 글꼴에 맞춰 /about 페이지에 블로그 현황 요약 카드(총 글 수·주제 수·최근 기록일)를 추가해줘. 개발 서버에서 화면을 확인하고 빌드 통과까지 검증해줘.
```

### 09.3 공식 플러그인 시연

Build Web Apps 콘셉트 이미지 생성(1분 14초) → 승인·구현(2분 40초):

```text
@Build Web Apps DESIGN.md 규칙대로 소개 페이지(/about) 콘셉트 이미지를 먼저 만들어 보여줘. 승인 전에는 코드를 고치지 마.
```

```text
이 콘셉트로 승인할게. 그대로 구현해 헤더에 소개 링크를 연결하고, 브라우저에서 콘셉트와 비교해 확인해줘.
```

Product Design 화면 감사(2분 43초):

```text
@Product Design 블로그 홈(http://127.0.0.1:3000)을 감사(audit)해줘. 코드는 고치지 말고, 캡처 근거와 함께 UX·디자인·접근성 문제를 우선순위별로 보고해줘.
```

Figma 프레임 생성(3분 4초) → 코드 구현(3분 36초):

```text
@Figma 피그마에 새 파일을 만들어 DESIGN.md 기준으로 글 상세 페이지 1280px 프레임을 그려줘. 코드는 고치지 말고 파일 링크와 프레임 이름을 알려줘.
```

```text
@Figma 방금 만든 프레임을 글 상세 페이지로 구현하고, 내장 브라우저 1280px 화면과 비교해 확인해줘. 프레임 이미지는 docs/figma-post-detail.png로 저장해줘.
```

### 09.5 챗GPT Sites

버전 1 저장(3분 11초) → 배포(36초):

```text
@Sites 이 폴더의 블로그 홈으로 Study Journal 사이트를 만들어 버전 1을 저장해줘. 공개 범위는 나만 보기로 두고, 배포 전 미리보기를 보여줘.
```

```text
확인했어. 저장한 버전 1을 나만 보기로 배포하고, 사이트 주소와 공유·방문 현황 위치를 알려줘.
```

### 09.6 예약 작업

예약 작업 지시(프로젝트: `블로그 홈`):

```text
지난주 웹 개발이나 AI 코딩 도구 소식 중 하나를 웹 검색해 출처 링크를 포함한 800자 안팎의 한국어 공부 기록 글을 블로그 맨 앞에 추가해줘. 빌드와 타입 검사를 통과하면 Vercel 프로덕션으로 배포해 확인하고, 실패하면 배포하지 말고 이유만 남겨줘.
```

타입 검사 오류 수정 후 재배포(2분 1초):

```text
tsconfig.json과 ESLint 설정에서 study-journal 사본 폴더를 제외하고 타입 검사·빌드를 다시 돌려줘. 통과하면 Vercel 프로덕션 배포와 실제 페이지 확인까지 진행해줘.
```

## 주의

- 배포한 사이트는 누구나 볼 수 있습니다. 개인 정보나 API 키가 들어 있지 않은지 확인하세요.
- 예약 작업은 쓰지 않을 때 지우세요. 실행할 때마다 사용량이 나갑니다.

---
version: alpha
name: 개발 공부 기록
description: 한국어 기술 글과 코드 예제를 편하게 읽고 다시 찾을 수 있는 개발 공부 블로그의 디자인 시스템
omitted:
  - section: components
    reason: 컴포넌트의 배치와 상태, 접근성 규칙은 Components 섹션에서 공통 토큰과 함께 정의한다.
colors:
  background: "#FAF9F6"
  surface: "#FFFFFF"
  foreground: "#202522"
  muted-foreground: "#59615D"
  border: "#DADDD8"
  control-border: "#7B847E"
  primary: "#2057A5"
  primary-hover: "#174287"
  on-primary: "#FFFFFF"
  focus: "#2057A5"
  code-background: "#F0F2EF"
  code-foreground: "#252B28"
  code-comment: "#56615A"
  code-keyword: "#2057A5"
  code-string: "#246048"
  code-number: "#8B4B1F"
  dark-background: "#171B19"
  dark-surface: "#202623"
  dark-foreground: "#E8ECE9"
  dark-muted-foreground: "#A8B3AC"
  dark-border: "#39433D"
  dark-control-border: "#77877D"
  dark-primary: "#A4C7FF"
  dark-primary-hover: "#C7DCFF"
  dark-on-primary: "#142139"
  dark-focus: "#A4C7FF"
  dark-code-background: "#252D28"
  dark-code-foreground: "#E8ECE9"
  dark-code-comment: "#A8B3AC"
  dark-code-keyword: "#A4C7FF"
  dark-code-string: "#A3D9B4"
  dark-code-number: "#F0BD8C"
typography:
  article-title-sm:
    fontFamily: '"Pretendard Variable", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif'
    fontSize: 1.875rem
    fontWeight: 700
    lineHeight: 1.28
    letterSpacing: -0.02em
  article-title-md:
    fontFamily: '"Pretendard Variable", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif'
    fontSize: 2.5rem
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: -0.02em
  section-title:
    fontFamily: '"Pretendard Variable", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif'
    fontSize: 1.5rem
    fontWeight: 700
    lineHeight: 1.4
  subsection-title:
    fontFamily: '"Pretendard Variable", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif'
    fontSize: 1.25rem
    fontWeight: 700
    lineHeight: 1.45
  post-title:
    fontFamily: '"Pretendard Variable", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif'
    fontSize: 1.25rem
    fontWeight: 600
    lineHeight: 1.45
  body:
    fontFamily: '"Pretendard Variable", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif'
    fontSize: 1.0625rem
    fontWeight: 400
    lineHeight: 1.8
  ui:
    fontFamily: '"Pretendard Variable", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif'
    fontSize: 1rem
    fontWeight: 600
    lineHeight: 1.5
  meta:
    fontFamily: '"Pretendard Variable", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif'
    fontSize: 0.875rem
    fontWeight: 400
    lineHeight: 1.55
  code:
    fontFamily: '"JetBrains Mono", ui-monospace, SFMono-Regular, Consolas, monospace'
    fontSize: 0.875rem
    fontWeight: 400
    lineHeight: 1.65
rounded:
  sm: 4px
  md: 8px
spacing:
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 32px
  section: 48px
  page-section: 64px
  target: 44px
  reading-width: 42rem
  shell-width: 68rem
  toc-width: 12rem
  gutter-sm: 16px
  gutter-md: 24px
  gutter-lg: 32px
---

# 개발 공부 기록 디자인 시스템

## Overview

공부한 내용, 시행착오, 해결 과정을 다시 찾아보기 좋은 개발 노트다. 한국어로 개발을 공부하는 사람이 제목과 요약에서 글의 범위를 빠르게 파악하고, 본문과 코드를 오가며 따라 할 수 있게 한다. 넉넉한 행간, 한 열의 글 목록, 절제된 구분선으로 기술 문서처럼 차분한 화면을 만든다.

## Colors

- 접두사 없는 색 토큰은 라이트 모드에, `dark-` 토큰은 다크 모드의 같은 역할에 사용한다. 라이트 모드는 종이색 바탕과 짙은 잉크색을, 다크 모드는 짙은 회녹색 바탕과 밝은 잉크색을 사용한다. `primary`의 파란색은 링크와 선택 상태에 쓰고, 채움형 주요 버튼에 쓸 때는 `on-primary`와 짝을 맞춘다. 링크는 기본 상태부터 밑줄을 표시한다.
- `foreground`는 제목과 본문, `muted-foreground`는 작성일·태그·캡션에 사용한다. `border`는 장식용 구분선에 쓰고, 테두리가 입력이나 버튼의 경계를 알려야 할 때는 `control-border`를 쓴다.
- 테마는 `시스템 / 라이트 / 다크`를 제공한다. 처음은 `시스템`으로 두고 `prefers-color-scheme` 변경을 반영한다. 사용자가 고른 모드는 로컬에 저장하고 첫 페인트 전에 루트에 적용한다. 기존 테마 구조에서는 라이트 토큰을 `:root`, 다크 토큰을 `.dark`에 매핑하고 해당 `color-scheme`을 지정한다.
- 일반 텍스트는 실제 배경에서 4.5:1 이상, 상태 식별에 필요한 테두리와 포커스 표시는 인접한 배경에서 3:1 이상을 기준으로 삼는다. 구문 강조가 없는 코드는 `code-foreground`로 표시한다.

## Typography

- 제목과 본문에는 Pretendard Variable을 사용한다. 웹폰트가 오기 전에도 시스템 한글 폰트로 먼저 표시한다. 글 페이지 제목은 768px 미만에서 30px, 그 이상에서 40px에 해당하는 rem 토큰을 쓴다. 본문은 17px에 해당하는 크기와 1.8 행간을 쓴다. [Pretendard 공식 문서](https://github.com/orioncactus/pretendard/blob/main/packages/pretendard/README.md)
- 문서 언어는 `ko`로 지정한다. 제목과 본문은 왼쪽에 정렬하고 어절 단위 줄바꿈을 우선한다. 긴 URL·경로·영문 식별자가 칼럼을 밀어내면 해당 문자열에서 줄바꿈을 허용한다.
- JetBrains Mono는 코드와 명령어에 쓴다. 블록 코드는 14px에 해당하는 크기로 표시한다. 인라인 코드는 본문 흐름에 맞춰 약 0.9em으로 표시한다.

## Layout

- 모바일은 한 열을 기본으로 한다. 좌우 여백은 768px 미만에서 16px, 768px 이상에서 24px, 1024px 이상에서 32px을 사용한다. 전체 컨테이너 최대 폭은 `68rem`, 글과 목록의 최대 폭은 `42rem`으로 둔다.
- 홈은 사이트 이름과 한 문장 소개 아래에 최신 글을 바로 보여 준다. 글 목록은 작성일·제목·짧은 요약을 읽는 순서로 배치하고 항목 사이를 구분선으로 나눈다.
- 글 상세는 제목과 작성일, 본문, 관련 글 순이다. H2가 세 개 이상이면 목차를 추가한다. 1024px 미만은 본문 앞에 접을 수 있는 목차를 두고, 그 이상에서는 오른쪽에 최대 `12rem` 폭의 목차를 배치한다. 목차 앵커로 이동한 제목에는 상단 여백을 확보한다.
- 문단 사이는 16px, 큰 절 앞은 48px을 기준으로 잡는다. 320px 너비에서도 페이지 전체가 가로로 밀리지 않게 한다. 가로로 긴 코드와 표는 각각의 영역 안에서 스크롤할 수 있게 한다.

## Elevation & Depth

페이지와 글 목록은 평평하게 두고 여백과 1px 구분선으로 영역을 나눈다. 팝오버는 `surface`와 `border`, 코드 블록은 `code-background`로 바탕과 구분한다. 글 목록과 코드 블록에는 그림자를 생략한다.

## Shapes

테마 메뉴 트리거, 복사 버튼, 태그에는 4px 모서리를 사용한다. 코드 블록과 팝오버에는 8px을 사용한다. 태그는 주제를 훑어볼 수 있을 정도로 작게 표현하고, 필터로 동작하는 경우 클릭 영역을 따로 확보한다.

## Motion & Micro-interaction

버튼과 링크 상태에는 150ms 색상 전환을 사용한다. 포커스와 코드 복사 결과는 즉시 표시한다. `prefers-reduced-motion`에서 색상 전환과 부드러운 스크롤을 끄고 상태 표시는 유지한다.

## Voice & Content Strategy

- 글 요약은 무엇을 알아보거나 해결했는지 한두 문장으로 적는다. 기술·제품 이름은 공식 표기를 쓰고, 낯선 용어는 첫 등장에 짧게 설명한다.
- 조작 문구에는 결과를 적는다. `코드 복사`, `목차 펼치기`, `테마 설정`을 쓴다. 복사에 성공하면 `복사됨`, 실패하면 `복사하지 못했습니다. 코드를 선택해 복사해 주세요.`를 표시한다.
- 날짜는 `YYYY.MM.DD`로 표기하고, 의미상 날짜가 필요한 곳에는 `time` 요소와 ISO 형식의 `datetime` 값을 쓴다. 필터 결과가 비었으면 `해당 태그의 글이 없습니다.`와 `전체 글 보기`를 표시한다.

## Components

- **헤더와 테마 선택** — 사이트 이름은 홈으로 연결한다. 테마 컨트롤에는 현재 선택과 접근 가능한 이름을 제공하고 세 옵션을 키보드로 조작할 수 있게 한다. 아이콘은 Lucide를 사용한다.
- **글 목록 항목** — 제목에 글 링크를 둔다. 날짜는 제목 위에, 요약은 제목 아래에 배치하며 긴 제목은 내용에 맞춰 줄바꿈한다. 태그에 별도 링크가 있으면 제목 링크와 독립된 요소로 둔다.
- **코드 블록** — `pre`와 `code`를 사용한다. 파일명이나 언어를 알고 있을 때 상단에 표시하고, 복사 버튼은 코드의 가로 스크롤 영역 밖에 둔다. 복사에는 실제 코드를 사용하고 결과를 `aria-live="polite"`로 알린다. 가로 스크롤이 필요한 영역은 키보드로 접근할 수 있게 한다.
- **목차** — 이름이 있는 탐색 영역 안에 제목 계층과 일치하는 앵커를 제공한다. 현재 절은 색과 글자 굵기를 함께 바꾸고 `aria-current="location"`을 표시한다.
- **공통 상태** — 버튼·메뉴·필터의 조작 영역은 최소 44×44px로 잡는다. 키보드 포커스는 `focus` 색의 2px 외곽선과 2px 간격으로 표시한다. 파란 채움 버튼에는 간격에 주변 표면색이 보이도록 해 포커스 링을 구분한다.

## Do's and Don'ts

### Do's

- 글 목록은 제목과 요약을 중심으로 구성한다. 스크린샷과 다이어그램은 설명해야 할 대상이 있을 때 배치하고 필요한 대체 텍스트를 작성한다.
- 두 테마에서 본문·메타데이터·링크·구문 강조·포커스 상태를 각각 확인한다. 320px 너비, 확대, 키보드 탐색에서도 글 읽기와 코드 복사가 가능해야 한다.

### Don'ts

- 보라색·분홍색·파란색이 섞인 AI 서비스풍 그라데이션, 발광 테두리, 흐릿한 컬러 블롭, 유리 효과를 사용하지 않는다.
- 과도한 벤토 카드, 모든 요소를 감싸는 알약형 테두리, 장식 배지, 거대한 랜딩 히어로로 글 목록을 가리지 않는다.
- 스크롤 등장 효과나 패럴랙스를 넣지 않는다. 링크·선택·성공 여부를 색만으로 표시하지 않는다.
- 본문과 메타데이터를 흐린 회색으로 처리하거나 라이트 모드의 구문 강조 색을 다크 배경에 그대로 얹지 않는다.

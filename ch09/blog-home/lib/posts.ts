export const tags = ["JavaScript", "TypeScript", "React", "CSS", "Git", "개발 노트"] as const;

type Tag = (typeof tags)[number];

type Section = {
  id: string;
  title: string;
  paragraphs: string[];
  example?: {
    label: string;
    code: string;
  };
};

export type Post = {
  slug: string;
  title: string;
  date: string;
  summary: string;
  tags: Tag[];
  sections: Section[];
  sources?: { title: string; href: string }[];
};

export const posts: Post[] = [
  {
    slug: "codex-cli-cloud-chats",
    title: "Codex CLI에서 클라우드 채팅 시작하고 이어가기",
    date: "2026-12-07",
    summary: "Codex CLI 0.174.0의 클라우드 채팅을 살펴보고, 같은 터미널에서도 명령이 실행되는 환경을 확인하는 방법을 정리했습니다.",
    tags: ["개발 노트"],
    sections: [
      {
        id: "cloud-cli",
        title: "터미널에서 클라우드 채팅 열기",
        paragraphs: [
          "OpenAI가 12월 4일(UTC)에 공개한 Codex CLI 0.174.0에서는 codex --cloud로 새 클라우드 채팅을 시작하고, codex resume --cloud로 이전 클라우드 채팅을 다시 열 수 있습니다. 새 채팅을 시작할 때 --env에 환경 ID를 넘기면 실행 환경을 직접 고를 수 있습니다. 릴리스 노트에 따르면 CLI는 프로젝트별로 선택한 환경도 기억합니다.",
          "작업 목록을 보여 주는 Agent Command Center에서는 로컬 작업과 연결된 클라우드 작업을 함께 볼 수 있습니다. 여러 작업을 오갈 때는 목록에서 채팅을 찾고, 이어서 요청하기 전에 어느 환경에서 시작한 작업인지 확인하는 흐름이 자연스럽습니다.",
        ],
      },
      {
        id: "execution-environment",
        title: "같은 터미널에서 실행 위치 구분하기",
        paragraphs: [
          "이번 변경을 보면서 터미널은 요청을 보내고 결과를 읽는 창이라는 점을 다시 짚었습니다. 같은 창에서 같은 저장소를 다루더라도 로컬과 클라우드에서 보는 파일, 설치된 Node.js 버전, 현재 체크아웃한 커밋은 다를 수 있습니다. 예를 들어 로컬 빌드만 성공했다면 양쪽의 커밋과 런타임 버전부터 비교해 볼 수 있습니다.",
        ],
      },
      {
        id: "practice",
        title: "작은 저장소에서 비교해 보기",
        paragraphs: [
          "연습할 때는 실습용 저장소를 연결한 뒤 새 클라우드 채팅을 열고, 파일을 수정하지 않은 채 git rev-parse HEAD와 node --version의 결과를 보여 달라고 요청해 보세요. 로컬 터미널에서도 같은 명령을 실행해 커밋과 Node.js 버전을 나란히 적어 봅니다.",
          "마지막으로 codex resume --cloud로 방금 쓴 채팅을 열어 이전 요청과 결과를 다시 볼 수 있는지 확인합니다. 이 순서로 따라가면 환경을 고르는 단계와 대화를 이어가는 단계가 각각 어떤 역할을 하는지 확인할 수 있습니다.",
        ],
      },
    ],
    sources: [
      { title: "OpenAI Codex CLI 0.174.0 릴리스 노트", href: "https://github.com/openai/codex/releases/tag/rust-v0.174.0" },
    ],
  },
  {
    slug: "javascript-event-loop",
    title: "자바스크립트 이벤트 루프 이해하기",
    date: "2026-11-28",
    summary: "콘솔 출력 순서를 따라가며 콜 스택, 마이크로태스크, 타이머가 실행되는 순서를 정리했습니다.",
    tags: ["JavaScript"],
    sections: [
      {
        id: "call-stack",
        title: "동기 코드는 먼저 실행됩니다",
        paragraphs: [
          "자바스크립트는 실행 중인 함수의 정보를 콜 스택에 쌓습니다. 함수가 끝나면 그 정보가 스택에서 빠지고, 호출한 위치로 돌아가 다음 줄을 실행합니다.",
          "아래 코드를 브라우저 콘솔에 붙여 넣어 보세요. 타이머의 지연 시간을 0으로 줬을 때 무엇이 먼저 출력되는지 확인할 수 있습니다.",
        ],
        example: {
          label: "event-loop.js",
          code: "console.log('시작');\n\nsetTimeout(() => console.log('타이머'), 0);\nPromise.resolve().then(() => console.log('프로미스'));\n\nconsole.log('끝');",
        },
      },
      {
        id: "microtasks",
        title: "프로미스와 타이머의 순서",
        paragraphs: [
          "출력 순서는 ‘시작 → 끝 → 프로미스 → 타이머’입니다. 시작과 끝은 지금 실행 중인 코드에 있으므로 가장 먼저 출력됩니다.",
          "프로미스의 then 콜백은 마이크로태스크 큐에 들어갑니다. 현재 실행이 끝나면 브라우저는 대기 중인 마이크로태스크를 먼저 처리한 뒤 타이머 콜백 같은 다음 태스크를 실행합니다.",
        ],
      },
      {
        id: "timing",
        title: "지연 시간은 실행 시각과 다릅니다",
        paragraphs: [
          "setTimeout의 지연 시간은 콜백이 실행될 수 있는 최소 대기 시간입니다. 실행 중인 코드가 오래 걸리면 대기를 마친 콜백도 그 코드가 끝날 때까지 기다립니다.",
          "예상과 출력이 다를 때는 각각의 로그가 지금 실행되는 코드, 프로미스 콜백, 타이머 콜백 중 어디에 있는지부터 표시해 보세요.",
        ],
      },
    ],
  },
  {
    slug: "typescript-type-narrowing",
    title: "TypeScript에서 타입을 좁히는 방법",
    date: "2026-11-22",
    summary: "typeof와 구별 가능한 유니언으로 서로 다른 형태의 값을 안전하게 다룹니다.",
    tags: ["TypeScript"],
    sections: [
      {
        id: "union-types",
        title: "값이 가질 수 있는 타입 살펴보기",
        paragraphs: ["문자열과 숫자를 모두 받는 함수라면 매개변수에 string | number를 쓸 수 있습니다. 숫자일 가능성이 남아 있는 동안에는 문자열 전용 메서드를 호출할 수 없습니다."],
      },
      {
        id: "typeof",
        title: "typeof로 기본 타입 확인하기",
        paragraphs: ["조건문에서 문자열임을 확인하면 TypeScript는 그 분기 안의 값이 문자열로 좁혀졌다고 판단합니다. 아래 예제에서 문자열은 대문자로 바꾸고 숫자는 그대로 문자열로 변환합니다."],
        example: {
          label: "label.ts",
          code: "function formatLabel(value: string | number) {\n  if (typeof value === 'string') {\n    return value.toUpperCase();\n  }\n\n  return String(value);\n}",
        },
      },
      {
        id: "discriminated-union",
        title: "객체는 공통 속성으로 구분하기",
        paragraphs: ["성공과 실패 객체에 각각 status: 'success'와 status: 'error'를 두면 status 하나로 객체의 형태를 구분할 수 있습니다. 성공 분기에서는 data를, 실패 분기에서는 error를 읽도록 모델링해 보세요."],
      },
    ],
  },
  {
    slug: "react-derived-state",
    title: "React 상태는 어디에 두어야 할까",
    date: "2026-11-16",
    summary: "검색 입력과 목록을 예로 들어 저장할 상태와 렌더링 중에 계산할 값을 구분합니다.",
    tags: ["React", "JavaScript"],
    sections: [
      {
        id: "state-ownership",
        title: "상태를 읽는 컴포넌트 찾기",
        paragraphs: ["검색 입력과 결과 목록이 검색어를 함께 사용한다면 두 컴포넌트의 가장 가까운 공통 부모에 검색어를 둡니다. 부모는 입력에 현재 값과 수정 함수를 전달하고, 목록에 보여 줄 항목을 넘깁니다."],
      },
      {
        id: "derived-values",
        title: "필터 결과는 렌더링에서 계산하기",
        paragraphs: ["전체 항목과 검색어가 있으면 결과 목록을 다시 구할 수 있습니다. 둘과 별개로 결과를 저장하면 어느 한쪽이 바뀔 때 결과도 맞춰 갱신해야 합니다."],
        example: {
          label: "SearchPage.tsx",
          code: "const [query, setQuery] = useState('');\nconst keyword = query.trim().toLowerCase();\nconst visibleItems = items.filter((item) =>\n  item.name.toLowerCase().includes(keyword)\n);",
        },
      },
      {
        id: "check",
        title: "입력과 원본을 각각 바꿔 보기",
        paragraphs: ["검색어를 비우면 전체 항목이 표시되는지 먼저 확인합니다. 검색어를 유지한 채 항목을 추가했을 때도 다음 렌더링에서 새 항목이 조건에 맞게 표시되어야 합니다."],
      },
    ],
  },
  {
    slug: "css-grid-minmax",
    title: "CSS Grid로 유연한 열 만들기",
    date: "2026-11-10",
    summary: "repeat와 minmax를 조합해 좁은 화면에서는 한 열로, 여유가 있으면 여러 열로 배치합니다.",
    tags: ["CSS"],
    sections: [
      {
        id: "minimum",
        title: "내용이 읽히는 최소 너비 정하기",
        paragraphs: ["카드의 제목과 본문이 편하게 읽히는 너비를 먼저 정합니다. 이 예제에서는 가능한 경우 한 열에 최소 16rem을 줍니다."],
      },
      {
        id: "grid",
        title: "컨테이너 너비에 맞춰 열 늘리기",
        paragraphs: ["auto-fit은 만들 수 있는 열을 만들고 비어 있는 열을 접습니다. 남는 공간은 1fr을 가진 열이 나눠 쓰므로 카드가 적어도 빈자리를 채울 수 있습니다."],
        example: {
          label: "grid.css",
          code: ".grid {\n  display: grid;\n  gap: 1rem;\n  grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr));\n}",
        },
      },
      {
        id: "small-screens",
        title: "좁은 화면과 긴 단어 확인하기",
        paragraphs: ["min(100%, 16rem)을 사용하면 컨테이너가 16rem보다 더 좁아져도 열이 밖으로 밀리지 않습니다. 긴 URL이 카드 안에 있다면 URL을 표시하는 요소에도 overflow-wrap: anywhere를 적용할 수 있습니다."],
      },
    ],
  },
  {
    slug: "git-restore-reset-revert",
    title: "Git의 restore, reset, revert 정리",
    date: "2026-11-03",
    summary: "작업 파일, 스테이지, 커밋 이력 중 어디를 되돌릴지에 따라 세 명령을 구분합니다.",
    tags: ["Git"],
    sections: [
      {
        id: "restore",
        title: "파일이나 스테이지만 되돌리기",
        paragraphs: ["git restore로 작업 파일을 되돌리기 전에 git diff로 사라질 내용을 확인합니다. 스테이지에서만 빼고 작업 파일의 수정은 유지하려면 --staged를 사용합니다."],
        example: {
          label: "Shell",
          code: "git diff --staged -- notes.md\ngit restore --staged -- notes.md\ngit status --short",
        },
      },
      {
        id: "reset",
        title: "로컬 브랜치의 위치 옮기기",
        paragraphs: ["커밋을 인자로 준 git reset은 현재 브랜치가 가리키는 위치를 옮깁니다. --soft를 쓰면 스테이지와 작업 파일은 그대로 두므로 마지막 로컬 커밋을 다시 묶을 때 쓸 수 있습니다."],
      },
      {
        id: "revert",
        title: "공유한 변경을 새 커밋으로 되돌리기",
        paragraphs: ["공유한 커밋을 취소하려면 git revert로 반대 변경을 담은 커밋을 만듭니다. 다른 사람이 기존 커밋을 기준으로 작업했더라도 이력을 그대로 따라갈 수 있습니다."],
      },
    ],
  },
  {
    slug: "reproducible-debugging-notes",
    title: "다시 따라 할 수 있는 디버깅 기록",
    date: "2026-10-27",
    summary: "재현에 필요한 입력, 실제 결과, 수정 후 확인 방법을 짧은 개발 노트에 남깁니다.",
    tags: ["개발 노트", "Git"],
    sections: [
      {
        id: "reproduce",
        title: "처음 실패한 입력 남기기",
        paragraphs: ["‘검색이 깨졌다’는 설명만으로는 같은 상태를 만들기 어렵습니다. 어떤 페이지에서 어떤 값을 입력했고, 어떤 동작을 했을 때 실패했는지를 한 줄씩 남깁니다."],
      },
      {
        id: "compare",
        title: "기대한 결과와 실제 결과 나란히 쓰기",
        paragraphs: ["예를 들어 검색어 앞뒤에 공백을 넣어도 같은 항목을 찾길 기대했는데 결과가 비었다고 적습니다. 이렇게 쓰면 데이터가 빠졌는지 입력이 정리되지 않았는지 좁혀 볼 수 있습니다."],
      },
      {
        id: "verify",
        title: "같은 입력으로 수정 확인하기",
        paragraphs: ["수정 뒤에는 처음 실패한 입력을 그대로 다시 넣습니다. 일반 입력과 공백만 있는 입력도 확인하고, 확인한 결과를 기록해 다음 사람이 같은 범위를 검증할 수 있게 합니다."],
      },
    ],
  },
];

export function tagHref(tag?: string) {
  return tag ? `/?tag=${encodeURIComponent(tag)}#posts` : "/#posts";
}

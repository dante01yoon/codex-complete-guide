# 6장 MCP로 외부 도구와 데이터 연결하기

『코덱스 완벽 가이드』 6장 실습 자료입니다. 챗GPT 앱(macOS)과 Codex CLI 0.177.4, GPT-6.2-Sol(medium)로 진행했습니다. 작성 기준일은 2026년 12월 15일입니다.

| 폴더·파일 | 내용 |
|---|---|
| `README.md` | [실습 06] Notion MCP 연결 방법과 프롬프트 |
| `library-mcp/` | 06.5 [심화] 공공 데이터로 만든 MCP 서버와 3D 지도 웹앱 |

인증 정보, API 키, 개인 토큰은 이 자료에 포함하지 않습니다.

## [실습 06] Notion MCP로 작업 결과 정리하기

5장 [실습 05]에서 만든 습관 트래커의 인계 노트(`docs/NOTES.md`)를 Notion 페이지로 정리합니다.

### 1. Notion MCP 서버 추가

챗GPT 앱에서 [Settings > Plugins > MCPs]를 열고 [Add > Add MCP server]를 누릅니다.

| 항목 | 값 |
|---|---|
| Name | `notion_mcp` |
| Type | Streamable HTTP |
| URL | `https://mcp.notion.com/mcp` |

CLI에서는 다음 명령으로 같은 서버를 추가할 수 있습니다. 앱과 CLI는 `~/.codex/config.toml`을 함께 씁니다.

```sh
codex mcp add notion_mcp --url https://mcp.notion.com/mcp
codex mcp login notion_mcp
```

### 2. OAuth로 로그인

목록에서 `notion_mcp` 옆의 [Authenticate]를 누르면 브라우저에 Notion 승인 화면이 열립니다. 연결할 워크스페이스와 요청 권한을 확인하고 승인합니다.

### 3. 계획을 먼저 확인하고 페이지 만들기

```text
노션 MCP로 내 워크스페이스에 연결되는지 확인하고, 앞에서 만든 인계 메모를 노션 페이지로 정리해줘. 바로 만들지 말고 페이지 제목과 위치, 구성부터 먼저 보여줘.
```

계획을 확인한 뒤 진행하라고 답하면 코덱스가 Notion에 페이지를 만들고 링크를 알려 줍니다. 외부 서비스에 무언가를 만들거나 바꾸는 작업은 이렇게 실행 전에 계획을 먼저 확인하세요.

## 06.5 [심화] 공공 데이터로 나만의 MCP 서버 만들기

공식 MCP 서버가 없는 데이터는 코덱스에게 MCP 서버를 만들게 해서 연결할 수 있습니다. `library-mcp/`는 공공데이터포털의 [전국도서관표준데이터](https://www.data.go.kr/data/15013109/standard.do)를 읽는 STDIO MCP 서버와, 그 서버로 모은 데이터를 MapLibre GL JS + OpenFreeMap 3D 지도로 보여 주는 웹앱입니다.

> **실습 전용입니다.** 이 서버와 데이터, 웹앱은 개인 학습과 실습에만 사용하세요. 서버나 웹앱을 인터넷에 배포하거나, 가공한 데이터를 공개·재배포하지 마세요. 공공데이터마다 이용 조건이 다르고, 조건이나 관련 법령을 어기면 법적 책임을 질 수 있습니다. 실제로 공개하려면 데이터 페이지의 이용 조건을 먼저 확인하세요. 이 서버는 전화번호 열을 읽지 않습니다.

저장소에는 공공데이터포털 원본 CSV는 넣지 않았고, 실습으로 수집한 예시 데이터(`web/libraries.json`)만 웹앱 실행 확인용으로 포함했습니다. MCP 서버를 직접 돌리려면 아래 순서대로 원본 CSV를 내려받아 빌드하세요.

### 1. 데이터 준비와 의존성 설치

1. 공공데이터포털에서 전국도서관표준데이터 CSV를 내려받아 `library-mcp/전국도서관표준데이터.csv`로 저장합니다. 파일은 CP949로 인코딩되어 있습니다.
2. 의존성을 설치하고 TypeScript 서버 코드를 빌드합니다(`dist/server.js` 생성).

```sh
cd library-mcp
npm ci
npm run build
```

### 2. 챗GPT 앱에 STDIO 서버로 등록

[Settings > Plugins > MCPs]에서 [Add > Add MCP server]를 열고 다음과 같이 입력합니다.

| 항목 | 값 |
|---|---|
| Name | `library-mcp` |
| Type | STDIO |
| Command to launch | node 실행 파일의 절대 경로(`which node`로 확인) |
| Arguments | `library-mcp/dist/server.js`의 절대 경로 |

### 3. 책에서 사용한 프롬프트

서버 만들기(1단계):

```text
이 폴더의 전국 도서관 CSV 파일을 읽는 MCP 서버를 만들어줘. 도서관 검색, 시도별 통계, 상세 조회 기능만 넣고 전화번호는 빼줘.
```

실행 확인과 앱 등록 정보 안내(2단계):

```text
서버를 실행해서 잘 동작하는지 확인하고, 챗GPT 앱에 등록할 명령과 인자를 알려줘.
```

시각화 웹앱 만들기:

```text
library-mcp 도구로 전국 도서관 데이터를 가져와 시도별 차트·지도·이름 검색이 되는 웹페이지를 만들어줘. 완성하면 내장 브라우저로 열어 확인해줘.
```

3D 지도로 바꾸기:

```text
지도를 3D로 바꿔서 도서관마다 장서 수에 비례하는 기둥을 세우고, 시도를 고르면 그 지역으로 부드럽게 이동하게 해줘. 이미 받아 둔 데이터를 그대로 쓰고 완성하면 내장 브라우저로 확인해줘.
```

### 4. 웹앱 실행

```sh
python3 -m http.server 8765 --bind 127.0.0.1 --directory web
```

http://127.0.0.1:8765 에서 엽니다. 내 컴퓨터에서만 실행하세요. 지도 아래의 OpenFreeMap·OpenMapTiles·OpenStreetMap 출처 표시는 지우지 마세요.

![3D 지도 화면](library-mcp/web/screenshots/maplibre-3d.jpg)

책을 쓸 때의 결과(GPT-6.2-Sol(medium)): 서버 제작 2분 19초(3,601행, 세 도구 실제 호출 검증), 웹앱 제작 5분 47초(MCP 도구 호출 3,639번), 3D 전환 4분 40초(장서 2,500권당 기둥 높이 1m).

자세한 서버 구조는 [library-mcp/README.md](library-mcp/README.md), 웹앱은 [library-mcp/web/README.md](library-mcp/web/README.md)를 보세요.

# 전국 도서관 MCP 서버

> **실습 전용입니다.** 이 서버와 데이터는 개인 학습과 실습에만 사용하세요. 서버를 인터넷에 배포하거나, 가공한 데이터를 공개·재배포하지 마세요. 공공데이터마다 이용 조건(출처 표시, 상업적 이용, 변경 허용 등)이 다르며, 조건이나 관련 법령을 어기면 법적 책임을 질 수 있습니다. 공개하려면 데이터 페이지의 이용 조건을 먼저 확인하세요.

## 데이터 준비

CSV 파일은 저장소에 포함하지 않습니다. [공공데이터포털 전국도서관표준데이터](https://www.data.go.kr/data/15013109/standard.do)에서 CSV를 내려받아 이 폴더에 `전국도서관표준데이터.csv` 이름으로 넣으세요. 파일은 CP949로 인코딩되어 있으며 서버가 자동으로 판별합니다.

Node.js 20 이상 / ESM (`server.mjs`) / 공식 MCP TypeScript SDK (`@modelcontextprotocol/sdk`) / STDIO.

## 설치와 실행

```sh
npm ci
node server.mjs
```

STDIO 서버는 MCP 클라이언트가 프로세스를 시작하고 stdin/stdout으로 통신합니다.
터미널에서 직접 실행하면 입력을 기다리는 것이 정상입니다. 로그는 stderr에만 씁니다.
CSV는 `server.mjs` 기준으로 같은 폴더에서 찾으므로 실행 작업 폴더에 의존하지 않습니다.

## CSV 처리

- 실행 시 UTF-8을 먼저 엄격 검사하고 실패하면 `iconv-lite`로 CP949 해독합니다(3,601행).
- 필수 열(`도서관명`, `시도명`, `시군구명`, `도서관유형`, `소재지도로명주소`, `운영기관명`, `자료수(도서)`, `데이터기준일자`)이 없으면 시작을 중단합니다.
- 쉼표, 따옴표, 필드 안의 줄바꿈은 `csv-parse/sync`로 처리합니다.
- 전화·연락처·팩스 관련 열(`/전화|연락처|팩스|phone|tel(?:ephone)?|fax/i`)은 파싱 단계에서 제거합니다.
- 원본 CSV 파일은 수정하지 않습니다.

## 도구

| 도구 | 인자 | 결과 |
| --- | --- | --- |
| `search_libraries` | `sido?`, `sigungu?`, `keyword?`, `limit?`(기본 20, 최대 100), `offset?`(기본 0) | 총 검색 수, 페이지, 다음 offset, 도서관 요약과 ID(`library-1` ~ `library-3601`) |
| `stats_by_region` | `sido?` | 시도별 도서관 수·도서 장서 수(`자료수(도서)`)·누락 수(`missingBookCount`) |
| `get_library` | `id` | 전화번호를 제외한 원본 상세 열 |

## 실제 검증(GPT-6.2-Sol(medium), 2026-12-07)

- `tools/list` 및 세 도구 호출 검증 완료.
- `search_libraries` (`서울`, `마포구`, `중앙`): 마포중앙도서관 1건 반환.
- `get_library` (`library-3459`): 주소와 데이터 기준일 조회 및 전화번호 제외 확인.
- `stats_by_region` (`서울특별시`): 536건, 도서 장서 13,835,680권 반환.

## ChatGPT 데스크톱 앱 등록

설정 ➝ 플러그인 ➝ MCP 탭에서 [추가] ➝ [MCP 서버 추가]를 열고 다음 값을 입력합니다.

- 이름: `library-mcp`
- 유형: `STDIO`
- 실행 명령: `/path/to/node` (`which node`로 확인)
- 인자: `/path/to/library-mcp/server.mjs`

`~/.codex/config.toml`에 직접 적을 때는 다음과 같습니다.

```toml
[mcp_servers.library-mcp]
command = "/path/to/node"
args = ["/path/to/library-mcp/server.mjs"]
```

# 전국 도서관 MCP 서버

이 폴더의 `전국도서관표준데이터.csv`를 읽는 로컬 MCP 서버입니다. CSV는 서버를 시작할 때 읽으며 전화번호와 팩스 열은 데이터를 불러올 때 제외합니다.

## 실행

Node.js 20 이상과 npm이 필요합니다. 이 폴더에서 아래 명령을 실행하세요.

```sh
npm ci
npm run build
npm start
```

서버는 표준 입출력(stdio)으로 MCP 클라이언트와 통신합니다. 현재 파일은 CP949이며 UTF-8 CSV도 읽을 수 있습니다. CSV를 교체한 뒤에는 서버를 다시 시작하세요.

## Codex 연결

기존 서버와 함께 사용하려면 `~/.codex/config.toml`에 아래 설정을 추가하고 Codex를 다시 시작하세요. 다른 컴퓨터에서는 두 실행 경로를 설치 위치에 맞게 바꾸세요.

```toml
[mcp_servers.library-mcp]
command = "/Users/내이름/.nvm/versions/node/v24.14.1/bin/node"
args = ["/Users/내이름/Documents/library-mcp/dist/server.js"]
default_tools_approval_mode = "prompt"
```

## 도구

| 도구 | 기능 | 입력 예시 |
| --- | --- | --- |
| `search_libraries` | 시도·시군구와 키워드로 검색합니다. 키워드는 이름·주소·운영기관·유형에 적용됩니다. | `{"sido":"서울","keyword":"마포중앙도서관"}` |
| `stats_by_region` | 시도별 도서관 수와 장서 수를 집계합니다. 빈 입력으로 전국을 집계합니다. | `{"sido":"경기"}` |
| `get_library` | 검색 결과의 ID로 주소, 운영시간, 휴관일, 데이터 기준일 등 상세 정보를 조회합니다. | `{"id":"검색 결과의 id"}` |

검색 조건을 여러 개 지정하면 모두 일치하는 결과를 반환합니다. 한 번에 최대 100건을 반환하며, 응답의 `nextOffset`을 다음 호출의 `offset`으로 넣으면 이어서 조회할 수 있습니다.

통계는 CSV의 시도 표기를 유지합니다. 장서는 `자료수(도서)` 열을 합산하며 누락되거나 숫자로 해석할 수 없는 값은 `missingBookCount`에 집계합니다.

## 검증

```sh
npm test
npm run verify
```

두 번째 명령은 MCP 클라이언트로 서버를 연결해 도구 목록과 세 도구의 실제 응답을 확인합니다.

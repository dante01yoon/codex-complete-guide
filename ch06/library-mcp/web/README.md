# 전국 도서관 지도

HTML, CSS, JavaScript로 만든 한 페이지 웹앱입니다. 외부 라이브러리는 MapLibre GL JS 6.21.0만 CDN에서 불러옵니다. 배경 지도는 OpenFreeMap Liberty 벡터 타일을 사용하며 확대 시 OpenMapTiles 건물을 3D로 표시합니다. 차트는 CSS로 직접 표시합니다.

프로젝트 루트에서 실행:

```sh
python3 -m http.server 8765 --bind 127.0.0.1 --directory web
```

http://127.0.0.1:8765 에서 엽니다. 실행 중인 앱은 저장된 JSON(`web/libraries.json`)만 읽으며 MCP 서버에 다시 요청하지 않습니다. 지도 라이브러리와 배경 타일에는 인터넷 연결이 필요합니다.

## 데이터 수집

`web/libraries.json`은 저장소에 포함하지 않습니다. `library-mcp`를 챗GPT 앱에 등록한 뒤 책 06.5의 프롬프트로 코덱스에게 데이터를 모으게 하면 같은 파일이 만들어집니다. 만든 웹앱은 내 컴퓨터에서만 실행하고 배포하지 마세요.

| MCP 도구 | 호출 수 | 목적 |
| --- | ---: | --- |
| `stats_by_region` | 1 | 전국 및 시도별 집계 |
| `search_libraries` | 37 | 100행씩 전체 37페이지 조회 |
| `get_library` | 3,601 | 전체 3,601행의 좌표·기준일 상세 조회 |
| 합계 | 3,639 | 모든 호출 성공 |

전국 3,601곳, 자료수(도서) 149,043,414권, 원본 시도 표기 18개입니다. 좌표가 없거나 잘못된 104곳은 검색·통계에 포함하며 지도에서는 제외합니다(지도 표시 3,497곳).

## 3D 지도

- 도서관 기둥은 장서 수에 비례하여 **장서 2,500권당 1m**(장서 1만 권당 4m) 높이로 표시합니다.
- 건물은 OpenFreeMap Liberty 스타일의 3D 건물 레이어로 표시합니다.
- 기울기·좌우 회전 버튼과 우클릭 드래그를 지원하며, 시도를 고르면 해당 지역으로 부드럽게 이동(`flyTo`)합니다.
- 지도 하단에는 `OpenFreeMap © OpenMapTiles Data from OpenStreetMap` 출처를 항상 표시합니다.
- 3D 전환 시 기존 `web/libraries.json`을 그대로 사용했으며 MCP 서버를 다시 호출하지 않았습니다.

참고: https://openfreemap.org/quick_start/ 및 https://maplibre.org/maplibre-gl-js/docs/API/classes/Map/

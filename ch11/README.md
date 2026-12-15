# 11장 오픈 API와 웹 크롤링으로 외부 데이터 활용하기

『코덱스 완벽 가이드』 11장 실습 자료입니다. 챗GPT 앱(macOS, Codex CLI 0.174.0 내장)과 GPT-6.2-Sol(medium)로 진행했습니다. 작성 기준일은 2026년 12월 8일입니다.

| 폴더 | 내용 |
|---|---|
| `ev-map/` | [실습 11] 서울 전기차 충전소 3D 대시보드. 공공데이터포털 수집·캐시 스크립트(`fetch_chargers.py`), 충전소 단위 집계 스크립트(`prepare_dashboard.py`), 집계 데이터(`public/chargers.json`, 약 2.2MB), 3D 지도 화면(`index.html`, `src/`) |
| `books-crawl/` | 11.2 크롤링 예제. `books.toscrape.com` 목록 1~3페이지 수집(`scrape_books.py`, 60권 `books.csv`)과 Playwright로 `quotes.toscrape.com/js/` 수집(`scrape_quotes.py`, 10쌍 `quotes.csv`) |

## 본문에서 사용한 프롬프트 (GPT-6.2-Sol, medium)

### 11.1 오픈 API 문서 확인
- `https://www.data.go.kr/data/15076352/openapi.do 의 API 문서를 읽고, 충전소 정보와 충전기 상태를 받으려면 어떤 주소로 어떤 값을 보내야 하는지 표로 정리해 줘. 그리고 인증키 없이 요청을 한 번 보내서 어떤 응답이 오는지 보여 줘` (47초)

### [실습 11] 전기차 충전소 현황 지도 대시보드 만들기 (`ev-map/`)
1. **키 확인 및 `.gitignore` 생성** (1분 8초): `저장해 둔 인증키는 보여 주지 말고, 서울 전기차 충전기 10개만 받아 어떤 항목이 오는지 표로 정리해 줘. 인증키 파일이 Git에 올라가지 않게도 막아 줘.`
2. **페이지 분할 수집 및 캐시** (5분 36초): `서울 충전소 정보와 충전기 상태를 모두 받아 파일로 저장해 줘. 다시 실행할 때는 저장한 파일을 써서 API를 또 부르지 않게 해 주고, 두 번 실행해 확인해 줘.`
   - 실행 결과: 서울 충전소 13,155곳 · 충전기 76,904대 저장(`data/stations.json`, `data/status.json`), 최근 10분 내 갱신 970건 반영 → 첫 실행 9회 호출, 두 번째 실행 0회 호출
3. **3D 대시보드 구현** (7분 16초): `받아 둔 데이터로 서울 전기차 충전소 3D 지도 대시보드를 만들어 줘. 충전기 수만큼 높아지고 상태별 색이 다른 기둥과 옆 패널의 상태별 개수를 보여 주고, 완성하면 내장 브라우저로 확인해 줘.`
   - 실행 결과: 충전소 13,066곳, 충전기 76,236기(삭제 표시 668기 제외), 집계 JSON(`public/chargers.json`) 약 2.2MB

### 11.2 · 11.3 웹 크롤링 (`books-crawl/`)
1. **HTML 선택자 확인** (16초): `https://books.toscrape.com 첫 페이지의 HTML 구조를 살펴보고, 책 제목·가격·재고·별점이 각각 어떤 태그와 CSS 선택자에 들어 있는지 표로 정리해 줘. 아직 코드는 만들지 마.`
2. **`robots.txt`와 이용 조건 확인** (13초): `크롤링하기 전에 https://books.toscrape.com 의 robots.txt와 이용 조건을 확인해 줘. 수집해도 되는지, 요청 간격은 얼마로 하면 좋을지 알려 줘.`
3. **도서 목록 CSV 수집** (49초): `목록 1부터 3페이지까지 책 제목·가격·재고·별점(1부터 5까지 숫자)을 수집해 CSV 파일로 저장하는 스크립트를 만들고 실행해 줘. 요청 사이에는 1초씩 쉬어 줘.`
4. **Playwright로 `quotes.csv` 수집** (1분 14초): `이번에는 https://quotes.toscrape.com/js/ 첫 페이지에서 명언과 저자를 같은 방식으로 수집해 줘. 안 되면 이유를 설명하고 브라우저를 자동으로 열어 읽는 방법으로 바꿔서 CSV 파일로 저장해 줘.`
5. **Computer Use로 화면 읽기** (16초, `@Chrome` → `[Chrome · 컴퓨터 사용]`): `https://quotes.toscrape.com/js/ 를 열고, 화면에 보이는 첫 3개의 명언과 저자를 읽어서 표로 알려 줘. 코드나 파일은 만들지 마.`

## ev-map 실행 방법

저장소에는 화면에 필요한 집계 파일(`public/chargers.json`)이 포함되어 있어 인증키 없이도 바로 지도를 볼 수 있습니다.

```sh
cd ev-map
npm ci
npm run dev
```

최신 데이터로 다시 받으려면 공공데이터포털에서 [한국환경공단_전기자동차 충전소 정보](https://www.data.go.kr/data/15076352/openapi.do)를 활용신청하고, `.env.example`을 `.env`로 복사해 일반 인증키(Decoding)를 넣은 뒤 실행합니다.

```sh
cd ev-map
python3 fetch_chargers.py
python3 prepare_dashboard.py
```

`fetch_chargers.py`가 만드는 원본 파일(`data/stations.json`, `data/status.json`, 약 73MB)은 저장소에 올리지 않았습니다.

## books-crawl 실행 방법

```sh
cd books-crawl
python3 scrape_books.py
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt && playwright install chromium
python3 scrape_quotes.py
```

## 주의

- `.env`는 저장소에 올리지 마세요. 인증키를 채팅이나 코드에 직접 붙여 넣지 않습니다.
- 데이터 출처: 한국환경공단, 공공데이터포털(공공누리 제1유형). 데이터는 수집 시점(2026년 12월 8일 KST)의 값입니다.
- 위치 정보를 이용한 서비스를 사업으로 운영하려면 위치기반서비스사업 신고가 필요할 수 있습니다. 이 실습은 내 컴퓨터에서 확인하는 데까지만 진행합니다.
- 크롤링 예제는 연습용으로 공개된 toscrape 사이트에서만 실행하세요. 요청 사이에 1초씩 쉽니다.

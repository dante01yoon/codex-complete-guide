# 8장 바이브 코딩과 에이전트 개발에 필요한 개발 지식

『코덱스 완벽 가이드』 8장 실습 자료입니다. 챗GPT 앱(macOS)과 GPT-6.2-Sol(medium)로 진행했습니다. 작성 기준일은 2026년 12월 7일입니다.

| 파일 | 내용 |
|---|---|
| `recommend.mjs` | 08.4 구조화된 출력 예제. 오픈라우터 모델(`openai/gpt-4.1-nano`)에게 서울 도서관을 추천받아 `name`, `district`, `reason` 세 칸의 JSON으로 받습니다. |
| `package.json` | 예제에 필요한 패키지(`openai`, `zod`) |

## 실행 방법

1. 4장에서 발급한 오픈라우터 API 키를 이 폴더의 `.env.local`에 적습니다. 이 파일은 Git에 올리지 마세요.

   ```text
   OPENROUTER_API_KEY=발급받은-키
   ```

2. 패키지를 설치하고 실행합니다.

   ```sh
   npm install
   npm run recommend
   ```

## 책에서 사용한 프롬프트

챗GPT 앱에서 실습 폴더를 프로젝트로 열고 새 채팅을 시작한 뒤 보냈습니다.

```text
.env.local의 OPENROUTER_API_KEY와 openai·zod 패키지로 서울 도서관 한 곳을 name, district, reason JSON 스키마로 추천받는 recommend.mjs를 만들어 실행해줘. 모델은 OpenRouter에서 구조화된 출력을 지원하는 저렴한 openai/ 모델로 골라줘.
```

## 08.3 API 요청 실습

키 없이 쓸 수 있는 Open-Meteo 날씨 API에 코덱스가 직접 요청을 보내게 했습니다. 실습 폴더를 프로젝트로 연 새 채팅에서 다음처럼 요청했습니다.

```text
Open-Meteo 날씨 API로 서울의 현재 기온을 직접 요청해 보고, 요청 주소와 메서드, 상태 코드, 받은 JSON, 현재 기온이 들어 있는 위치를 차례로 보여줘.
```

코덱스는 20초 만에 아래 주소로 GET 요청을 보내 200 OK를 받았고, 현재 기온이 `current.temperature_2m`에, 단위가 `current_units.temperature_2m`에 들어 있다고 정리했습니다. 터미널에서도 같은 요청을 보낼 수 있습니다.

```sh
curl "https://api.open-meteo.com/v1/forecast?latitude=37.5665&longitude=126.9780&current=temperature_2m&timezone=Asia%2FSeoul"
```

## 08.4 구조화된 출력에서 눈여겨볼 점

구조화된 출력은 형식만 보장합니다. 이번 실습에서 코덱스는 공식 자료로 확인한 서울 공공도서관 후보(`서울도서관`, `정독도서관`)를 코드에 함께 넣어 자치구까지 정확한 JSON(`"name": "서울도서관"`, `"district": "중구"`)을 얻었습니다. 실제 서비스에서도 믿을 수 있는 데이터를 함께 주거나 도구로 붙여 내용을 검증하세요.

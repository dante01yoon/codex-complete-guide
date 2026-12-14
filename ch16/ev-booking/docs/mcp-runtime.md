# MCP 예약 서버 연결

Node.js 24 환경에서 프로젝트 루트의 `.env`에 15장 시연용 주문서형 테스트 키를 설정하고 `npm run checkout`으로 결제 화면을 실행한다. MCP 호스트의 stdio 명령은 `node`로 지정하고 인수로 [`src/mcp/demo-runtime.ts`](../src/mcp/demo-runtime.ts)의 절대 경로를 전달한다.

검색은 11장 `../ev-map/data/stations.json`과 `status.json`을 읽는다. 데이터 위치가 다르면 MCP 호스트에 `EV_MAP_DATA_DIR`의 절대 경로를 지정한다. 강남역 1km 이내의 CCS1 호환 충전기를 반환하고 `reservationEligible`로 이용 제한, 운영 시간, 저장 상태에 따른 현재 예약 자격을 표시한다.

MCP와 결제 서버는 기본적으로 프로젝트 루트의 `.codex/mcp-holds.sqlite`를 공유한다. 기본 포트 5180 또는 기본 DB 경로를 바꿀 경우 양쪽 프로세스에 같은 `EV_BOOKING_PORT` 또는 `EV_BOOKING_DB_PATH` 값을 설정한다. 예약 시작·종료 인수에는 시간대 오프셋을 포함한다. 로컬 통합에서는 두 프로세스가 같은 컴퓨터의 시계를 사용하며 `expiresAt`은 Unix 밀리초로 반환한다.

운전자는 `hold_charger`에서 받은 ID를 자신의 터미널에 입력해 해당 임시 확보를 승인한다.

```sh
npm run approve -- <holdId>
```

명령은 프로젝트의 `.codex/approvals/<holdId>.json`에 승인을 기록한다. 이 로컬 시연의 승인 경계는 승인 디렉터리에 대한 파일 쓰기 권한이다. 승인 후 같은 `holdId`로 `request_payment_link`를 호출하면 15장 결제 화면의 해당 주문 링크가 열린다. 화면 새로고침과 링크 재요청에도 주문 ID와 최초 임시 확보 만료 시각을 사용한다. 만료 정각부터 결제창과 결제 버튼을 차단한다. 그 전에 열린 결제창에서 돌아온 승인 결과는 같은 만료 시각으로 판정하며, 늦게 승인된 3,000원은 전액 취소한다.

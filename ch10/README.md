# 10장 수파베이스로 데이터 저장하고 사용자 보호하기

『코덱스 완벽 가이드』 10장 실습 자료입니다. 챗GPT 앱(macOS, 라이트 모드)과 **GPT-6.2-Sol(medium)**으로 진행했습니다. 작성 기준일은 2026년 12월 7일입니다.

`team-kanban/`은 [실습 09]에서 만들고 [실습 10]에서 로그인과 멤버 전용 RLS 권한을 붙인 팀 칸반 보드입니다. Vite, React, 타입스크립트, `@supabase/supabase-js`로 만들었습니다.

## 주요 파일

| 파일 | 내용 |
|---|---|
| `team-kanban/supabase/migrations/` | 보드·컬럼·카드 테이블, `temp_` 임시 정책, Realtime, 멤버십, 멤버 전용 RLS 교체 마이그레이션 5개 |
| `team-kanban/src/App.tsx` | 로그인·회원가입·로그아웃, 보드 생성·선택, 멤버 초대·내보내기 화면 |
| `team-kanban/src/BoardView.tsx` | 칸반 보드(할 일·진행 중·완료), 카드 추가·드래그 이동, Realtime 구독 및 ‘실시간 연결됨’ 표시 |
| `team-kanban/src/board.ts` | Supabase 조회·카드 이동·멤버 초대/내보내기 호출 로직 |
| `team-kanban/docs/rls-permissions.md` | [실습 10] 역할별 기대 권한표와 전후 DB 테스트 결과(43/53 → 53/53) |
| `team-kanban/supabase/checks/board-rls.sql` | 4역할(alice·bob·carol·anon) 실제 DB 권한 검증 SQL(53개 검사, 롤백) |

## 실습 프롬프트 및 실행 결과 (GPT-6.2-Sol medium)

1. **10.2 04 — Supabase 연결 확인** (14초)
   > `@Supabase 수파베이스에 연결되어 있는지 확인하고, 내 계정의 조직과 프로젝트 목록을 보여 줘. 아직 아무것도 만들거나 바꾸지 마.`
   - 조직 1개·프로젝트 목록 조회 확인(읽기만 수행).

2. **10.2 05 — 수파베이스 프로젝트 생성** (26초)
   > `@Supabase 지금 연결된 조직의 서울 리전(ap-northeast-2)에 team-kanban 프로젝트를 만들어 줘. 무료 플랜으로 비용이 0원인지 먼저 확인하고, 만든 뒤 상태와 API 주소만 알려 주고 키는 출력하지 마.`
   - 무료 플랜 월 0원 확인 후 서울 리전에 `ACTIVE_HEALTHY` 상태로 생성, 키 미출력.

3. **[실습 09] 01 — 데이터 구조 및 마이그레이션** (46초)
   - 문서 폴더에 `team-kanban` 폴더를 만들고 챗GPT 앱 `[프로젝트 선택]`으로 ‘팀 칸반 보드’ 프로젝트를 열어 새 채팅 시작.
   > `@Supabase team-kanban 프로젝트에 보드(boards)·컬럼(columns)·카드(cards) 테이블을 마이그레이션으로 만들고, 컬럼과 카드에 순서(position) 칸을 둬. 테이블 관계를 표로 정리해 주고, 로그인과 화면 코드는 아직 만들지 마.`
   - 세 테이블과 외래 키(`board_id`, `column_id`), `position` 제약, RLS 활성화 완료.

4. **[실습 09] 02 — 칸반 보드 화면과 임시 정책**
   > `@Supabase Vite·React·타입스크립트로 ‘우리 팀 보드’(할 일·진행 중·완료) 칸반 화면을 만들고, 카드 추가와 드래그 이동(순서 저장)을 supabase-js로 연결해 줘. 지금은 anon 임시 RLS 정책(이름 앞에 temp_)을 쓰고, 주소와 키는 .env.local(.gitignore 포함)에 둔 뒤 내장 브라우저로 동작을 확인해 줘.`
   - 내장 브라우저에서 카드 추가·같은 컬럼 재정렬·다른 컬럼 드래그 이동·새로고침 후 유지 및 `npm run build` 통과.

5. **[실습 09] 03 — 실시간 반영(Realtime)**
   > `@Supabase 수파베이스 Realtime으로 cards와 columns 변경을 구독해 다른 사람의 수정이 새로고침 없이 반영되게 하고, 오른쪽 위에 ‘실시간 연결됨’ 표시를 넣어 줘. 내장 브라우저 탭 두 개로 열어 실시간 반영을 확인해 줘.`
   - 두 탭에서 카드 이동·컬럼 변경 실시간 반영 및 ‘실시간 연결됨’ 표시, `npm run build` 통과.

6. **[실습 10] 01 — 로그인·멤버십·초대**
   > `@Supabase 수파베이스 Auth로 회원가입·로그인·로그아웃 화면과 board_members(생성자 owner, 이메일 멤버 초대) 기능을 추가해 줘. 이메일 확인 없이 쓸 테스트 계정(alice, bob)을 만들어 비밀번호는 .env.local에만 저장하고, temp_ 정책은 그대로 둔 채 내장 브라우저로 초대까지 확인해 줘.`
   - `alice`·`bob` 테스트 계정 생성(`.env.local`에만 비밀번호 저장), `alice` 보드 생성 → `bob` 초대 → 실시간 공유 및 로그아웃 확인.

7. **[실습 10] 03 — RLS 테스트 선작성 및 정책 교체** (4분 50초)
   > `@Supabase 먼저 alice(owner)·bob(member)·carol(비멤버, 계정 생성)·anon 네 역할의 RLS 기대 권한표와 실제 DB 테스트를 써서 지금 상태에서 실패하는 걸 보여 줘. 그다음 temp_ 정책을 지우고 보드 멤버 전용 RLS와 owner 전용 초대·내보내기 정책을 적용해 테스트를 다시 돌려 전후 결과를 비교해 줘.`
   - 변경 전 **43/53 통과(10개 실패)** → `temp_` 정책 5개 및 익명 권한 제거 후 **53/53 모두 통과(0개 실패)**.

8. **10.4 — 보안 점검(advisors·RLS·시크릿)** (3분 26초)
   > `@Supabase 코드는 고치지 말고 수파베이스 보안 점검(advisors)과 RLS 정책 전수 검토 결과를 보고해 줘. 이 폴더·git 기록·빌드(dist)에 secret 키나 비밀번호가 없는지 확인하고(값은 출력 금지), 공개 키와 비밀 키를 표로 구분해 줘.`
   - Security Advisors 경고 1건(유출 비밀번호 차단 비활성화), 공개 테이블 4개·정책 6개 전수 검토(`temp_` 0개, `anon` 권한 없음), Realtime `DELETE` 이벤트 예외 지적, `dist` 3개 파일에 공개 키만 포함 확인.

## 실행 방법

1. 수파베이스에 프로젝트를 만들고 `team-kanban/supabase/migrations/`의 SQL을 순서대로 적용합니다.
2. `team-kanban/.env.example`을 `.env.local`로 복사하고 내 프로젝트의 주소와 publishable 키를 넣습니다.
3. 아래 명령으로 실행합니다.

```sh
cd team-kanban
npm ci
npm run dev
```

## 주의

- 마이그레이션을 순서대로 적용하면 [실습 09]의 `temp_` 정책은 마지막 마이그레이션에서 지워지고 멤버 전용 정책으로 바뀝니다. 중간 단계에서 멈춘 상태로 배포하지 마세요.
- `.env.local`은 저장소에 올리지 않습니다. secret 키(`service_role`)는 브라우저 코드에 절대 넣지 마세요.
- 실습을 마친 수파베이스 프로젝트는 일시 중지하거나 삭제하세요.

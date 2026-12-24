<img src="docs/readme/banner.png" width="100%" alt="Weather Fit — 나가서 들어올 때까지 몇 겹 입을지 답하는 날씨 코디. 1인 개인 프로젝트, 2026.07 ~ 12, AI 코딩 도구로 구현, 서버 없는 PWA. 코디 75벌 · 지역 161곳, 테스트 112개 통과, AI 재작성으로 12벌이 된 코디를 75벌로 복원. 오른쪽은 실제 화면: 오전 8시에 나가 저녁 7시에 들어올 때의 답과 겹 시간표">

<div align="center">

[![Deploy](https://github.com/MoriochoRadio/weather-fit/actions/workflows/deploy-pages.yml/badge.svg)](https://github.com/MoriochoRadio/weather-fit/actions/workflows/deploy-pages.yml) ![TypeScript](https://img.shields.io/badge/TypeScript-5.6-3178C6?logo=typescript&logoColor=white) ![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black) ![Vite](https://img.shields.io/badge/Vite-7-646CFF?logo=vite&logoColor=white) ![Vitest](https://img.shields.io/badge/Vitest-2-6E9F18?logo=vitest&logoColor=white)

**바로 보기 → [moriochoradio.github.io/weather-fit](https://moriochoradio.github.io/weather-fit/)**

**한국어** | [English](README.en.md)

</div>

> [!IMPORTANT]
> 개인용으로 만든 1인 프로젝트입니다. 코드와 데이터 파일은 AI 코딩 도구(Claude Code · Manus)로 만들었고, 내가 한 일과 AI가 한 일은 [아래](#ai와-나눈-일)에 나눠 적었습니다. 코디 75벌은 미리 정해 둔 남성복 목록이고 날씨는 Open-Meteo 예보라서, 실제 날씨나 개인 취향과 다를 수 있습니다.

## 한눈에 보기

<table>
<tr><th width="110" align="left">기획 의도</th><td>기온 숫자를 "오늘 몇 겹, 무슨 옷"이라는 답 하나로 바꿔, 옷장 등록 없이 열자마자 보여 주자</td></tr>
<tr><th align="left">기간 · 인원</th><td>2026.07 ~ 12 · 1인 · 개인 프로젝트</td></tr>
<tr><th align="left">기술</th><td>TypeScript · React 19 · Vite 7 · Tailwind CSS 4 · Vitest · Open-Meteo 예보 API · GitHub Actions · GitHub Pages</td></tr>
<tr><th align="left">내 역할</th><td><b>풀 문제와 목표 정함, AI 코딩 도구에 구현을 맡기고 써 보며 수정 요구, 다른 AI에게 맡긴 재작성 뒤 줄어든 코디 · 지역 · 테스트 수를 직접 세어 확인하고 복원 결정, GitHub Pages 공개 배포</b></td></tr>
<tr><th align="left">주요 결과</th><td>배포된 웹앱: 4스타일 × 6기온대 <b>코디 75벌</b> · 전국 <b>161곳</b> · 옷 이름 풀이 75개<br>AI 재작성으로 12벌 · 5곳 · 테스트 0개가 된 것을 <b>75벌 · 161곳</b>으로 복원 (2026-08-14)<br>배포 전 자동 검사에서 <b>테스트 112개 통과</b> · 코드를 올릴 때마다 도는 자동 배포(push) 24회 모두 성공 (2026-12-24 기준)</td></tr>
</table>

<p align="center">
<a href="#1-왜-만들었나">왜 만들었나</a> ·
<a href="#2-무엇을-하나">무엇을 하나</a> ·
<a href="#3-어떻게-만들었나">어떻게 만들었나</a> ·
<a href="#4-결과와-한계">결과와 한계</a> ·
<a href="#5-리뷰">리뷰</a> ·
<a href="#코드와-실행">코드와 실행</a>
</p>

## 1. 왜 만들었나

기온 숫자는 아는데 그것이 무슨 옷인지는 매번 따로 생각해야 했습니다. 15도가 얇은 니트인지 얇은 재킷인지, 비가 온다는데 신발을 바꿔야 하는지 같은 것입니다. 옷장을 등록하지 않아도 "오늘 날씨면 이 정도 두께"를 바로 알려 주는 것이 필요했습니다.

| 문제 | 지금은 | 이 프로젝트는 |
|---|---|---|
| **숫자와&nbsp;옷** | 기온 · 강수 확률을 보고 무슨 옷인지는 직접 바꿔 생각함 | 체감 기온을 6단계로 나눠 겹 수와 코디 한 벌로 보여 줌 |
| **하루의&nbsp;변화** | "최저 3° 최고 5°"만으로는 저녁에 한 겹 더 필요한지 알기 어려움 | 나가서 들어올 때까지 몇 시에 무엇을 벗고 입는지 시간표로 그림 |
| **시작&nbsp;부담** | 옷장을 등록하고 사진을 찍는 준비가 먼저 필요함 | 등록 · 로그인 없이 열면 바로 답이 나오고, 기록은 그 기기에만 남김 |

## 2. 무엇을 하나

지역과 나가는 · 들어오는 시각을 고르면, 그동안의 시간별 체감 기온으로 몇 겹을 입을지 한 줄 답과 겹 시간표, 스타일별 남성 코디 한 벌이 나옵니다. 계산은 모두 브라우저 안에서 하고, 고른 지역 · 스타일 · 기록은 그 기기에만 저장합니다.

<img src="docs/readme/screens.png" width="100%" alt="휴대폰에서 본 실제 화면 네 장(2026-12-24 서울 예보). 1 답과 겹 시간표: 오전 8시에 나가서 저녁 7시에 들어오면 '니트에 두꺼운 패딩, 목도리까지 두르세요', 오후 2시부터 목도리와 장갑은 빼도 되고 저녁 6시부터 다시 입으라는 안내, 8시 ~ 19시 체감 -6° ~ 2°와 3겹+ · 3겹 · 3겹+ 막대, 추위를 타요 · 보통이에요 · 더위를 타요 선택. 2 오늘의 코디: 올드머니 · 캐주얼 · 포멀 · 미니멀 탭, '네이비 더블 코트 포멀 레이어'의 아우터 · 상의 · 하의 · 신발 · 소품, 아우터에 '없어요'를 눌러 '갖고 있는 가장 두꺼운 코트나 패딩'으로 바뀐 모습. 3 오늘 시간별 체감: 체감 · 기온 선과 겹 수가 바뀌는 0° 점선, 강수 확률 막대, 최저 -3° 최고 5°. 4 7일 예보와 옷차림: 24일 ~ 30일 날마다 3겹+와 최저 ~ 최고 막대">

| 쓰는 사람 | 할 수 있는 일 |
|---|---|
| **아침에 옷을 고르는 사람** | 나가는 · 들어오는 시각을 골라 몇 겹인지, 언제 벗고 다시 입는지, 우산 · 햇볕 대비가 필요한지 확인 |
| **코디가 필요한 사람** | 4개 스타일(올드머니 · 캐주얼 · 포멀 · 미니멀)로 오늘의 한 벌을 보고, 없는 옷은 "없어요"를 눌러 대신 입을 옷을 받음 |
| **한 주를 준비하는 사람** | 7일 예보의 날마다 겹 수, 내일 아침 8시 옷차림, 이번 주에 미리 꺼내 둘 것을 확인 |
| **자주 쓰는 사람** | 홈 화면에 설치(PWA)하고, 저장한 룩 · 착용 기록을 JSON 파일로 내보내고 불러옴 |

## 3. 어떻게 만들었나

서버 없이 브라우저가 예보를 직접 받아 계산합니다. 계산은 `client/src/engine/`의 함수로 떼어 테스트로 확인하고, 화면은 그 결과를 그립니다.

```mermaid
flowchart LR
    A[목표 · 요구사항<br/>등록 없이 · 서버 없이] --> B[Open-Meteo 예보<br/>브라우저에서 직접 호출]
    B --> C[응답 검증<br/>기기에 저장]
    C --> D[외출 시간 계산<br/>체감 6단계 → 겹 수]
    K[재작성 뒤 대조<br/>숫자를 세어 복원 결정] --> E[코디 75벌 · 지역 161곳<br/>고정 데이터]
    D --> F[코디 고르기<br/>같은 날은 같은 결과 · 비 보정]
    E --> F
    F --> G[화면<br/>React · PWA]
    G --> H[검사 뒤 배포<br/>테스트 · GitHub Pages]
    classDef mine fill:#FFFFFF,stroke:#C8322B,stroke-width:3px,color:#C8322B
    classDef plain fill:#FFFFFF,stroke:#9AA0A8,stroke-width:1px,color:#2B3038
    class A,K mine
    class B,C,D,E,F,G,H plain
```

<p align="center"><sub>빨간 굵은 테두리 = 내가 정하거나 확인한 단계 · 회색 = AI 코딩 도구로 만든 단계</sub></p>

### AI와 나눈 일

| | 맡은 일 |
|---|---|
| **AI&nbsp;코딩&nbsp;도구** | Claude Code: 요구사항 · 설계 문서 작성 지원, 코드 · 데이터 파일 · 테스트, 정리와 복원 작업, 12월 화면 개편. Manus: 2026-08-13 ~ 14 화면과 기능 전면 재작성. 2026-12-23 커밋까지 86개 중 47개에 Claude 공동 작성 표시가 있고 39개는 Manus 재작성 때의 커밋 |
| **나** | 풀 문제와 목표(등록 없이 즉시 · 서버 없이)를 정함, 써 보고 고칠 점을 요구, 재작성 뒤 코디 · 지역 · 테스트 수를 직접 세어 줄어든 것을 확인, 새 화면은 두고 데이터만 되살리기로 결정, GitHub Pages 공개 배포 |

<img src="docs/readme/restore.png" width="100%" alt="AI 재작성 앞뒤로 센 숫자. 재작성 전(2026-08-09, 92465b2) 코디 75벌 · 지역 161곳 · 테스트 283개 · 런타임 의존성 2개. AI 재작성 후(2026-08-14 12:51, d2e7390) 코디 12벌 · 지역 5곳 · 테스트 0개 · 런타임 의존성 51개. 데이터 복원(2026-08-14 15:04, 102c51b) 코디 75벌 · 지역 161곳 · 테스트 79개 · 런타임 의존성 8개. 지금(2026-12-23, c7f38ec) 코디 75벌 · 지역 161곳 · 테스트 112개 · 런타임 의존성 8개">

<p align="center"><sub>재작성으로 코디 · 지역 · 테스트가 줄고 쓰지 않는 의존성이 늘었습니다. 테스트는 복원 뒤에도 재작성 전 283개로 돌아가지 않았습니다.</sub></p>

<table>
<tr><th width="70" align="left">상황</th><td>2026-08-13 다른 AI 에이전트(Manus)에게 "더 좋게 만들어 달라"고 맡기자 전면 재작성본이 돌아왔습니다. 화면과 기능은 늘었지만 코디는 75벌 → 12벌, 지역은 161곳 → 5곳, 테스트는 0개가 되어 있었고, 커밋 39개의 제목에는 그 말이 없었습니다.</td></tr>
<tr><th align="left">한 일</th><td>숫자를 직접 세어 줄어든 것을 확인한 뒤, <b>새 화면과 기능은 그대로 두기로 정하고</b>, 재작성 직전 상태가 남은 백업 브랜치에서 코디 · 지역 · 용어 데이터와 테스트만 되살리는 작업을 Claude Code에 맡겼습니다. 공개 배포에 섞여 있던 디버그 수집 스크립트(약 25 KB)와 값이 채워지지 않은 분석 태그는 그보다 앞선 정리 커밋에서 같은 도구로 지웠습니다.</td></tr>
<tr><th align="left">결과</th><td>복원 커밋(2026-08-14)에서 <b>12벌 → 75벌 · 5곳 → 161곳 · 테스트 0개 → 79개</b>가 됐고, 이 커밋에서 배포 전 검사에 테스트를 넣어 지금은 112개가 돕니다. 앱이 실행될 때 함께 실리는 외부 라이브러리(런타임 의존성)는 앞선 정리 커밋에서 51개 → 8개로 줄었습니다.</td></tr>
</table>

## 4. 결과와 한계

| 항목 | 결과 |
|---|---|
| 배포 | [moriochoradio.github.io/weather-fit](https://moriochoradio.github.io/weather-fit/)에서 동작 (2026-12-24 확인). 서버 · API 키 · 로그인 없음 |
| 데이터 | 코디 **75벌**(4스타일 × 6기온대, 칸마다 4 ~ 7벌) · 전국 **161곳**(10개 권역) · 옷 이름 풀이 75개 |
| 자동 검사 | main에 push하면 타입 검사 → **테스트 112개**(11개 파일) → 빌드 → 배포. push 실행 **24회 모두 성공**(지금 워크플로 10회 · 재작성 전 워크플로 14회), 수동 실행 10회 중 2회 실패(재작성 중 배포 설정을 고치던 커밋) (2026-12-24 기준) |
| 복원 | AI 재작성 뒤 12벌 · 5곳 · 테스트 0개 → **75벌 · 161곳** · 테스트 79개 (2026-08-14 커밋) |

> [!WARNING]
> **한계** — 옷장을 모르기 때문에 추천한 옷이 실제로 있는지는 "없어요"를 눌러야 반영됩니다. 코디 75벌은 고정 목록이라 취향을 배우지 않고, 겹 수는 체감 기온 6단계를 그대로 옮긴 값이라 옷 두께까지 재지는 않습니다. 날씨 출처가 Open-Meteo 하나라 그쪽이 멈추면 새 예보를 받지 못합니다. 테스트 112개는 계산 함수와 데이터만 보고 화면 동작은 자동으로 검사하지 않으며, 사용 기록을 서버로 보내지 않아 얼마나 쓰이는지와 추천이 맞았는지는 재지 않았습니다.

## 5. 리뷰

AI 에이전트에게 "개선"을 통째로 맡기면 화면과 기능은 늘어도 데이터가 줄 수 있고, **무엇을 지켜야 하는지 먼저 말해야 한다**는 것을 배웠습니다. 재작성 커밋은 모두 평범한 개선처럼 적혀 있어서, 커밋 메시지가 아니라 숫자를 직접 세어 봐야 알 수 있었습니다.

**다시 한다면** 맡기기 전에 지켜야 할 것(코디 · 지역 수, 테스트)을 먼저 적어 주고, 결과를 받으면 커밋 메시지보다 그 숫자부터 다시 세겠습니다.

## 코드와 실행

| 위치 | 내용 |
|---|---|
| [`client/src/pages/Home.tsx`](client/src/pages/Home.tsx) | 화면 전체와 예보 불러오기 |
| [`client/src/engine/`](client/src/engine/) | 외출 시간 계산 · 겹 수(`plan.ts`), 코디 고르기(`recommend.ts`), 비 · 일정 보정, 테스트 |
| [`client/src/data/`](client/src/data/) | 코디 75벌 · 지역 161곳 · 옷 이름 풀이 |
| [`client/src/components/`](client/src/components/) | 시각 고르기 · 겹 시간표 · 체감 그래프 |
| [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml) | 타입 검사 → 테스트 → 빌드 → GitHub Pages 배포 |

```bash
pnpm install
pnpm dev      # 개발 서버
pnpm check    # 타입 검사
pnpm test     # 테스트 112개
pnpm build    # 정적 파일을 dist/ 에 만듦
```

배포 워크플로는 Node 24 · pnpm 10.4.1을 쓰고, API 키는 필요 없습니다. `pnpm check` · `pnpm test` · `pnpm build`는 마지막 커밋의 GitHub Actions 실행에서 통과했습니다.

## 더 보기

| 문서 | 내용 |
|---|---|
| [프로젝트&nbsp;기록&nbsp;전체](docs/프로젝트_기록.md) | 이전 README 전체 (기능 표 · 추천이 정해지는 방식 · 의존성 · 한계 · 회고) |
| [재작성&nbsp;직전&nbsp;브랜치](https://github.com/MoriochoRadio/weather-fit/tree/backup/pre-managed-sync-20260813) | 2026-08-13 재작성 직전 상태. 개발 계획서 · 요구사항 · 설계 · 테스트 보고서(`docs/00 ~ 03`) |
| [점검&nbsp;메모](docs/inspection_notes.md) · [검증&nbsp;기록](docs/verification_notes.md) | 재작성 때 AI 에이전트(Manus)가 남긴 작업 문서 |
| [디자인&nbsp;방향](docs/ideas.md) · [작업&nbsp;목록](docs/todo.md) | 같은 때의 디자인 브레인스토밍 · 코디 그림 작업 목록 |
| [fit-atlas](https://github.com/MoriochoRadio/fit-atlas) | 같은 방식(서버 · 계정 없이 브라우저에 저장)으로 만든 운동 기록 웹앱 |

<sub>날씨 자료 [Open-Meteo](https://open-meteo.com/) (CC BY 4.0) · MIT License · 코디는 고정 목록이며 실제 날씨 · 취향과 다를 수 있음</sub>

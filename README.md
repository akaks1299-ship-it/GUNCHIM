# 검침 앱 GUNCHIM

> 경남무역회관 월 검침 통합 관리 시스템 — 전기·지하수 일일 검침부터 변압기 온도, 4교대 당직 캘린더, 월말검침 Google Sheets 연동까지 한 웹앱으로 처리합니다.

- **배포 주소**: <https://akaks1299-ship-it.github.io/GUNCHIM/>
- **형태**: `index.html` 단일 파일 웹앱(React 18 + Babel Standalone + Tailwind CSS CDN) + PWA(홈 화면 설치)
- **데이터**: Firebase Realtime Database(로그인한 허용 계정만 접근) + `localStorage` 오프라인 백업

![상단 메뉴와 탭](docs/screenshots/11-header.png)

## 목차

- [주요 기능](#주요-기능)
- [화면 둘러보기](#화면-둘러보기)
- [Google Sheets 연동](#google-sheets-연동)
- [파일 구조](#파일-구조)
- [실행·배포](#실행배포)
- [PWA·캐시](#pwa캐시)

## 주요 기능

### 📝 검침 입력
- **산업용(×1)·일반용(×20)·전기차(주간/저녁/심야)·지하수** 계량기 카드로 하루 검침을 입력합니다.
- 계량기별 주기와 **바퀴 끝 공백(초)** 설정에 맞춰 다음에 표시될 번호를 안내합니다.
- 계량기 카드의 `⚙️` 버튼을 **3초간 길게 눌러** 설정을 엽니다(누르는 동안 남은 시간과 진행 바 표시).
- 조건에 맞는 검침 시각을 찾는 **🔍 맞는 시간 검색**(현재 시각 전후 범위)과 입력 지연 기록을 제공합니다.

### ⏰ 5분·10초 전 2단계 알람
- 예정된 검침 시각을 기준으로 **5분 전**과 **10초 전**에 두 번 알립니다.
- 브라우저 알림(Notification / Service Worker `showNotification`)을 사용하며, 알림 태그를 분리해 두 알림이 각각 뜹니다.
- 10초 이하로 남은 시점에 들어오면 5분 전 알림은 건너뛰고 10초 전 알림만 울립니다.

### ✅ 오늘 검침 결과 표
- 회사 수기 일지에 옮겨 적기 좋은 **가로형 결과 표**입니다.
- 헤더의 `✏️ 검침값 수정하기` 옆 **`📋 복사` 토글**을 켜면 `표 복사 · 산업 복사 · 일반 복사 · 물 복사` 버튼이 펼쳐집니다(기본은 접힘).
- 날짜별 **`📝 특이사항`** 입력란: 입력 후 자동 저장(900ms 디바운스)되며 이 기기(`localStorage`)와 Firebase RTDB `dayNotes/{날짜}`에 함께 저장됩니다.

![오늘 검침 결과 표](docs/screenshots/05-result-table.png)

![복사 토글을 펼친 모습](docs/screenshots/06-result-copy-toggle.png)

<p align="center">
  <img src="docs/screenshots/07-result-table-mobile.png" width="300" alt="모바일 결과 표" />
</p>

### 🌡️ 변압기 온도
- **200 / 250 / 600** 변압기 온도를 하루 **9·12·15·18·21시** 다섯 시간대에 기록합니다.
- 변압기 칸을 비운 채 저장해도 **직전 시간 값 → 전일 마지막 값 → 기준값(37/37/48)** 순으로 자동 채워 저장합니다.
- 각 변압기 카드의 참조 칩(예: `12시: 40 ⬇`)으로 직전 값을 확인할 수 있고, 실외온도·날씨·강우량은 자동으로 함께 기록됩니다.
- 입력 시간이 지나도록 비어 있는 시간대는 1시간 안에 직전 값으로 자동 저장됩니다.

<p align="center">
  <img src="docs/screenshots/09-temp-save-form-mobile.png" width="300" alt="변압기 온도 입력" />
  <img src="docs/screenshots/08-temp-auto-save-mobile.png" width="300" alt="21시 빈 칸 저장 시 직전 값 자동 채움" />
</p>

<p align="center">
  <img src="docs/screenshots/10-temp-table-mobile.png" width="300" alt="변압기 온도 기록표" />
</p>

### 📅 당직 캘린더
- **4교대 순환**: `차주임 → 진과장 → 장과장 → 장주임`(4일 주기, 2026-12-18 기준 차주임). 휴가 대상에는 `소장`이 더 있습니다.
- 달력 칸은 **진한 단색 큰 한 글자 배지**(차·진·장·산)로 당직자를 표시하고, 휴가는 **연한 색 점선 `🌴` 배지**로 표시합니다.
- **대한민국 법정공휴일**(2025~2028년)을 공휴일 이름 배지로 표시하고, 오늘은 파란 테두리로 강조합니다.
- 날짜 칸을 한 번 누르면 휴가 관리 팝업이 열립니다(연차 / 연차 오전·오후 / 공가 오전·오후). 휴가는 Firebase RTDB `dutyLeaves/{날짜}`와 `localStorage`에 함께 저장됩니다.
- 달력 아래 **`📋 N월 휴가자 정리`** 카드에서 그 달의 휴가를 사람별로 묶어 `이름 · N일`과 날짜 칩으로 보여 줍니다. 날짜 칩을 누르면 해당 날짜의 휴가 관리 팝업이 열립니다.
- 이전 달/오늘/다음 달 이동, 좌우 스와이프, 하단 `이번 달 요약`(말일 검침자·법정공휴일 당직자)을 제공합니다.

![당직 캘린더](docs/screenshots/01-duty-calendar.png)

![월간 휴가자 정리](docs/screenshots/02-duty-leave-summary.png)

<p align="center">
  <img src="docs/screenshots/03-duty-calendar-mobile.png" width="300" alt="당직 캘린더 모바일" />
  <img src="docs/screenshots/04-duty-leave-summary-mobile.png" width="300" alt="월간 휴가자 정리 모바일" />
</p>

> 캘린더 스크린샷의 휴가 표시는 화면 확인을 위해 넣은 예시 데이터입니다.

### 📋 조회·분석 / 🏢 월말 마감
- **조회·분석** 탭: 산업용·일반용 월 누적과 당월 검침 진행률 카드, 월 검침 시트(칸에 직접 입력하거나 한셀에서 3칸을 복사해 첫 칸에 붙여넣기), 변압기 온도 표·그래프, 지하수 주기 시트, 추이·분석, AI 하루 분석(API 키는 브라우저에만 저장), 날씨를 하위 뷰로 제공합니다.
- **월말 마감** 탭에는 익월 1일 아침 검침용 월말 마감표(임차기관·전기차 충전기·동/서 층별)와 표준 OpenXML(.xlsx) 내보내기가 있습니다.
- 지연 기록(`meterClock/delaylog`)은 장치 간에 공유되며 최근 500건까지 보관합니다.

### 상단 버튼
| 버튼 | 하는 일 |
| --- | --- |
| 🔗 연동 | Firebase 로그인·동기화 설정 |
| 🗄️ 백업·복원 | JSON 백업 저장/복원 |
| 🍱 식단표 | 주간 식단표 이미지 모달(`menu-latest.png`, `menu-meta.json`) |
| 📅 당직 | 4교대 당직 캘린더 · 공휴일 · 휴가 관리 |
| 📗 구글시트 | 월말검침 Google Sheets 열기 |
| 📁 NAS | 경남회관 NAS로 같은 탭 이동 |
| 📲 설치 | PWA 설치(설치 가능할 때만 표시) |

## Google Sheets 연동

`apps-script-sync.js`는 Firebase RTDB와 **월말검침 개편 양식 Google Sheets**를 양방향으로 맞추는 Apps Script 코드입니다.

- 시트의 `전해12월`(전년 12월)과 `월말검침` 탭을 다룹니다.
- **5분 트리거**(`pullFromFirebase`)와 시트 편집 트리거(`onEditInstalled`)로 동기화합니다.
- **안전 모드**: 한쪽에서 지운 값이 다른 쪽을 지우지 않습니다. 시트에서 지운 값은 Firebase에 반영하지 않고, 웹앱에서 지운 값도 시트에서 지우지 않습니다. 임시 값은 양쪽에서 직접 지웁니다.
- Apps Script 프로젝트 설정의 **스크립트 속성**에 `FB_API_KEY`, `FB_EMAIL`, `FB_PASSWORD`를 등록해 사용합니다. (실제 값·시트 ID·동기화 코드는 저장소에 문서로 남기지 않습니다.)

## 파일 구조

```text
GUNCHIM/
├─ index.html              # 단일 웹앱 (검침 입력·결과 표·변압기·조회/분석·월말 마감·당직 캘린더·식단표)
├─ sw.js                   # Service Worker (CACHE_NAME = gunchim-pwa-v11)
├─ manifest.json           # PWA 매니페스트 (start_url·scope: /GUNCHIM/)
├─ icon-192.png            # PWA·파비콘 아이콘
├─ icon-512.png            # PWA 아이콘
├─ apps-script-sync.js     # Firebase RTDB ↔ Google Sheets 동기화 (Apps Script)
├─ menu-latest.png         # 주간 식단표 이미지 (매주 갱신)
├─ menu-meta.json          # 식단표 제목·갱신일
├─ tools/make_pwa_icons.py # PWA 아이콘 생성 스크립트
└─ docs/screenshots/       # 이 README에 쓰인 스크린샷
```

## 실행·배포

- 정적 파일만으로 동작합니다. `main` 브랜치에 푸시하면 GitHub Pages가 `https://akaks1299-ship-it.github.io/GUNCHIM/`로 바로 서빙합니다.
- 로컬에서 볼 때는 저장소 폴더에서 아무 정적 서버나 띄우면 됩니다.

  ```bash
  python3 -m http.server 8080
  # http://localhost:8080/
  ```

  서비스 워커(PWA)는 `https://` 또는 `localhost`에서만 동작합니다.

- Firebase 연동 설정은 `index.html` 상단의 `window.__BAKED_CLOUD_CONFIG__`(RTDB 주소·동기화 코드·Firebase 웹 API 키)로 주입하며, 실제 데이터 보호는 Firebase 보안 규칙이 담당합니다. 비밀번호·서비스 계정 키는 이 파일에 넣지 않습니다.

## PWA·캐시

- `manifest.json`과 `sw.js`로 홈 화면·앱 서랍에 설치해 일반 앱처럼 실행할 수 있습니다.
- `sw.js`는 같은 오리진의 HTML·식단표 이미지·메타 파일을 **네트워크 우선**, 아이콘·매니페스트를 **캐시 우선**으로 처리하고, Firebase·CDN·폰트 등 외부 도메인 요청은 가로채지 않습니다.
- 아이콘이나 캐시 자산을 바꿀 때는 `sw.js`의 `CACHE_NAME`을 올려야 설치된 앱이 옛 화면을 계속 쓰지 않습니다. 브라우저에 구버전이 남아 있으면 주소 뒤에 `?v=날짜`를 붙여 다시 열면 됩니다.
- 화면은 384px 모바일과 1920px 데스크톱 기준으로 맞춰져 있습니다.

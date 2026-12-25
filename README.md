# Ctrl+S Live Supporter

제페토 라이브 방송용 Windows 방송 지원 프로그램. 프로그램 안에서 제페토 라이브 웹 화면을 열어(로그인 불필요) 채팅·선물·부스트·팔로우를 가져오고, 직접 디자인한 OBS 오버레이로 출력하며, VIP·매니저를 프로그램 안에서 관리합니다. 자동 업데이트를 지원합니다.

- 사용법: [docs/사용설명서.md](docs/사용설명서.md)
- 새 버전 배포와 자동 업데이트: [docs/업데이트_배포_가이드.md](docs/업데이트_배포_가이드.md)

## 구조

| 경로 | 내용 |
|---|---|
| `electron/main.js` | Electron 메인 프로세스, IPC, Chrome 실행, 방송 연결 흐름 |
| `electron/studio.js` | 핵심 로직: 시청자·역할, 디자인 우선순위, 모듈 처리, 통계, 테스트 모드, 테마 파일 |
| `electron/engine.js` | 공통 이벤트 엔진: 검증, 중복 제거, 우선순위 대기열, 모듈 오류 격리 |
| `electron/db.js` | SQLite(sql.js) 저장소, 버전별 마이그레이션, 자동 백업 |
| `electron/server.js` | 127.0.0.1 로컬 서버: OBS 오버레이, WebSocket, 확장 프로그램 연결 |
| `electron/rules.js` | 수집 규칙 검증과 원격 업데이트 |
| `electron/updater.js` | 자동 업데이트(electron-updater) |
| `electron/translate/` | 실시간 번역(독립 모듈): 마이크 수신, 음성 인식, 7개 언어 번역, 자막 주소·텍스트 파일, 외국어 댓글 해석·답변. 엔진은 `index.js`의 `STT_ENGINES`·`TRANSLATORS`에서 교체 |
| `overlay/subtitle.*` | 번역 자막 페이지 (`/subtitle/<언어>`, `/subtitle/all`) |
| `overlay/` | OBS 브라우저 소스용 오버레이 (투명 배경, 실시간 반영, 자동 재연결) |
| `src/` | 관리 화면 (React + TypeScript) |
| `electron/zepeto-collector.js`, `zepeto-preload.js` | 프로그램 안의 제페토 라이브 창에서 채팅·선물·부스트·팔로우를 읽는 수집기 (로그인 불필요) |
| `chrome-extension/` | 예비: Chrome 확장 방식 수집기 (MV3) |
| `rules/default-rules.json` | 수집 규칙 (제페토 웹 화면 구조). main 브랜치의 이 파일을 고치면 설치된 프로그램이 3시간 안에 자동으로 받아감 |

기술 선택 변경: 데이터베이스는 네이티브 모듈 대신 WebAssembly SQLite(sql.js)를 사용합니다. 네이티브 모듈은 Electron 버전마다 다시 컴파일해야 해서 설치 파일 빌드와 자동 업데이트를 복잡하게 만들기 때문입니다. 데이터는 표준 SQLite 파일(`zls.db`)로 저장됩니다.

## 개발

```
npm install
npm test            # 핵심 로직/서버 테스트
npm start           # 화면 빌드 후 실행
npm run dist        # Windows 설치 파일 (release/)
```

Linux/macOS에서도 `npm run dist`로 Windows 설치 파일을 만들 수 있습니다 (Wine 불필요).

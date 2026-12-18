// 기본 설정, 모듈 목록, 테마 프리셋
const MODULES = [
  { id: 'chat', name: '실시간 채팅', path: 'chat' },
  { id: 'donation', name: '후원 내역', path: 'donation' },
  { id: 'gemGoal', name: '젬 목표', path: 'gem-goal' },
  { id: 'entry', name: '시청자 입장 알림', path: 'entry' },
  { id: 'boost', name: '부스트 알림', path: 'boost' },
  { id: 'ranking', name: '시청자 참여 순위', path: 'ranking' },
  { id: 'vip', name: 'VIP 시청자', path: 'vip' },
  { id: 'manager', name: '매니저', path: 'manager' },
];

const THEMES = {
  pink: {
    name: '핑크 큐트',
    accent: '#ff5fa2', bg: '#fff0f6', text: '#4a2338', nick: '#ff3d8b', panel: 'rgba(255,240,246,0.88)',
    border: '#ffb3d1', font: 'Pretendard, "Malgun Gothic", sans-serif', vip: '#ffb300', manager: '#7c4dff',
  },
  cyber: {
    name: '블랙 사이버펑크',
    accent: '#00f0ff', bg: '#0a0a12', text: '#e6f7ff', nick: '#ff2bd6', panel: 'rgba(10,10,18,0.85)',
    border: '#00f0ff', font: '"Consolas", "Malgun Gothic", monospace', vip: '#fcee0a', manager: '#ff2bd6',
  },
  minimal: {
    name: '화이트 미니멀',
    accent: '#222222', bg: '#ffffff', text: '#222222', nick: '#555555', panel: 'rgba(255,255,255,0.92)',
    border: '#dddddd', font: '"Malgun Gothic", sans-serif', vip: '#c49b2b', manager: '#3a6ea5',
  },
  pastel: {
    name: '파스텔',
    accent: '#9ad0ec', bg: '#f7f3ff', text: '#4b4766', nick: '#8f7ad9', panel: 'rgba(247,243,255,0.9)',
    border: '#d7cdf5', font: '"Malgun Gothic", sans-serif', vip: '#f2b880', manager: '#7fc8a9',
  },
  christmas: {
    name: '크리스마스',
    accent: '#c62828', bg: '#0f3d2e', text: '#fffaf0', nick: '#ffd54f', panel: 'rgba(15,61,46,0.88)',
    border: '#c62828', font: '"Malgun Gothic", sans-serif', vip: '#ffd54f', manager: '#ef5350',
  },
  moon: {
    name: '달빛',
    accent: '#c9d6ff', bg: '#10142b', text: '#e8ecff', nick: '#ffe8a3', panel: 'rgba(16,20,43,0.85)',
    border: '#3b4680', font: '"Malgun Gothic", serif', vip: '#ffe8a3', manager: '#9fb4ff',
  },
  fantasy: {
    name: '보라색 판타지',
    accent: '#b388ff', bg: '#1d0b33', text: '#f3e9ff', nick: '#e1bee7', panel: 'rgba(29,11,51,0.86)',
    border: '#7c4dff', font: '"Malgun Gothic", sans-serif', vip: '#ffd740', manager: '#40c4ff',
  },
};

function themeDesign(t) {
  return {
    themeId: null,
    colors: { accent: t.accent, text: t.text, nick: t.nick, panel: t.panel, border: t.border },
    font: t.font,
    fontSize: 22,
    chat: {
      style: 'bubble', // bubble | card | simple | transparent | custom
      maxMessages: 12,
      holdSeconds: 0, // 0이면 계속 표시
      bgOpacity: 0.88,
      radius: 16,
      borderWidth: 2,
      profileSize: 36,
      gap: 8,
      shadow: true,
      animIn: 'slide', // slide | fade | pop | none
      animOut: 'fade',
      showProfile: true,
    },
    roles: {
      vip: { badge: 'VIP', color: t.vip, nickColor: t.vip, border: t.vip, effect: 'sparkle', welcome: 'VIP {nick}님이 입장하셨습니다!', sound: '' },
      manager: { badge: '매니저', color: t.manager, nickColor: t.manager, border: t.manager, effect: 'none', welcome: '매니저 {nick}님이 입장하셨습니다', sound: '' },
      both: { entryPriority: 'vip' }, // VIP+매니저일 때 우선 적용할 입장 연출
      zepetoManager: { show: true, badge: '공식 매니저', color: '#6b7280' }, // 제페토에서 지정한 매니저 (웹 화면에 표시되는 경우)
      badgeOrder: ['manager', 'vip'],
    },
    entry: { welcome: '{nick}님 어서오세요!', seconds: 4, groupWindowMs: 1500, sound: '', followEnabled: true, followText: '{nick}님이 팔로우했어요!', followSound: '' },
    donation: { seconds: 6, specialThreshold: 100, sound: '', specialSound: '', mergeWindowMs: 3000 },
    boost: { seconds: 5, sound: '' },
    gemGoal: { title: '오늘의 젬 목표', barColor: t.accent, reachedText: '목표 달성!' },
    ranking: { title: '참여 순위', size: 5 },
  };
}

const DEFAULT_SETTINGS = {
  port: 17890,
  testMode: false,
  modules: Object.fromEntries(MODULES.map((m) => [m.id, { enabled: true }])),
  design: themeDesign(THEMES.pink),
  filters: { bannedWords: [], excludeNicknames: [], highlightNicknames: [] },
  priority: ['individual', 'role', 'default'], // 디자인 우선순위
  ranking: { criterion: 'chat' }, // chat | uniqueChat | donationCount | donationAmount | visits
  gemGoal: { target: 1000, current: 0, autoAccumulate: true },
  giftValues: {}, // 아이템 이름 → 젬 값 (제페토 웹 화면에는 젬 수량이 표시되지 않으므로 직접 지정)
  knownGifts: [], // 실제 방송에서 확인된 선물 아이템 [{ name, image, firstSeen }]
  layout: {
    width: 1920,
    height: 1080,
    elements: [
      { id: 'm-chat', type: 'module', module: 'chat', x: 40, y: 380, w: 520, h: 660, rotation: 0, opacity: 1, locked: false, hidden: false },
      { id: 'm-gem', type: 'module', module: 'gemGoal', x: 660, y: 30, w: 600, h: 110, rotation: 0, opacity: 1, locked: false, hidden: false },
      { id: 'm-don', type: 'module', module: 'donation', x: 560, y: 260, w: 800, h: 360, rotation: 0, opacity: 1, locked: false, hidden: false },
      { id: 'm-entry', type: 'module', module: 'entry', x: 1440, y: 40, w: 440, h: 300, rotation: 0, opacity: 1, locked: false, hidden: false },
      { id: 'm-boost', type: 'module', module: 'boost', x: 1440, y: 360, w: 440, h: 200, rotation: 0, opacity: 1, locked: false, hidden: false },
      { id: 'm-rank', type: 'module', module: 'ranking', x: 1480, y: 620, w: 400, h: 420, rotation: 0, opacity: 1, locked: false, hidden: false },
    ],
  },
  collector: {
    rulesUrl: 'https://raw.githubusercontent.com/communication-box/zepeto-live-studio/main/rules/default-rules.json', // 원격 수집 규칙 주소
    liveUrl: 'https://web.zepeto.me/ko/live',
    lastCastId: null,
    lastStreamer: '',
  },
  updates: { auto: true, channel: 'latest' },
};

module.exports = { MODULES, THEMES, themeDesign, DEFAULT_SETTINGS };

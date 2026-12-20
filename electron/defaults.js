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
  blue: {
    name: '파스텔 블루',
    accent: '#648FF5', bg: '#EAF1FF', text: '#263B70', nick: '#3458B8', panel: 'rgba(255,255,255,0.9)',
    border: '#A9C7FF', font: 'Pretendard, "Malgun Gothic", sans-serif', vip: '#648FF5', manager: '#3458B8',
  },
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
    border: '#3b4680', font: '"Nanum Myeongjo", serif', vip: '#ffe8a3', manager: '#9fb4ff',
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
      textOutline: true, // 말풍선 없음일 때 글자 외곽선
      outlineColor: '#ffffff',
      nickPos: 'above', // above: 닉네임을 말풍선 위에 | inside: 말풍선 안
      badgePos: 'above', // above: VIP·매니저 배지를 말풍선 위에 작게 | inline: 닉네임 앞
    },
    roles: {
      vip: { badge: 'VIP', color: t.vip, nickColor: t.vip, border: t.vip, effect: 'sparkle', welcome: '{nick}님이 입장하셨습니다!', sound: '' },
      manager: { badge: '매니저', color: t.manager, nickColor: t.manager, border: t.manager, effect: 'none', welcome: '{nick}님이 입장하셨습니다', sound: '' },
      both: { entryPriority: 'vip' }, // VIP+매니저일 때 우선 적용할 입장 연출
      zepetoManager: { show: true, badge: '매니저', color: '#3458B8' }, // 제페토에서 지정한 매니저 (웹 화면에 표시되는 경우)
      badgeOrder: ['manager', 'vip'],
    },
    entry: { welcome: '{nick}님 어서오세요!', seconds: 4, fxSpeed: 'slow', groupWindowMs: 1500, sound: '', followEnabled: true, followText: '{nick}님이 팔로우했어요!', followSound: '' },
    donation: { alertStyle: 'card', showText: true, glow: false, glowColor: '#A9C7FF', glowSize: 14, seconds: 6, specialThreshold: 100, sound: '', specialSound: '', mergeWindowMs: 3000 },
    boost: { showIn: 'entry', entryText: '🚀 {nick}님이 부스트를 보냈어요!', alertStyle: 'card', showText: true, glow: false, glowColor: '#A9C7FF', glowSize: 14, seconds: 5, sound: '' },
    gemGoal: { title: '오늘의 젬 목표', barColor: t.accent, reachedText: '목표 달성!' },
    ranking: { title: '참여 순위', size: 5 },
  };
}

// 제페토 라이브는 9:16 세로 방송이므로 기본 오버레이도 1080×1920 세로 배치
const mod = (id, module, x, y, w, h) => ({ id, type: 'module', module, x, y, w, h, rotation: 0, opacity: 1, locked: false, hidden: false });
const VERTICAL_LAYOUT = {
  width: 1080,
  height: 1920,
  elements: [
    mod('m-chat', 'chat', 40, 1140, 700, 700),
    mod('m-gem', 'gemGoal', 140, 60, 800, 110),
    mod('m-don', 'donation', 90, 700, 900, 380),
    mod('m-entry', 'entry', 40, 210, 640, 240),
    mod('m-boost', 'boost', 40, 470, 640, 180),
    mod('m-rank', 'ranking', 700, 210, 340, 440),
  ],
};

// 기존 배치를 제페토 라이브 세로(9:16) 기본 디자인으로 바꾼다.
// 모듈은 세로 기본 위치로, 직접 추가한 텍스트·이미지는 비율에 맞춰 화면 안으로 옮긴다.
function toVerticalLayout(layout, W = VERTICAL_LAYOUT.width, H = VERTICAL_LAYOUT.height) {
  const k = W / VERTICAL_LAYOUT.width;
  const scaled = VERTICAL_LAYOUT.elements.map((e) => ({ ...e, x: Math.round(e.x * k), y: Math.round(e.y * k), w: Math.round(e.w * k), h: Math.round(e.h * k) }));
  const pos = Object.fromEntries(scaled.map((e) => [e.module, e]));
  const src = layout && Array.isArray(layout.elements) ? layout : { width: W, height: H, elements: [] };
  const sx = W / (src.width || W), sy = H / (src.height || H);
  const used = new Set();
  const elements = src.elements.map((e) => {
    if (e.type === 'module' && pos[e.module] && !used.has(e.module)) {
      used.add(e.module);
      const p = pos[e.module];
      return { ...e, x: p.x, y: p.y, w: p.w, h: p.h, rotation: 0 };
    }
    const w = Math.min(e.w, W), h = Math.min(e.h, H);
    return { ...e, w, h, x: Math.max(0, Math.min(Math.round(e.x * sx), W - w)), y: Math.max(0, Math.min(Math.round(e.y * sy), H - h)) };
  });
  for (const p of scaled) if (!used.has(p.module)) elements.push({ ...p });
  return { ...src, width: W, height: H, elements };
}

// 9:16 세로이고 모든 요소가 화면 안에 있으면 이미 세로용 배치로 본다.
function isVerticalLayout(layout) {
  if (!layout || !layout.width || !layout.height || Math.abs(layout.width / layout.height - 9 / 16) > 0.01) return false;
  return (layout.elements || []).every((e) => e.x >= 0 && e.y >= 0 && e.x + e.w <= layout.width + 1 && e.y + e.h <= layout.height + 1);
}

const DEFAULT_SETTINGS = {
  port: 17890,
  testMode: false,
  modules: Object.fromEntries(MODULES.map((m) => [m.id, { enabled: true }])),
  design: { ...themeDesign(THEMES.blue), themeId: 'blue' }, // 프로그램 메인 컬러(파스텔 블루)와 같은 기본 모듈 색상
  filters: { bannedWords: [], excludeNicknames: [], highlightNicknames: [] },
  priority: ['individual', 'role', 'default'], // 디자인 우선순위
  ranking: { criterion: 'chat' }, // chat | uniqueChat | donationCount | donationAmount | visits
  gemGoal: { target: 1000, current: 0, autoAccumulate: true },
  giftValues: {}, // 아이템 이름 → 젬 값 (제페토 웹 화면에는 젬 수량이 표시되지 않으므로 직접 지정)
  knownGifts: [], // 실제 방송에서 확인된 선물 아이템 [{ name, image, firstSeen }]
  layout: VERTICAL_LAYOUT,
  collector: {
    rulesUrl: 'https://raw.githubusercontent.com/communication-box/zepeto-live-studio/main/rules/default-rules.json', // 원격 수집 규칙 주소
    liveUrl: 'https://web.zepeto.me/ko/live',
    lastCastId: null,
    lastStreamer: '',
  },
  updates: { auto: true, channel: 'latest' },
};

module.exports = { MODULES, THEMES, themeDesign, DEFAULT_SETTINGS, VERTICAL_LAYOUT, toVerticalLayout, isVerticalLayout };

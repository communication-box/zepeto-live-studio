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

// VIP 후원 효과 15종: 후원 알림 주변을 꾸미는 작은 입자 장식 (overlay/vipfx.js에서 캔버스로 그린다)
const VIP_FX = [
  { id: 'bluePop', name: '블루 팝', color: '#4C8DFF', desc: '테두리 바깥으로 푸른 별가루가 톡톡 튀고, 외곽을 따라 푸른빛이 흐릅니다.', duration: 3 },
  { id: 'roseBloom', name: '로즈 블룸', color: '#FF6FA8', desc: '좌우 바깥으로 작은 장미 꽃잎과 하트가 흩날립니다.', duration: 3.5 },
  { id: 'goldenTreasure', name: '골든 트레저', color: '#F2B53A', desc: '모서리에서 금빛 별가루와 작은 코인·보석 조각이 흩어집니다.', duration: 3.5 },
  { id: 'galaxyPortal', name: '갤럭시 포털', color: '#8B5CF6', desc: '보랏빛 은하 먼지가 외곽을 돌고 별똥별이 바깥 여백을 지나갑니다.', duration: 3.5 },
  { id: 'emeraldGarden', name: '에메랄드 가든', color: '#22B07D', desc: '좌우 바깥으로 작은 잎사귀가 돌며 떨어집니다.', duration: 3.5 },
  { id: 'phoenixFlare', name: '피닉스 플레어', color: '#F0533A', desc: '바깥쪽에서 작은 붉은 불티가 위로 떠오릅니다.', duration: 3 },
  { id: 'prismRainbow', name: '프리즘 레인보우', color: 'linear-gradient(90deg,#ff6b6b,#ffd93d,#6bcB77,#4d96ff,#9b5de5)', desc: '무지갯빛 조각이 외곽을 따라 흐르며 색이 바뀝니다.', duration: 3.5 },
  { id: 'silverSnow', name: '실버 스노우', color: '#C9D3E3', desc: '좌우 여백에 작은 눈송이가 천천히 흩날립니다.', duration: 4 },
  { id: 'sunsetBurst', name: '선셋 버스트', color: '#FF9F43', desc: '위·아래 바깥으로 주황빛 별가루가 퍼지고 테두리를 빛이 스칩니다.', duration: 3 },
  { id: 'aquaDream', name: '아쿠아 드림', color: '#3DD6C6', desc: '좌우 바깥에서 작은 물방울과 기포가 떠오릅니다.', duration: 4 },
  { id: 'blackEclipse', name: '블랙 이클립스', color: '#2B2F3A', desc: '외곽에 은빛 별가루와 옅은 검은빛 입자, 작은 실버 링이 반짝입니다.', duration: 3.5 },
  { id: 'cloudPop', name: '구름 팡팡', color: '#F3F6FF', desc: '바깥쪽에 작은 구름 조각이 통통 나타나고 파스텔 하트·별이 흩어집니다.', duration: 3 },
  { id: 'butterfly', name: '버터플라이', color: '#9AA8FF', desc: '작은 나비들이 바깥 여백을 따라 날며 반짝이는 가루를 남깁니다.', duration: 4 },
  { id: 'diamond', name: '다이아몬드', color: '#9FD3FF', desc: '모서리에서 작은 다이아몬드 조각이 반짝이며 흩어집니다.', duration: 3.5 },
  { id: 'angelWings', name: '엔젤 윙', color: '#F5E3A1', desc: '좌우 바깥으로 작은 흰 깃털이 흩날리고 모서리에 금빛이 반짝입니다.', duration: 4 },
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
    // VIP 후원 효과: 프로그램에 등록된 VIP가 후원했을 때만 실행
    vipFx: {
      // 장식은 후원 상자 바깥 여백(margin: 상자 높이 대비 %)에만. 입자 밀도·크기·속도는 %
      enabled: true, mode: 'default', defaultId: 'bluePop', density: 100, particleSize: 100, speed: 100, margin: 35, maxQueue: 3,
      effects: Object.fromEntries(VIP_FX.map((f) => [f.id, { enabled: true, duration: f.duration }])),
    },
    boost: { showIn: 'entry', entryText: '🚀 {nick}님이 {boost}를 보냈어요!', alertStyle: 'card', showText: true, glow: false, glowColor: '#A9C7FF', glowSize: 14, seconds: 5, sound: '' },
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
  giftEffects: {}, // 아이템 이름 → 제페토 선물 연출 시간(초). 이 시간이 지난 뒤 후원 알림 표시 (0·없음이면 바로)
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
  // 자동 채팅: 스트리머 본인 계정으로 제페토 채팅에 인사·감사 메시지를 보낸다 (기본은 꺼짐)
  autoChat: {
    enabled: false,
    minIntervalSec: 3, // 메시지 사이 최소 간격
    maxQueue: 5, // 보내지 못하고 기다리는 메시지 최대 개수 (넘치면 입장 인사부터 건너뜀)
    myNickname: '', // 비워 두면 연결한 방송의 스트리머 이름을 사용
    join: { enabled: true, text: '{nick}님 어서오세요! 반가워요 😊', cooldownMin: 30, target: 'all' }, // target: all | roles(VIP·매니저만)
    boost: { enabled: true, text: '{nick}님 {boost} 감사합니다! ⚡', mergeSec: 10 }, // {boost}: "부스트" 또는 "2번째 부스트"
    donation: { enabled: true, text: '{nick}님 {item} 선물 감사합니다! 💝', mergeSec: 5, minGems: 0 },
    follow: { enabled: true, text: '{nick}님 팔로우 감사합니다! 💕', cooldownMin: 60 },
  },
};

module.exports = { MODULES, THEMES, themeDesign, DEFAULT_SETTINGS, VERTICAL_LAYOUT, toVerticalLayout, isVerticalLayout, VIP_FX };

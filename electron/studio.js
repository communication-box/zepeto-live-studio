// 프로그램 핵심 로직 (Electron과 분리되어 있어 단독 테스트 가능)
const { EventEmitter } = require('events');
const { EventEngine } = require('./engine');
const { AutoChat } = require('./autochat');
const { LuckyDrop } = require('./luckydrop');

// "부스트" 또는 "2번째 부스트"
const boostKind = (p) => (Number(p.nth) > 1 ? `${Number(p.nth)}번째 부스트` : '부스트');
const { DEFAULT_SETTINGS, THEMES, themeDesign, MODULES, toVerticalLayout, isVerticalLayout, VIP_FX } = require('./defaults');

const clone = (o) => JSON.parse(JSON.stringify(o));
function deepMerge(base, over) {
  if (Array.isArray(base) || Array.isArray(over) || typeof base !== 'object' || typeof over !== 'object' || !base || !over) {
    return over === undefined ? base : over;
  }
  const out = { ...base };
  for (const k of Object.keys(over)) out[k] = deepMerge(base[k], over[k]);
  return out;
}

const DONATION_DELAY_MS = 2000; // 후원이 들어온 뒤 알림을 띄울 때까지의 시간

// 선물 상품 사진 주소: https 주소만 받고 뒤의 # 표시는 뗀다.
// 제페토 선물 목록에는 주소 대신 사진 ID("6RxcI3Wk88DV4xgFbE1wQKy#")만 들어 있어, 제페토 페이지와 같은 방식으로 주소를 만든다 (2026-12-24 확인)
function giftImageUrl(u) {
  const s = String(u || '').trim().replace(/^\/\//, 'https://').replace(/#.*$/, '');
  if (/^[A-Za-z0-9]{15,40}$/.test(s)) return `https://asset-zepetoful.zepeto.io/${s.slice(0, 2)}/ttn7jks47ozr/${s}/en`;
  return /^https:\/\//.test(s) ? s.slice(0, 500) : '';
}

class Studio extends EventEmitter {
  constructor(db, { appVersion = '0.0.0' } = {}) {
    super();
    this.db = db;
    this.appVersion = appVersion;
    this.engine = new EventEngine();
    this.settings = this.loadSettings();
    this.migrateVerticalLayout();
    this.migrateBlueColors();
    this.migrateWelcomeText();
    this.migrateZepetoManagerBadge();
    this.migrateLuckyDropLayout();
    this.sessionId = null;
    this.rankReal = new Map();
    this.rankTest = new Map();
    this.rankTimer = null;
    this.status = {
      chrome: false, // 확장 프로그램 연결
      extensionVersion: null,
      loggedIn: null, // null = 확인 불가
      liveDetected: false,
      pageUrl: '',
      pageTitle: '',
      broadcast: 'idle', // idle | verifying | connected | error
      chatCollecting: false,
      eventsCollecting: { donation: null, join: null, boost: null, follow: null }, // null=미확인, false=수집 불가, true=수집 중
      zepetoWindow: false, // 프로그램 안의 제페토 라이브 창
      castId: null,
      obsClients: 0,
      overlayClients: 0,
      lastError: '',
      lastChatAt: 0,
      luckyDrop: null, // 진행 중인 럭키드롭 안내
      autoChat: { checked: false, loggedIn: null, inputFound: null, reason: '', paused: '' }, // 자동 채팅 전송 상태
    };
    this.luckyDrop = new LuckyDrop();
    this.luckyDrop.on('change', () => {
      this.status.luckyDrop = this.luckyDrop.run;
      this.emit('state');
      this.emit('status');
    });
    this.autoChat = new AutoChat({
      hold: () => this.luckyDrop.active && this.settings.luckyDrop.pauseAutoChat,
      settings: () => this.settings.autoChat,
      myNickname: () => this.myNickname(),
      canSend: () => this.status.broadcast === 'connected' && this.status.zepetoWindow,
    });
    this.autoChat.on('paused', (reason) => { this.status.autoChat = { ...this.status.autoChat, paused: reason }; this.emit('status'); });
    this.installHandlers();
  }

  // ---------- 설정 ----------
  loadSettings() {
    const rows = this.db.all("SELECT key, value FROM settings WHERE key NOT LIKE '\\_\\_%' ESCAPE '\\'");
    const saved = {};
    for (const r of rows) {
      try { saved[r.key] = JSON.parse(r.value); } catch { /* 손상된 항목은 기본값 사용 */ }
    }
    return deepMerge(clone(DEFAULT_SETTINGS), saved);
  }

  // 0.2.3: 제페토 라이브는 9:16 세로 방송이므로, 저장된 가로 배치를 한 번만 세로 기본 디자인으로 바꾼다.
  migrateVerticalLayout() {
    const mark = this.db.get("SELECT value FROM settings WHERE key='__layoutVertical'");
    if (mark) return;
    const saved = this.db.get("SELECT value FROM settings WHERE key='layout'");
    if (saved && !isVerticalLayout(this.settings.layout)) this.saveSetting('layout', toVerticalLayout(this.settings.layout));
    this.db.run("INSERT OR REPLACE INTO settings(key,value) VALUES('__layoutVertical','1')");
  }

  // 0.2.3: 모듈 기본 색을 핑크에서 프로그램 메인 컬러(파스텔 블루)로 바꾼다.
  // 사용자가 직접 바꾼 색은 그대로 두고, 아직 핑크 기본값인 색만 한 번 바꾼다.
  migrateBlueColors() {
    if (this.db.get("SELECT value FROM settings WHERE key='__designBlue'")) return;
    if (this.db.get("SELECT value FROM settings WHERE key='design'")) {
      const P = themeDesign(THEMES.pink), B = themeDesign(THEMES.blue);
      const d = clone(this.settings.design);
      const same = (a, b) => String(a || '').toLowerCase() === String(b || '').toLowerCase();
      let all = true;
      for (const k of Object.keys(P.colors)) { if (same(d.colors?.[k], P.colors[k])) d.colors[k] = B.colors[k]; else all = false; }
      if (d.gemGoal && same(d.gemGoal.barColor, P.gemGoal.barColor)) d.gemGoal.barColor = B.gemGoal.barColor;
      for (const r of ['vip', 'manager']) for (const f of ['color', 'nickColor', 'border']) {
        if (d.roles?.[r] && same(d.roles[r][f], P.roles[r][f])) d.roles[r][f] = B.roles[r][f];
      }
      if (all && (!d.themeId || d.themeId === 'pink')) d.themeId = 'blue';
      this.saveSetting('design', d);
    }
    this.db.run("INSERT OR REPLACE INTO settings(key,value) VALUES('__designBlue','1')");
  }

  // 0.2.4: 배지에 이미 역할이 보이므로, 예전 기본 입장 문구의 "VIP "/"매니저 " 접두어를 뺀다 (직접 쓴 문구는 유지)
  migrateWelcomeText() {
    if (this.db.get("SELECT value FROM settings WHERE key='__welcomeV2'")) return;
    if (this.db.get("SELECT value FROM settings WHERE key='design'")) {
      const OLD = { vip: 'VIP {nick}님이 입장하셨습니다!', manager: '매니저 {nick}님이 입장하셨습니다' };
      const d = clone(this.settings.design);
      let changed = false;
      for (const r of ['vip', 'manager']) {
        if (d.roles?.[r]?.welcome === OLD[r]) { d.roles[r].welcome = DEFAULT_SETTINGS.design.roles[r].welcome; changed = true; }
      }
      if (changed) this.saveSetting('design', d);
    }
    this.db.run("INSERT OR REPLACE INTO settings(key,value) VALUES('__welcomeV2','1')");
  }

  // 0.2.6: 제페토 매니저 배지 기본 문구 "공식 매니저" → "매니저", 회색 → 블루 (직접 바꾼 값은 유지)
  migrateZepetoManagerBadge() {
    if (this.db.get("SELECT value FROM settings WHERE key='__zmBadgeV2'")) return;
    if (this.db.get("SELECT value FROM settings WHERE key='design'")) {
      const d = clone(this.settings.design);
      const zm = d.roles?.zepetoManager;
      let changed = false;
      if (zm && zm.badge === '공식 매니저') { zm.badge = '매니저'; changed = true; }
      if (zm && String(zm.color).toLowerCase() === '#6b7280') { zm.color = '#3458B8'; changed = true; }
      if (changed) this.saveSetting('design', d);
    }
    this.db.run("INSERT OR REPLACE INTO settings(key,value) VALUES('__zmBadgeV2','1')");
  }

  // 0.3.1: 저장해 둔 배치에 럭키드롭 안내판을 한 번만 추가한다 (직접 지우면 다시 넣지 않음)
  migrateLuckyDropLayout() {
    if (this.db.get("SELECT value FROM settings WHERE key='__luckyDropLayout'")) return;
    const L = this.settings.layout;
    if (this.db.get("SELECT value FROM settings WHERE key='layout'") && !L.elements.some((e) => e.module === 'luckyDrop')) {
      const el = DEFAULT_SETTINGS.layout.elements.find((e) => e.module === 'luckyDrop');
      const k = Math.min(L.width / DEFAULT_SETTINGS.layout.width, L.height / DEFAULT_SETTINGS.layout.height);
      const w = Math.round(el.w * k);
      this.saveSetting('layout', { ...L, elements: [...L.elements, { ...el, x: Math.round((L.width - w) / 2), y: Math.round(el.y * k), w, h: Math.round(el.h * k) }] });
    }
    this.db.run("INSERT OR REPLACE INTO settings(key,value) VALUES('__luckyDropLayout','1')");
  }

  startLuckyDrop() {
    this.luckyDrop.start(this.settings.luckyDrop);
    if (this.settings.luckyDrop.pauseAutoChat) this.autoChat.reset(); // 기다리던 자동 메시지도 버린다
  }

  // 럭키드롭 중에는 부스트·팔로우 알림을 방송 화면에 띄우지 않는다 (기록은 남긴다)
  alertsQuiet(isTest) {
    return !isTest && this.luckyDrop.active && this.settings.luckyDrop.quietAlerts;
  }

  // 한 모듈의 개별 색상을 지워 전체 테마 색으로 되돌린다
  resetModuleColors(moduleId) {
    const mt = { ...(this.settings.design.moduleThemes || {}) };
    delete mt[moduleId];
    this.saveSetting('design', { ...this.settings.design, moduleThemes: mt });
  }

  saveSetting(key, value) {
    const prev = this.settings[key];
    this.settings[key] = value;
    this.db.run('INSERT OR REPLACE INTO settings(key,value) VALUES(?,?)', [key, JSON.stringify(value)]);
    if (key === 'autoChat' && this.autoChat) {
      if (!value.enabled || value.mode !== prev?.mode) this.autoChat.reset(); // 끄거나 방식을 바꾸면 기다리던 메시지를 버린다
      if (value.enabled) this.autoChat.resume(); // 다시 켜거나 설정을 고치면 멈췄던 자동 채팅을 다시 시도한다
    }
    this.emit('state');
  }

  patchSettings(patch) {
    for (const [k, v] of Object.entries(patch || {})) {
      if (!(k in DEFAULT_SETTINGS)) continue;
      const merged = typeof v === 'object' && v && !Array.isArray(v) ? deepMerge(this.settings[k], v) : v;
      this.saveSetting(k, merged);
    }
  }

  applyTheme(themeId, moduleId) {
    const t = THEMES[themeId];
    if (!t) throw new Error('존재하지 않는 테마입니다');
    const d = themeDesign(t);
    d.themeId = themeId;
    // ink: 강조색으로 쓰는 글자(순위 점수·젬 가격·남은 시간), pct·track: 젬 목표 진행률 숫자와 바 배경
    d.colors = { ...d.colors, ink: t.ink || t.accent, pct: t.pct || '#ffffff', track: t.track || 'rgba(0,0,0,0.15)' };
    if (!moduleId) {
      // 사용자 지정 문구와 수치는 유지하고 색상/글꼴/역할 색상만 변경
      const cur = this.settings.design;
      const next = deepMerge(cur, { colors: d.colors, font: d.font, themeId, gemGoal: { barColor: d.gemGoal.barColor } });
      next.moduleThemes = {}; // 전체 테마를 적용하면 모듈별로 바꾼 색도 테마 색으로 맞춘다
      for (const r of ['vip', 'manager']) {
        next.roles[r] = { ...cur.roles[r], color: d.roles[r].color, nickColor: d.roles[r].nickColor, border: d.roles[r].border };
      }
      this.saveSetting('design', next);
    } else {
      // 개별 모듈만 테마 변경
      const overrides = { ...(this.settings.design.moduleThemes || {}), [moduleId]: { colors: moduleId === 'gemGoal' ? { ...d.colors, bar: t.accent } : d.colors, font: d.font, themeId } };
      this.saveSetting('design', { ...this.settings.design, moduleThemes: overrides });
    }
  }

  // ---------- 시청자 ----------
  viewerKey(p) {
    return p.userId ? `id:${p.userId}` : `nick:${p.nickname}`;
  }

  findViewer(p) {
    if (!p.nickname && !p.userId) return null;
    if (p.userId) {
      const byId = this.db.get('SELECT * FROM viewers WHERE key=?', [`id:${p.userId}`]);
      if (byId) return byId;
    }
    return this.db.get('SELECT * FROM viewers WHERE key=?', [`nick:${p.nickname}`]) || null;
  }

  upsertViewer(p, now) {
    let v = this.findViewer(p);
    if (v && p.userId && v.key.startsWith('nick:')) {
      // 닉네임 기반 기록에 고유 식별 정보가 새로 확인되면 키를 승격
      const newKey = `id:${p.userId}`;
      this.db.run('UPDATE viewers SET key=?, user_id=? WHERE key=?', [newKey, p.userId, v.key]);
      this.db.run('UPDATE events SET viewer_key=? WHERE viewer_key=?', [newKey, v.key]);
      this.db.run('UPDATE role_history SET viewer_key=? WHERE viewer_key=?', [newKey, v.key]);
      v = { ...v, key: newKey, user_id: p.userId };
    }
    if (!v) {
      const key = this.viewerKey(p);
      this.db.run('INSERT INTO viewers(key,nickname,user_id,profile,first_seen,last_seen) VALUES(?,?,?,?,?,?)', [
        key, p.nickname || p.userId, p.userId || null, p.profile || null, now, now,
      ]);
      v = this.db.get('SELECT * FROM viewers WHERE key=?', [key]);
    } else {
      this.db.run('UPDATE viewers SET nickname=?, profile=COALESCE(?,profile), last_seen=? WHERE key=?', [
        p.nickname || v.nickname, p.profile || null, now, v.key,
      ]);
    }
    // 채팅에 표시되는 제페토 공식 매니저 여부와 팬 레벨 (채팅에서만 확인 가능)
    if (p.zepetoManager !== undefined) this.db.run('UPDATE viewers SET zepeto_manager=? WHERE key=?', [p.zepetoManager ? 1 : 0, v.key]);
    if (p.fanLevel !== undefined) this.db.run('UPDATE viewers SET fan_level=? WHERE key=?', [p.fanLevel, v.key]);
    v = this.db.get('SELECT * FROM viewers WHERE key=?', [v.key]) || v;
    return v;
  }

  viewerView(row, testRoles) {
    let custom = {};
    try { custom = JSON.parse(row?.custom || '{}'); } catch { /* 무시 */ }
    return {
      key: row?.key || null,
      nickname: row?.nickname,
      roles: {
        vip: testRoles ? Boolean(testRoles.vip) : Boolean(row?.is_vip),
        manager: testRoles ? Boolean(testRoles.manager) : Boolean(row?.is_manager),
      },
      custom,
      identified: Boolean(row?.user_id),
      zepetoManager: Boolean(row?.zepeto_manager),
      fanLevel: row?.fan_level ?? null,
    };
  }

  listViewers({ search = '', role = 'all', sort = 'last_seen' } = {}) {
    const where = [];
    const params = [];
    if (search) { where.push('nickname LIKE ?'); params.push(`%${search}%`); }
    if (role === 'vip') where.push('is_vip=1');
    if (role === 'manager') where.push('is_manager=1');
    if (role === 'both') where.push('is_vip=1 AND is_manager=1');
    if (role === 'normal') where.push('is_vip=0 AND is_manager=0');
    const order = {
      last_seen: 'last_seen DESC', chat: 'chat_count DESC', donation: 'donation_amount DESC',
      nickname: 'nickname COLLATE NOCASE ASC', vip_since: 'vip_since DESC', manager_since: 'manager_since DESC',
    }[sort] || 'last_seen DESC';
    return this.db.all(`SELECT * FROM viewers ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY ${order} LIMIT 1000`, params);
  }

  addViewerManually(nickname) {
    nickname = String(nickname || '').trim();
    if (!nickname) throw new Error('닉네임을 입력하세요');
    const now = Date.now();
    const existing = this.findViewer({ nickname });
    if (existing) return existing;
    this.db.run('INSERT INTO viewers(key,nickname,first_seen,last_seen) VALUES(?,?,?,?)', [`nick:${nickname}`, nickname, now, null]);
    return this.db.get('SELECT * FROM viewers WHERE key=?', [`nick:${nickname}`]);
  }

  setRole(keys, role, on) {
    if (!['vip', 'manager'].includes(role)) throw new Error('알 수 없는 역할');
    const col = role === 'vip' ? 'is_vip' : 'is_manager';
    const since = role === 'vip' ? 'vip_since' : 'manager_since';
    const now = Date.now();
    let changed = 0;
    for (const key of keys) {
      const v = this.db.get('SELECT * FROM viewers WHERE key=?', [key]);
      if (!v || Boolean(v[col]) === Boolean(on)) continue;
      this.db.run(`UPDATE viewers SET ${col}=?, ${since}=? WHERE key=?`, [on ? 1 : 0, on ? now : null, key]);
      this.db.run('INSERT INTO role_history(viewer_key,role,action,ts) VALUES(?,?,?,?)', [key, role, on ? 'assigned' : 'removed', now]);
      const type = `${role === 'vip' ? 'VIP' : 'MANAGER'}_${on ? 'ASSIGNED' : 'REMOVED'}`;
      this.engine.ingest({ eventType: type, source: 'app', payload: { nickname: v.nickname, viewerKey: key } });
      this.engine.ingest({ eventType: 'VIEWER_ROLE_CHANGED', source: 'app', payload: { nickname: v.nickname, viewerKey: key, role, on } });
      changed++;
    }
    this.emit('state');
    return changed;
  }

  // VIP 후원 효과 고르기: VIP별 지정 효과 → (랜덤 모드) 켜진 효과 중 무작위 → 기본 효과 → 켜진 첫 효과
  pickVipFx(viewer) {
    const c = this.settings.design.vipFx;
    if (!c || c.enabled === false) return null;
    const on = VIP_FX.filter((f) => c.effects?.[f.id]?.enabled !== false).map((f) => f.id);
    if (!on.length) return null;
    const mine = viewer?.custom?.vipFx;
    if (mine && on.includes(mine)) return mine;
    if (c.mode === 'random') return on[Math.floor(Math.random() * on.length)];
    return on.includes(c.defaultId) ? c.defaultId : on[0];
  }

  // 효과 미리보기: 실제 후원·채팅 이벤트를 만들지 않고 미리보기 화면(테스트 모드면 OBS 포함)에만 효과를 보낸다
  previewVipFx(id) {
    if (!VIP_FX.some((f) => f.id === id)) throw new Error('없는 효과입니다');
    this.broadcast('donation', { fxPreview: id }, true);
    return true;
  }

  // 제페토 라이브 선물 목록을 선물 목록에 미리 넣는다. 비어 있던 상품 사진을 채우고, 젬 값(price)은 최신 값으로 맞춘다.
  // 사용자가 직접 정한 젬 값은 giftValues에 따로 있어 바뀌지 않는다
  mergeGiftCatalog(items) {
    const catalog = new Map();
    const priceByImage = new Map();
    for (const it of (Array.isArray(items) ? items : []).slice(0, 300)) {
      const name = String(it?.name || '').trim().slice(0, 60);
      if (!name) continue;
      const image = giftImageUrl(it.image);
      const price = Number.isInteger(it.price) && it.price >= 0 ? it.price : undefined;
      const c = catalog.get(name) || {};
      // 같은 이름이 또 나오면 앞의 것을 쓴다
      catalog.set(name, { image: c.image || image, price: c.price ?? price });
      if (image && price !== undefined && !priceByImage.has(image)) priceByImage.set(image, price);
    }
    const before = this.settings.knownGifts;
    const next = before.map((g) => {
      const c = catalog.get(g.name);
      const image = g.image || c?.image || '';
      // 이름이 바뀐 선물(예: ZOY 마이크 → 마이크)은 같은 사진으로 젬 값을 찾는다
      const price = c?.price ?? (c ? undefined : priceByImage.get(image)) ?? g.price;
      return image === (g.image || '') && price === g.price ? g : { ...g, image, price };
    });
    const have = new Set(before.map((g) => g.name));
    const add = [...catalog].filter(([name]) => !have.has(name)).map(([name, c]) => ({ name, image: c.image, price: c.price, firstSeen: Date.now(), catalog: true }));
    if (add.length || next.some((g, i) => g !== before[i])) this.saveSetting('knownGifts', [...next, ...add]);
    return add.length;
  }

  // 선물의 젬 값: 직접 정한 값 > 제페토 목록의 값(이름, 없으면 같은 사진) > 모름(undefined)
  giftPrice(name, image) {
    const own = this.settings.giftValues[name];
    if (Number.isFinite(own)) return own;
    const list = this.settings.knownGifts;
    const g = list.find((x) => x.name === name);
    if (Number.isFinite(g?.price)) return g.price;
    const img = image || g?.image;
    return img ? list.find((x) => x.image === img && Number.isFinite(x.price))?.price : undefined;
  }

  // 미리보기·테스트 후원에 쓸 상품 사진이 있는 선물 (실제로 받은 선물 우선, 없으면 null)
  sampleGift() {
    const has = this.settings.knownGifts.filter((g) => g.image);
    const g = has.filter((x) => !x.catalog).pop() || has[0];
    return g ? { name: g.name, image: g.image } : null;
  }

  // 시청자 삭제: 시청자 기록·메모·개별 디자인·역할 이력을 지운다.
  // 방송 통계(지난 방송의 채팅·후원 수)는 그대로 두기 위해 이벤트 기록은 남긴다.
  deleteViewers(keys) {
    let n = 0;
    for (const key of keys || []) {
      if (!this.db.get('SELECT key FROM viewers WHERE key=?', [key])) continue;
      this.db.run('DELETE FROM viewers WHERE key=?', [key]);
      this.db.run('DELETE FROM role_history WHERE viewer_key=?', [key]);
      this.rankReal.delete(key);
      this.rankTest.delete(key);
      n++;
    }
    if (n) { this.db.flush(); this.emit('state'); }
    return n;
  }

  updateViewer(key, { memo, custom }) {
    if (memo !== undefined) this.db.run('UPDATE viewers SET memo=? WHERE key=?', [String(memo).slice(0, 2000), key]);
    if (custom !== undefined) this.db.run('UPDATE viewers SET custom=? WHERE key=?', [JSON.stringify(custom || {}), key]);
    this.emit('state');
  }

  roleHistory(key) {
    return this.db.all('SELECT * FROM role_history WHERE viewer_key=? ORDER BY ts DESC LIMIT 200', [key]);
  }

  viewerStats(key) {
    const sessions = this.db.all(
      `SELECT s.id, s.started_at, s.ended_at,
         SUM(CASE WHEN e.type='CHAT_MESSAGE' THEN 1 ELSE 0 END) AS chats,
         SUM(CASE WHEN e.type='DONATION' THEN 1 ELSE 0 END) AS donations,
         SUM(CASE WHEN e.type='VIEWER_JOIN' THEN 1 ELSE 0 END) AS joins
       FROM events e JOIN sessions s ON s.id=e.session_id WHERE e.viewer_key=? GROUP BY s.id ORDER BY s.started_at DESC LIMIT 50`,
      [key]
    );
    return { sessions, history: this.roleHistory(key) };
  }

  // 스트리머 본인 닉네임: 직접 지정한 값 > 연결한 방송의 스트리머 이름
  // 채팅 닉네임은 방송 제목의 이름과 다를 수 있다 (예: 제목 "⌬ 통신함 𝓥₊·", 채팅 "통신함 V·").
  // 그래서 "스트리머" 배지가 붙은 채팅에서 알아낸 닉네임을 방송 제목의 이름보다 먼저 쓴다.
  myNickname() {
    return String(this.settings.autoChat?.myNickname || this.settings.collector?.streamerNick || this.settings.collector?.lastStreamer || '').trim();
  }

  isMe(payload) {
    if (!payload) return false;
    if (payload.isStreamer) return true;
    const me = this.myNickname();
    return Boolean(me) && payload.nickname === me;
  }

  // ---------- 디자인 우선순위 ----------
  resolveStyle(viewer) {
    const d = this.settings.design;
    const layers = {
      default: { nickColor: d.colors.nick, textColor: d.colors.text, border: d.colors.border, icon: '', effect: 'none', frame: '' },
      role: {},
      individual: {},
    };
    const badges = [];
    if (viewer) {
      const order = d.roles.badgeOrder || ['manager', 'vip'];
      const active = order.filter((r) => viewer.roles[r]);
      for (const r of active) badges.push({ text: d.roles[r].badge, color: d.roles[r].color, role: r });
      const zm = d.roles.zepetoManager;
      // 프로그램 매니저와 제페토 매니저가 같은 문구면 배지를 한 번만 표시
      if (viewer.zepetoManager && zm?.show && !badges.some((b) => b.text === zm.badge)) badges.push({ text: zm.badge, color: zm.color, role: 'zepetoManager' });
      // 두 역할을 모두 가진 경우 entryPriority 역할의 디자인을 우선 사용 (효과 중복 방지)
      let primary = active[0];
      if (viewer.roles.vip && viewer.roles.manager) primary = d.roles.both.entryPriority || 'vip';
      if (primary) {
        const rd = d.roles[primary];
        layers.role = { nickColor: rd.nickColor, border: rd.border, effect: rd.effect, frame: rd.color };
      }
      const c = viewer.custom || {};
      for (const k of ['nickColor', 'textColor', 'border', 'icon', 'effect', 'frame', 'sound', 'welcome']) {
        if (c[k]) layers.individual[k] = c[k];
      }
    }
    // priority 배열 앞쪽이 높은 우선순위 → 뒤에서부터 덮어쓴다
    const out = {};
    for (const layer of [...this.settings.priority].reverse()) Object.assign(out, layers[layer] || {});
    out.badges = badges;
    return out;
  }

  // ---------- 방송 세션 ----------
  startSession() {
    if (this.sessionId) return this.sessionId;
    this.db.run('INSERT INTO sessions(started_at,page_url,title) VALUES(?,?,?)', [Date.now(), this.status.pageUrl, this.status.pageTitle]);
    this.sessionId = this.db.get('SELECT MAX(id) AS id FROM sessions').id;
    this.rankReal.clear();
    return this.sessionId;
  }

  endSession() {
    this.autoChat?.reset();
    if (!this.sessionId) return;
    this.db.run('UPDATE sessions SET ended_at=? WHERE id=?', [Date.now(), this.sessionId]);
    this.sessionId = null;
    this.db.flush();
  }

  // ---------- 이벤트 처리 모듈 ----------
  moduleOn(id) {
    return this.settings.modules[id]?.enabled !== false;
  }

  broadcast(module, data, isTest) {
    this.emit('overlay', { channel: 'event', module, data, test: isTest });
  }

  installHandlers() {
    const E = this.engine;

    // 0) 선물 젬 값: 화면에 젬 수량이 없으면 직접 정한 값, 없으면 제페토 선물 목록의 값을 사용
    E.use('gifts', (ctx) => {
      const { event: e, isTest } = ctx;
      if (e.eventType !== 'DONATION') return;
      const p = e.payload;
      if (p.itemImage) p.itemImage = giftImageUrl(p.itemImage);
      if (p.gems === undefined && p.item) {
        const v = this.giftPrice(p.item, p.itemImage);
        p.gems = Number.isFinite(v) ? v * (p.count || 1) : 0;
        p.gemsKnown = Number.isFinite(v);
      } else p.gemsKnown = p.gems !== undefined;
      const known = p.item && this.settings.knownGifts.find((g) => g.name === p.item);
      if (!isTest && p.item) {
        if (!known) this.saveSetting('knownGifts', [...this.settings.knownGifts, { name: p.item, image: p.itemImage || '', firstSeen: Date.now() }]);
        // 미리 추가해 둔 선물(그림 없음)은 처음 받을 때 그림을 채운다
        else if (!known.image && p.itemImage) this.saveSetting('knownGifts', this.settings.knownGifts.map((g) => (g.name === p.item ? { ...g, image: p.itemImage } : g)));
      }
      // 후원 줄에서 상품 사진을 못 읽었으면 선물 목록에 저장된 사진을 쓴다
      if (!p.itemImage && known?.image) p.itemImage = known.image;
    });

    // 1) 시청자 식별 및 누적 (실제 데이터만 DB에 반영)
    E.use('viewers', (ctx) => {
      const { event: e, isTest } = ctx;
      const p = e.payload;
      if (!p.nickname || !['CHAT_MESSAGE', 'DONATION', 'VIEWER_JOIN', 'BOOST', 'FOLLOW'].includes(e.eventType)) return;
      if (isTest) {
        const row = this.findViewer(p) || { nickname: p.nickname, custom: '{}' };
        ctx.viewer = this.viewerView(row, p.testRoles || null);
        return;
      }
      const row = this.upsertViewer(p, e.timestamp);
      const inc = {
        CHAT_MESSAGE: 'chat_count=chat_count+1',
        DONATION: 'donation_count=donation_count+1, donation_amount=donation_amount+?',
        VIEWER_JOIN: 'visit_count=visit_count+1',
        FOLLOW: 'follow_count=follow_count+1',
        BOOST: null,
      }[e.eventType];
      if (inc) {
        const params = e.eventType === 'DONATION' ? [p.gems || p.amount || 0, row.key] : [row.key];
        this.db.run(`UPDATE viewers SET ${inc} WHERE key=?`, params);
      }
      ctx.viewer = this.viewerView(row);
    });

    // 2) 방송 기록 (테스트 제외)
    E.use('record', (ctx) => {
      const { event: e, isTest } = ctx;
      if (isTest || !this.sessionId || e.source === 'app') return;
      this.db.run('INSERT OR IGNORE INTO events(id,session_id,type,viewer_key,payload,ts) VALUES(?,?,?,?,?,?)', [
        e.eventId, this.sessionId, e.eventType, ctx.viewer?.key || null, JSON.stringify(e.payload), e.timestamp,
      ]);
      if (e.eventType === 'CHAT_MESSAGE') { this.status.chatCollecting = true; this.status.lastChatAt = Date.now(); }
      const map = { DONATION: 'donation', VIEWER_JOIN: 'join', BOOST: 'boost', FOLLOW: 'follow' };
      if (map[e.eventType]) this.status.eventsCollecting[map[e.eventType]] = true;
    });

    // 3) 채팅
    E.use('chat', (ctx) => {
      const { event: e, isTest } = ctx;
      if (e.eventType !== 'CHAT_MESSAGE' || !this.moduleOn('chat')) return;
      const p = e.payload;
      const f = this.settings.filters;
      const msg = p.message || '';
      if (f.excludeNicknames.includes(p.nickname)) { ctx.filtered = 'excludedNickname'; return; }
      if (f.bannedWords.some((w) => w && msg.includes(w))) { ctx.filtered = 'bannedWord'; return; }
      const style = this.resolveStyle(ctx.viewer);
      const highlight = f.highlightNicknames.includes(p.nickname) || ctx.viewer?.roles.vip || ctx.viewer?.roles.manager;
      const item = { id: e.eventId, nickname: p.nickname, message: msg, profile: p.profile || '', ts: e.timestamp, style, highlight: Boolean(highlight) };
      this.broadcast('chat', item, isTest);
      if (ctx.viewer?.roles.vip && this.moduleOn('vip')) this.broadcast('vip', { kind: 'chat', ...item }, isTest);
      if (ctx.viewer?.roles.manager && this.moduleOn('manager')) this.broadcast('manager', { kind: 'chat', ...item }, isTest);
    });

    // 4) 후원
    E.use('donation', (ctx) => {
      const { event: e, isTest } = ctx;
      if (e.eventType !== 'DONATION' || !this.moduleOn('donation')) return;
      const p = e.payload;
      const d = this.settings.design.donation;
      const gems = p.gems || 0;
      const special = gems >= (d.specialThreshold || Infinity) || Boolean(p.special);
      // 후원 알림은 이름·후원명·젬 가격만 깔끔하게 (역할 배지·역할 색은 넣지 않음)
      // VIP 여부는 프로그램에 등록된 VIP 목록으로만 판단하고, 확인되지 않으면 일반 후원으로 처리
      let vipFx = null;
      try { vipFx = ctx.viewer?.roles.vip ? this.pickVipFx(ctx.viewer) : null; } catch (err) { console.error('VIP 효과 선택 실패', err); }
      this.broadcast('donation', {
        id: e.eventId, nickname: p.nickname, item: p.item || '', itemImage: p.itemImage || '',
        count: p.count || 1, gems, gemsKnown: p.gemsKnown !== false, ts: e.timestamp, special,
        mergeKey: `${p.nickname}|${p.item}`, vip: Boolean(vipFx), vipFx,
        // 제페토 화면의 선물 연출과 겹치지 않게 모든 후원 알림을 조금 늦춰 띄운다
        delayMs: DONATION_DELAY_MS,
      }, isTest);
    });

    // 5) 젬 목표
    E.use('gemGoal', (ctx) => {
      const { event: e, isTest } = ctx;
      if (!this.moduleOn('gemGoal')) return;
      const g = this.settings.gemGoal;
      if (e.eventType === 'DONATION' && !isTest && g.autoAccumulate && e.payload.gems) {
        const before = g.current;
        this.saveSetting('gemGoal', { ...g, current: g.current + e.payload.gems });
        const reached = before < g.target && g.current + e.payload.gems >= g.target;
        this.broadcast('gemGoal', { ...this.settings.gemGoal, reached }, false);
      }
      if (e.eventType === 'GEM_PROGRESS' && isTest) {
        this.broadcast('gemGoal', { target: g.target, current: e.payload.gems ?? g.target, reached: Boolean(e.payload.reached), preview: true }, true);
      }
    });

    // 6) 입장 알림
    E.use('entry', (ctx) => {
      const { event: e, isTest } = ctx;
      if (e.eventType !== 'VIEWER_JOIN' || !this.moduleOn('entry')) return;
      const v = ctx.viewer;
      const d = this.settings.design;
      let role = 'normal';
      if (v?.roles.vip && v?.roles.manager) role = 'both';
      else if (v?.roles.vip) role = 'vip';
      else if (v?.roles.manager) role = 'manager';
      const primary = role === 'both' ? d.roles.both.entryPriority : role;
      const style = this.resolveStyle(v);
      const tpl = style.welcome || (primary === 'vip' || primary === 'manager' ? d.roles[primary].welcome : d.entry.welcome);
      const item = {
        id: e.eventId, nickname: e.payload.nickname, profile: e.payload.profile || '', role, primary,
        text: tpl.replace(/\{nick\}/g, e.payload.nickname), style,
        sound: style.sound || (primary === 'vip' || primary === 'manager' ? d.roles[primary].sound : d.entry.sound),
      };
      this.broadcast('entry', item, isTest);
      if (v?.roles.vip && this.moduleOn('vip')) this.broadcast('vip', { kind: 'join', ...item }, isTest);
      if (v?.roles.manager && this.moduleOn('manager')) this.broadcast('manager', { kind: 'join', ...item }, isTest);
    });

    // 7) 부스트
    E.use('boost', (ctx) => {
      const { event: e, isTest } = ctx;
      if (e.eventType !== 'BOOST' || !this.moduleOn('boost') || this.alertsQuiet(isTest)) return;
      const p = e.payload;
      const b = this.settings.design.boost;
      const style = this.resolveStyle(ctx.viewer);
      // 기본: 입장 알림과 같은 곳에 표시 (입장 알림 모듈을 끈 경우에는 부스트 전용 영역에 표시)
      if (b.showIn !== 'own' && this.moduleOn('entry')) {
        const count = p.count > 1 ? ` ×${p.count}` : '';
        const nth = Number(p.nth) || 1;
        const boost = nth > 1 ? `${nth}번째 부스트` : '부스트';
        // {boost}: "부스트" 또는 "2번째 부스트". 예전 문구처럼 {boost}가 없으면 문구의 첫 "부스트"를 바꾼다
        let tpl = b.entryText || '🚀 {nick}님이 {boost}를 보냈어요!';
        if (!tpl.includes('{boost}') && nth > 1) tpl = tpl.replace('부스트', '{boost}');
        this.broadcast('entry', {
          id: e.eventId, nickname: p.nickname, profile: p.profile || '', role: 'boost', primary: 'boost',
          text: tpl.replace(/\{nick\}/g, p.nickname).replace(/\{boost\}/g, boost).replace(/\{nth\}/g, String(nth)) + count, style, sound: b.sound || '',
        }, isTest);
        return;
      }
      this.broadcast('boost', { id: e.eventId, nickname: p.nickname, kind: p.kind || boostKind(p), nth: Number(p.nth) || 1, count: p.count || 1, image: p.itemImage || '', style }, isTest);
    });

    // 7-1) 팔로우 알림 (입장 알림 영역에 표시)
    E.use('follow', (ctx) => {
      const { event: e, isTest } = ctx;
      if (e.eventType !== 'FOLLOW' || !this.moduleOn('entry') || this.alertsQuiet(isTest)) return;
      const d = this.settings.design.entry;
      if (d.followEnabled === false) return;
      const style = this.resolveStyle(ctx.viewer);
      this.broadcast('entry', {
        id: e.eventId, nickname: e.payload.nickname, profile: e.payload.profile || '', role: 'follow', primary: 'follow',
        text: (d.followText || '{nick}님이 팔로우했어요!').replace(/\{nick\}/g, e.payload.nickname), style, sound: d.followSound || '',
      }, isTest);
    });

    // 7-2) 자동 채팅 (입장 인사, 부스트·후원·팔로우 감사)
    // 스트리머 본인 채팅 닉네임 기억 (자동 채팅이 본인에게 인사하지 않도록)
    E.use('streamerNick', (ctx) => {
      const { event: e, isTest } = ctx;
      if (isTest || e.eventType !== 'CHAT_MESSAGE' || !e.payload.isStreamer || !e.payload.nickname) return;
      if (this.settings.collector?.streamerNick === e.payload.nickname) return;
      this.saveSetting('collector', { ...this.settings.collector, streamerNick: e.payload.nickname });
    });
    E.use('autoChat', (ctx) => this.autoChat.handle(ctx));

    // 8) 참여 순위
    E.use('ranking', (ctx) => {
      const { event: e, isTest } = ctx;
      if (!['CHAT_MESSAGE', 'DONATION', 'VIEWER_JOIN'].includes(e.eventType) || !e.payload.nickname) return;
      if (!isTest && this.isMe(e.payload)) return; // 스트리머 본인은 참여 순위에서 제외
      if (e.eventType === 'CHAT_MESSAGE' && ctx.filtered) return;
      if (!isTest && !this.sessionId) return;
      const board = isTest ? this.rankTest : this.rankReal;
      const k = ctx.viewer?.key || `nick:${e.payload.nickname}`;
      const r = board.get(k) || { key: k, nickname: e.payload.nickname, profile: '', chat: 0, uniqueChat: 0, donationCount: 0, donationAmount: 0, visits: 0, msgs: new Set(), roles: {} };
      r.nickname = e.payload.nickname;
      r.profile = e.payload.profile || r.profile;
      r.roles = ctx.viewer?.roles || {};
      if (e.eventType === 'CHAT_MESSAGE') {
        r.chat++;
        if (!r.msgs.has(e.payload.message)) { r.msgs.add(e.payload.message); r.uniqueChat++; }
      }
      if (e.eventType === 'DONATION') { r.donationCount++; r.donationAmount += e.payload.gems || e.payload.amount || 0; }
      if (e.eventType === 'VIEWER_JOIN') r.visits++;
      board.set(k, r);
      this.scheduleRanking(isTest);
    });
  }

  rankingTop(isTest) {
    const crit = this.settings.ranking.criterion;
    const board = isTest ? this.rankTest : this.rankReal;
    return [...board.values()]
      .filter((r) => r[crit] > 0)
      .sort((a, b) => b[crit] - a[crit])
      .slice(0, 10)
      .map((r, i) => ({ rank: i + 1, key: r.key, nickname: r.nickname, profile: r.profile, value: r[crit], roles: r.roles }));
  }

  scheduleRanking(isTest) {
    if (this.rankTimer) return;
    this.rankTimer = setTimeout(() => {
      this.rankTimer = null;
      if (!this.moduleOn('ranking')) return;
      const prev = (isTest ? this.prevRankTest : this.prevRankReal) || [];
      const top = this.rankingTop(isTest).map((r) => {
        const old = prev.find((p) => p.key === r.key);
        return { ...r, change: old ? old.rank - r.rank : null };
      });
      if (isTest) this.prevRankTest = top; else this.prevRankReal = top;
      this.broadcast('ranking', { criterion: this.settings.ranking.criterion, top }, isTest);
    }, 300);
  }

  // ---------- 상태 및 통계 ----------
  overlayState() {
    return {
      design: this.settings.design,
      layout: this.settings.layout,
      modules: this.settings.modules,
      testMode: this.settings.testMode,
      gemGoal: this.settings.gemGoal,
      luckyDrop: this.luckyDrop.run,
      luckyDropSettings: this.settings.luckyDrop, // 프로그램 안 미리보기용
      ranking: { criterion: this.settings.ranking.criterion, top: this.rankingTop(false) },
      sampleGift: this.sampleGift(), // 프로그램 안 미리보기용
    };
  }

  stats() {
    const sessions = this.db.all(
      `SELECT s.*, COUNT(e.id) AS total,
        SUM(CASE WHEN e.type='CHAT_MESSAGE' THEN 1 ELSE 0 END) AS chats,
        SUM(CASE WHEN e.type='DONATION' THEN 1 ELSE 0 END) AS donations,
        SUM(CASE WHEN e.type='VIEWER_JOIN' THEN 1 ELSE 0 END) AS joins,
        SUM(CASE WHEN e.type='BOOST' THEN 1 ELSE 0 END) AS boosts,
        SUM(CASE WHEN e.type='FOLLOW' THEN 1 ELSE 0 END) AS follows,
        COUNT(DISTINCT e.viewer_key) AS uniqueViewers
       FROM sessions s LEFT JOIN events e ON e.session_id=s.id GROUP BY s.id ORDER BY s.started_at DESC LIMIT 200`
    );
    for (const s of sessions) {
      const gems = this.db.all("SELECT payload FROM events WHERE session_id=? AND type='DONATION'", [s.id]);
      s.gems = gems.reduce((a, r) => a + (JSON.parse(r.payload).gems || 0), 0);
    }
    return sessions;
  }

  sessionDetail(id) {
    const top = this.db.all(
      `SELECT v.nickname, v.is_vip, v.is_manager, e.viewer_key,
        SUM(CASE WHEN e.type='CHAT_MESSAGE' THEN 1 ELSE 0 END) AS chats,
        SUM(CASE WHEN e.type='DONATION' THEN 1 ELSE 0 END) AS donations
       FROM events e LEFT JOIN viewers v ON v.key=e.viewer_key WHERE e.session_id=? AND e.viewer_key IS NOT NULL
       GROUP BY e.viewer_key ORDER BY chats DESC LIMIT 50`,
      [id]
    );
    const hourly = this.db.all(
      `SELECT CAST(strftime('%H', ts/1000, 'unixepoch', 'localtime') AS INTEGER) AS hour, COUNT(*) AS n
       FROM events WHERE session_id=? GROUP BY hour ORDER BY hour`,
      [id]
    );
    return { top, hourly };
  }

  csvForSession(id) {
    const rows = this.db.all(
      'SELECT e.ts, e.type, v.nickname, v.is_vip, v.is_manager, e.payload FROM events e LEFT JOIN viewers v ON v.key=e.viewer_key WHERE e.session_id=? ORDER BY e.ts',
      [id]
    );
    const esc = (s) => `"${String(s ?? '').replace(/"/g, '""')}"`;
    const lines = ['시간,유형,닉네임,VIP,매니저,메시지,아이템,젬'];
    for (const r of rows) {
      const p = JSON.parse(r.payload);
      lines.push([new Date(r.ts).toLocaleString('ko-KR'), r.type, r.nickname, r.is_vip ? 'Y' : '', r.is_manager ? 'Y' : '', p.message, p.item, p.gems].map(esc).join(','));
    }
    return '\uFEFF' + lines.join('\r\n'); // Excel 한글 깨짐 방지 BOM
  }

  // ---------- 테스트 모드 ----------
  runTest(kind) {
    const names = ['딸기우유', '별빛토끼', '구름사탕', '민트초코', '하늘고래', '복숭아젤리'];
    const pick = (a) => a[Math.floor(Math.random() * a.length)];
    const nick = pick(names);
    // 역할 테스트는 별도 닉네임을 써서 일반 테스트 시청자에 역할이 붙지 않게 한다 (역할은 배지로 표시되므로 이름에 붙이지 않음)
    const vipNick = pick(['반짝별', '꿀복숭아', '솜사탕구름']), managerNick = pick(['든든곰', '파란고래', '별지기']), bothNick = pick(['왕관토끼', '은하수']);
    const lines = ['안녕하세요!', '오늘 방송 너무 좋아요', 'ㅋㅋㅋㅋ', '노래 불러주세요~', '아바타 예뻐요!!'];
    const msg = lines[Math.floor(Math.random() * lines.length)];
    const roles = {
      chat: null, vipChat: { vip: true }, managerChat: { manager: true }, bothChat: { vip: true, manager: true },
      join: null, vipJoin: { vip: true }, managerJoin: { manager: true }, bothJoin: { vip: true, manager: true },
      donation: null, specialDonation: null, vipDonation: { vip: true },
    };
    const base = { source: 'test' };
    const map = {
      chat: { eventType: 'CHAT_MESSAGE', payload: { nickname: nick, message: msg } },
      vipChat: { eventType: 'CHAT_MESSAGE', payload: { nickname: vipNick, message: msg } },
      managerChat: { eventType: 'CHAT_MESSAGE', payload: { nickname: managerNick, message: msg } },
      bothChat: { eventType: 'CHAT_MESSAGE', payload: { nickname: bothNick, message: msg } },
      join: { eventType: 'VIEWER_JOIN', payload: { nickname: nick } },
      vipJoin: { eventType: 'VIEWER_JOIN', payload: { nickname: vipNick } },
      managerJoin: { eventType: 'VIEWER_JOIN', payload: { nickname: managerNick } },
      bothJoin: { eventType: 'VIEWER_JOIN', payload: { nickname: bothNick } },
      donation: { eventType: 'DONATION', payload: { nickname: nick, item: 'ZOY 마이크', count: 1, gems: 10 } },
      vipDonation: { eventType: 'DONATION', payload: { nickname: vipNick, item: '왕관', count: 1, gems: 300 } },
      specialDonation: { eventType: 'DONATION', payload: { nickname: nick, item: '왕관', count: 1, gems: 500, special: true } },
      boost: { eventType: 'BOOST', payload: { nickname: nick, kind: '부스트', count: 1 } },
      boostNth: { eventType: 'BOOST', payload: { nickname: nick, kind: '3번째 부스트', nth: 3, count: 1 } },
      follow: { eventType: 'FOLLOW', payload: { nickname: nick } },
      gemReached: { eventType: 'GEM_PROGRESS', payload: { gems: this.settings.gemGoal.target, reached: true } },
      ranking: null,
    };
    if (kind === 'ranking') {
      for (let i = 0; i < 8; i++) this.runTest('chat');
      return { ok: true };
    }
    const ev = map[kind];
    if (!ev) throw new Error('알 수 없는 테스트 항목');
    const payload = { ...ev.payload };
    // 테스트 후원도 실제 상품 사진으로 보이도록, 사진이 있는 선물로 바꿔 보낸다
    if (ev.eventType === 'DONATION' && !this.settings.knownGifts.some((g) => g.name === payload.item && g.image)) payload.item = this.sampleGift()?.name || payload.item;
    if (roles[kind] !== undefined) payload.testRoles = roles[kind] || { vip: false, manager: false };
    return this.engine.ingest({ ...base, eventType: ev.eventType, payload });
  }

  clearTestData() {
    this.rankTest.clear();
    this.prevRankTest = [];
    this.broadcast('ranking', { criterion: this.settings.ranking.criterion, top: [] }, true);
  }

  // ---------- 테마 파일 (.zls-theme) ----------
  exportTheme(name, assets = {}) {
    return JSON.stringify({
      format: 'zls-theme', formatVersion: 1, appVersion: this.appVersion, name: name || '내 테마', createdAt: new Date().toISOString(),
      design: this.settings.design, layout: this.settings.layout, assets,
    }, null, 2);
  }

  static validateTheme(text) {
    let t;
    try { t = JSON.parse(text); } catch { throw new Error('테마 파일을 읽을 수 없습니다 (JSON 형식 아님)'); }
    if (t.format !== 'zls-theme') throw new Error('Ctrl+S Live Supporter 테마 파일이 아닙니다');
    if (t.formatVersion > 1) throw new Error('더 새로운 버전의 프로그램에서 만든 테마입니다. 프로그램을 업데이트하세요');
    if (!t.design || typeof t.design !== 'object' || !t.design.colors) throw new Error('테마에 디자인 정보가 없습니다');
    if (t.assets && typeof t.assets !== 'object') throw new Error('테마 에셋 형식이 올바르지 않습니다');
    for (const [n, data] of Object.entries(t.assets || {})) {
      if (!/^[\w\-. 가-힣]+\.(png|gif|jpe?g|webp|mp3|wav|ogg)$/i.test(n)) throw new Error(`허용되지 않는 에셋 파일: ${n}`);
      if (typeof data !== 'string') throw new Error(`에셋 데이터 오류: ${n}`);
    }
    return t;
  }

  importTheme(text) {
    const t = Studio.validateTheme(text);
    this.saveSetting('design', deepMerge(clone(DEFAULT_SETTINGS.design), t.design));
    if (t.layout?.elements) this.saveSetting('layout', t.layout);
    return t;
  }
}

module.exports = { Studio, deepMerge, MODULES };

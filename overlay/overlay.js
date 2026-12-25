// Ctrl+S Live Supporter 오버레이 (OBS 브라우저 소스)
(function () {
  const PATH_TO_MODULE = { chat: 'chat', donation: 'donation', 'gem-goal': 'gemGoal', entry: 'entry', boost: 'boost', ranking: 'ranking', vip: 'vip', manager: 'manager', 'lucky-drop': 'luckyDrop' };
  const isPreview = /preview=1/.test(location.search);
  const page = (location.pathname.match(/\/overlay\/([\w-]+)/) || [])[1] || 'all';
  const root = document.getElementById('root');
  let state = null;
  let layoutSig = '';
  let instances = []; // { module, inst }

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safeUrl = (u) => (/^(\/assets\/|https:\/\/)/.test(u || '') ? u : '');
  const testTag = (t) => (t ? '<span class="test-tag">TEST</span>' : '');

  function playSound(url) {
    url = safeUrl(url);
    if (!url) return;
    try { const a = new Audio(url); a.volume = 0.8; a.play().catch(() => {}); } catch { /* 무시 */ }
  }

  // 예전 버전의 "명조 계열"은 맑은 고딕으로 나왔으므로, 포함된 나눔명조로 바꿔 보여 준다
  const fontOf = (f) => (f === '"Malgun Gothic", serif' ? '"Nanum Myeongjo", serif' : f);

  // 모듈 글씨 두께. 정하지 않으면 실시간 채팅과 같은 보통(400). VIP·매니저 전용 화면은 입장 알림 설정을 따른다
  function weightOf(design, moduleId) {
    if (moduleId === 'chat') return 400;
    const w = Number((design.fontWeights || {})[moduleId === 'vip' || moduleId === 'manager' ? 'entry' : moduleId]);
    return w >= 100 && w <= 900 ? w : 400;
  }

  function applyVars(el, design, moduleId) {
    const mt = (design.moduleThemes || {})[moduleId] || {};
    const colors = { ...design.colors, ...(mt.colors || {}) };
    const c = design.chat;
    const vars = {
      '--font': fontOf(mt.font || design.font), '--fs': design.fontSize + 'px', '--fw': weightOf(design, moduleId), '--accent': colors.accent, '--ink': colors.ink || colors.accent, '--r1': withAlpha(colors.accent, 0.32), '--r2': withAlpha(colors.accent, 0.22), '--r3': withAlpha(colors.accent, 0.13), '--text': colors.text,
      '--nick': colors.nick, '--panel': withAlpha(colors.panel, c.bgOpacity), '--border': colors.border,
      '--radius': c.radius + 'px', '--bw': c.borderWidth + 'px', '--pf': c.profileSize + 'px', '--gap': c.gap + 'px',
      '--bar': colors.bar || design.gemGoal.barColor || colors.accent,
      '--ol': (design.chat && design.chat.outlineColor) || '#ffffff',
      '--ns': isLight(colors.nick) ? 'rgba(0,0,0,.75)' : 'rgba(255,255,255,.9)', // 말풍선 위 닉네임 그림자
      '--track': colors.track || 'rgba(0,0,0,0.15)', '--pctc': colors.pct || '#ffffff', '--pcts': isLight(colors.pct || '#ffffff') ? '0 0 3px rgba(0,0,0,.6)' : 'none',
    };
    for (const [k, v] of Object.entries(vars)) el.style.setProperty(k, v);
  }

  function isLight(hex) {
    const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || '');
    return Boolean(m) && parseInt(m[1], 16) * 0.299 + parseInt(m[2], 16) * 0.587 + parseInt(m[3], 16) * 0.114 > 150;
  }

  const badgeInk = (bg) => (isLight(bg) ? '#3a3a4a' : '#ffffff'); // 연한 배지에는 진한 글자

  function withAlpha(color, a) {
    const m = String(color).match(/rgba?\(([^)]+)\)/);
    if (m) { const p = m[1].split(',').map((s) => s.trim()); return `rgba(${p[0]},${p[1]},${p[2]},${a})`; }
    const h = String(color).replace('#', '');
    if (h.length === 6) return `rgba(${parseInt(h.slice(0, 2), 16)},${parseInt(h.slice(2, 4), 16)},${parseInt(h.slice(4, 6), 16)},${a})`;
    return color;
  }

  function badgesHtml(style) {
    return (style?.badges || []).map((b) => `<span class="badge" style="background:${esc(b.color)};color:${badgeInk(b.color)}">${esc(b.text)}</span>`).join('');
  }

  function styleVars(style) {
    if (!style) return '';
    return [style.nickColor && `--nc:${style.nickColor}`, style.textColor && `--tc:${style.textColor}`, style.border && `--bc:${style.border}`, style.frame && `--sparkle:${style.frame}`]
      .filter(Boolean).map(esc).join(';');
  }

  function fxClass(style) {
    const fx = style?.effect;
    return fx && fx !== 'none' ? `fx-${esc(fx)}` : '';
  }

  function profileImg(url, cls = 'pf') {
    const u = safeUrl(url);
    return u ? `<img class="${cls}" src="${esc(u)}" onerror="this.style.visibility='hidden'">` : `<div class="${cls}"></div>`;
  }

  function confetti(host, ms = 3500) {
    const cv = document.createElement('canvas');
    cv.className = 'particles';
    host.appendChild(cv);
    const w = (cv.width = host.clientWidth), h = (cv.height = host.clientHeight);
    const ctx = cv.getContext('2d');
    const colors = ['#648FF5', '#A9C7FF', '#3458B8', '#D5E2FF', '#ffffff'];
    const ps = Array.from({ length: 120 }, () => ({ x: Math.random() * w, y: -Math.random() * h * 0.5, vx: (Math.random() - 0.5) * 3, vy: 2 + Math.random() * 4, s: 4 + Math.random() * 6, c: colors[(Math.random() * colors.length) | 0], r: Math.random() * 6 }));
    const end = performance.now() + ms;
    (function frame(t) {
      ctx.clearRect(0, 0, w, h);
      for (const p of ps) { p.x += p.vx; p.y += p.vy; p.r += 0.1; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c; ctx.fillRect(-p.s / 2, -p.s / 2, p.s, p.s * 0.6); ctx.restore(); }
      if (t < end) requestAnimationFrame(frame); else cv.remove();
    })(performance.now());
  }

  // VIP·매니저 입장 효과: 별·하트·반짝임이 알림이 떠 있는 동안 천천히 떠오르다 사라진다
  const FX_SPEED = { slow: 0.45, normal: 0.8, fast: 1.4 };
  function roleBurst(host, kind, ms, speed) {
    const cv = document.createElement('canvas');
    cv.className = 'particles';
    host.appendChild(cv);
    const w = (cv.width = host.clientWidth), h = (cv.height = host.clientHeight);
    const ctx = cv.getContext('2d');
    const glyphs = { hearts: ['♥', '♡'], stars: ['★', '☆'], sparkle: ['✦', '✧'] }[kind] || ['✦', '✧'];
    const colors = ['#648FF5', '#A9C7FF', '#3458B8', '#ffffff'];
    const k = FX_SPEED[speed] || FX_SPEED.slow;
    const ps = Array.from({ length: 16 }, (_, i) => ({
      x: Math.random() * w, y: h + Math.random() * h * 0.6, s: 12 + Math.random() * 12, v: (0.5 + Math.random() * 0.7) * k,
      p: Math.random() * 6, g: glyphs[i % glyphs.length], c: colors[(Math.random() * colors.length) | 0],
    }));
    const start = performance.now(), end = start + ms;
    (function frame(t) {
      if (!cv.isConnected) return;
      ctx.clearRect(0, 0, w, h);
      const fade = Math.min(1, (end - t) / 800); // 마지막 0.8초 동안 서서히 사라짐
      for (const p of ps) {
        p.y -= p.v; p.p += 0.03 * k;
        if (p.y < -30) { p.y = h + 20; p.x = Math.random() * w; }
        ctx.globalAlpha = Math.max(0, fade) * (0.55 + 0.35 * Math.sin(p.p));
        ctx.fillStyle = p.c;
        ctx.font = `${p.s}px sans-serif`;
        ctx.fillText(p.g, p.x + Math.sin(p.p) * 10, p.y);
      }
      if (t < end) requestAnimationFrame(frame); else cv.remove();
    })(start);
  }

  // 배경 파티클 (하트/별/눈)
  function ambient(host, kind) {
    const cv = document.createElement('canvas');
    cv.className = 'particles';
    host.appendChild(cv);
    const ctx = cv.getContext('2d');
    const glyph = { hearts: '♥', stars: '★', snow: '❄' }[kind] || '♥';
    const color = { hearts: '#648FF5', stars: '#A9C7FF', snow: '#ffffff' }[kind] || '#fff';
    let w = 0, h = 0, ps = [];
    function size() {
      w = cv.width = host.clientWidth; h = cv.height = host.clientHeight;
      ps = Array.from({ length: Math.max(12, Math.round((w * h) / 60000)) }, () => ({ x: Math.random() * w, y: Math.random() * h, s: 14 + Math.random() * 22, v: 0.4 + Math.random() * 1.2, p: Math.random() * 6 }));
    }
    size();
    (function frame() {
      if (!cv.isConnected) return;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = color;
      for (const p of ps) {
        p.y += p.v; p.p += 0.02;
        if (p.y > h + 30) { p.y = -30; p.x = Math.random() * w; }
        ctx.globalAlpha = 0.55 + 0.35 * Math.sin(p.p);
        ctx.font = `${p.s}px sans-serif`;
        ctx.fillText(glyph, p.x + Math.sin(p.p) * 14, p.y);
      }
      requestAnimationFrame(frame);
    })();
  }

  // ---------- 모듈 렌더러 ----------
  const R = {};

  R.chat = (host) => {
    const box = document.createElement('div');
    box.className = 'chat';
    host.appendChild(box);
    return {
      event(d, test) {
        const c = state.design.chat;
        const el = document.createElement('div');
        // 닉네임 위치: 말풍선 위(기본) 또는 말풍선 안 / 배지 위치: 말풍선 위에 작게(기본) 또는 닉네임 앞
        const hasBadges = (d.style?.badges || []).length > 0;
        const nickTop = c.nickPos !== 'inside';
        const badgeTop = hasBadges && (nickTop || c.badgePos !== 'inline');
        const top = nickTop || badgeTop;
        el.className = `msg style-${esc(c.style)} ${c.textOutline === false ? 'no-outline' : 'outline'} ${c.shadow ? 'shadow' : ''} ${d.highlight ? 'hl' : ''} ${top ? 'has-top' : ''} ${nickTop ? 'nick-top' : ''} in-${esc(c.animIn)}`;
        el.setAttribute('style', styleVars(d.style));
        const icon = d.style?.icon ? `<span class="icon">${esc(d.style.icon)}</span>` : '';
        const nick = `<span class="nick">${esc(d.nickname)}</span>`;
        const body = `<div class="body ${fxClass(d.style)}">${badgeTop ? '' : badgesHtml(d.style)}${nickTop ? '' : icon + nick}<span class="txt">${esc(d.message)}</span>${testTag(test)}</div>`;
        const head = `<div class="chat-top">${badgeTop ? `<span class="badges-top">${badgesHtml(d.style)}</span>` : ''}${nickTop ? icon + nick : ''}</div>`;
        el.innerHTML = `${c.showProfile ? profileImg(d.profile) : ''}${top ? `<div class="bwrap">${head}${body}</div>` : body}`;
        box.appendChild(el);
        el.classList.toggle('side-right', c.side === 'right');
        while (box.children.length > c.maxMessages) box.firstChild.remove();
        if (c.holdSeconds > 0 && !d.sample) setTimeout(() => { el.className += ` out-${esc(c.animOut)}`; setTimeout(() => el.remove(), 450); }, c.holdSeconds * 1000);
      },
    };
  };

  // 후원·부스트 알림 모양: 카드형(기본) 또는 그림만(배경·테두리 없이). 그림만일 때 그림 둘레를 빛나게 할 수 있다
  function alertLook(el, conf) {
    const img = (conf.alertStyle || 'card') === 'image';
    el.classList.toggle('img-only', img);
    el.classList.toggle('no-text', img && conf.showText === false);
    el.classList.toggle('glow', img && Boolean(conf.glow));
    if (img && conf.glow) {
      el.style.setProperty('--glow', conf.glowColor || '#A9C7FF');
      el.style.setProperty('--glow-size', (Number(conf.glowSize) || 14) + 'px');
    }
  }

  function alertQueue(host, render, secondsOf) {
    const box = document.createElement('div');
    box.className = 'alerts';
    host.appendChild(box);
    const q = [];
    let cur = null;
    function next() {
      if (cur || !q.length) return;
      const item = q.shift();
      const el = document.createElement('div');
      cur = { item, el };
      render(el, item.d, item.test);
      box.appendChild(el);
      if (item.d.sample) return; // 미리보기 예시는 계속 띄워 둔다
      cur.timer = setTimeout(() => { cur.out = true; el.classList.add('out'); setTimeout(() => { el.remove(); cur = null; next(); }, 500); }, secondsOf(item.d) * 1000);
    }
    return {
      push(d, test, mergeWindowMs) {
        // 같은 후원자의 같은 아이템이 표시 중이면 묶어서 수량 증가 (사라지는 중인 알림에는 묶지 않고 새로 띄운다)
        if (mergeWindowMs && cur && !cur.out && cur.item.d.mergeKey === d.mergeKey && Date.now() - cur.item.at < mergeWindowMs) {
          cur.item.d.count += d.count; cur.item.d.gems += d.gems; cur.item.at = Date.now();
          render(cur.el, cur.item.d, cur.item.test);
          return;
        }
        const queued = mergeWindowMs && q.find((x) => x.d.mergeKey === d.mergeKey);
        if (queued) { queued.d.count += d.count; queued.d.gems += d.gems; return; }
        q.push({ d, test, at: Date.now() });
        next();
      },
    };
  }

  // VIP 후원 효과 재생기 (페이지에 하나, 효과는 하나씩 차례로)
  const vipFx = window.VipFx ? window.VipFx.createVipFxPlayer() : null;
  const fxConf = () => state.design.vipFx || {};
  // 단독 후원 주소(/overlay/donation)는 창 전체가 후원 상자이므로, 장식이 들어갈 바깥 여백을 남긴다
  function singleInset() {
    const c = fxConf();
    if (page === 'all' || c.enabled === false) return 0;
    const pct = Number(c.margin ?? 35);
    return Math.round((Math.min(window.innerWidth, window.innerHeight) * pct) / (100 + 2 * pct));
  }
  function playVipFx(host, box, id, key) {
    const c = fxConf();
    if (!vipFx || !id) return;
    vipFx.push({
      key, id, duration: c.effects?.[id]?.duration, density: c.density, size: c.particleSize, speed: c.speed,
      // 장식은 후원 상자(보호 영역) 바깥 여백에만, 알림보다 뒤에 그린다
      layout: () => {
        const pct = Number(c.margin ?? 35) / 100;
        if (page === 'all') {
          const sc = host.getBoundingClientRect().width / (host.offsetWidth || 1);
          return { parent: host.parentElement, before: host, x: host.offsetLeft, y: host.offsetTop, w: host.offsetWidth, h: host.offsetHeight, scale: sc, margin: host.offsetHeight * pct };
        }
        return { parent: host, before: box, x: box.offsetLeft, y: box.offsetTop, w: box.offsetWidth, h: box.offsetHeight, scale: 1, margin: singleInset() };
      },
    }, Number(c.maxQueue) || 3);
  }

  R.donation = (host) => {
    host.classList.add('dn-fit');
    let box = null;
    // 후원 알림은 편집기의 후원 상자 크기에 꽉 맞게 그린다 (글자·그림 크기도 상자 높이에 맞춤)
    const fit = () => {
      if (!box) return;
      const m = singleInset();
      box.style.inset = m ? m + 'px' : '';
      host.style.setProperty('--u', Math.max(1, box.clientHeight / 100) + 'px');
    };
    const queue = alertQueue(host, (el, d, test) => {
      fit();
      el.className = `alert dn ${d.special && !d.vip ? 'special' : ''} ${d.vip ? 'vip' : ''}`;
      alertLook(el, state.design.donation);
      // 이름 · 후원명 · 젬 가격만 (VIP·매니저 배지와 역할 색은 표시하지 않음)
      const gems = d.gemsKnown && d.gems ? `<div class="gemprice">💎 ${d.gems.toLocaleString()} 젬</div>` : '';
      el.innerHTML = `${safeUrl(d.itemImage) ? `<img class="item" referrerpolicy="no-referrer" src="${esc(safeUrl(d.itemImage))}">` : '<div class="emoji">🎁</div>'}
        <div class="big">${esc(d.nickname)}</div>
        <div class="sub">${esc(d.item || '후원')}${d.count > 1 ? ' × ' + d.count : ''}${testTag(test)}</div>${gems}`;
      // 상품 사진을 불러오지 못하면 깨진 그림 대신 선물상자를 보여 준다
      const pic = el.querySelector('img.item');
      if (pic) pic.onerror = () => { const g = document.createElement('div'); g.className = 'emoji'; g.textContent = '🎁'; pic.replaceWith(g); };
      const ds = state.design.donation;
      if (!el.dataset.shown && !d.sample) {
        el.dataset.shown = '1';
        playSound(d.special ? ds.specialSound || ds.sound : ds.sound);
        // VIP 후원이면 알림 주변 장식 효과, 아니면 기존 특별 후원 폭죽
        if (d.vip && d.vipFx) playVipFx(host, box, d.vipFx, d.id);
        else if (d.special) confetti(host);
      }
    }, () => state.design.donation.seconds || 6);
    box = host.querySelector('.alerts');
    fit();
    window.addEventListener('resize', fit);
    return {
      state: () => fit(),
      event: (d, test) => {
        if (d.fxPreview) { // 미리보기: 상자 자리에 장식 효과만 (알림·기록 없음, 가림 방지 규칙 동일)
          fit();
          return playVipFx(host, box, d.fxPreview);
        }
        // 제페토 화면의 선물 연출과 겹치지 않게 조금 늦춰 표시
        const push = () => queue.push({ ...d }, test, state.design.donation.mergeWindowMs);
        if (d.delayMs > 0) setTimeout(push, d.delayMs); else push();
      },
    };
  };

  R.boost = (host) => {
    const queue = alertQueue(host, (el, d, test) => {
      const side = state.design.boost.side;
      el.className = `alert bs ${side === 'left' || side === 'right' ? 'side-' + side : ''}`;
      el.setAttribute('style', styleVars(d.style));
      alertLook(el, state.design.boost);
      el.innerHTML = `${d.image ? `<img class="item" src="${esc(safeUrl(d.image))}">` : '<div class="emoji">🚀</div>'}<div class="big">${esc(d.nickname)}</div><div class="sub">${esc(d.kind)} ${d.count > 1 ? '× ' + d.count : ''}${testTag(test)}</div>`;
      if (!d.sample) playSound(state.design.boost.sound);
    }, () => state.design.boost.seconds || 5);
    return { event: (d, test) => queue.push({ ...d, mergeKey: 'boost|' + d.nickname + '|' + d.kind }, test, 0) };
  };

  function entryList(host, filter) {
    const box = document.createElement('div');
    box.className = 'entry-list';
    host.appendChild(box);
    let pending = [];
    let timer = null;
    function show(items, test) {
      const e = state.design.entry;
      const first = items[0];
      const el = document.createElement('div');
      const side = (first.role === 'boost' && state.design.boost.side) || e.side; // 부스트는 방향을 따로 정할 수 있다
      el.className = `entry role-${esc(first.role)} ${side === 'right' ? 'side-right' : ''} ${fxClass(first.style)}`;
      el.setAttribute('style', styleVars(first.style));
      const text = items.length === 1 ? first.text : `${items.slice(0, 3).map((i) => i.nickname).join(', ')}${items.length > 3 ? ` 외 ${items.length - 3}명` : ''}님이 입장하셨습니다`;
      el.innerHTML = `${items.length === 1 ? profileImg(first.profile) : ''}<span class="bdg">${items.length === 1 ? badgesHtml(first.style) : ''}</span><span class="t">${esc(text)}</span>${testTag(test)}`;
      box.appendChild(el);
      while (box.children.length > 6) box.firstChild.remove();
      if (first.sample) return;
      playSound(first.sound);
      if (['vip', 'manager', 'both'].includes(first.role)) roleBurst(el, first.style?.effect && first.style.effect !== 'none' ? first.style.effect : 'sparkle', (e.seconds || 4) * 1000, e.fxSpeed || 'slow');
      setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 500); }, (e.seconds || 4) * 1000);
    }
    return {
      event(d, test) {
        if (filter && !filter(d)) return;
        // 역할이 있는 시청자는 개별 표시, 일반 시청자는 짧은 시간 안에 여러 명이면 묶어서 표시
        if (d.role !== 'normal' || d.sample) return show([d], test);
        pending.push(d);
        clearTimeout(timer);
        timer = setTimeout(() => { show(pending, test); pending = []; }, state.design.entry.groupWindowMs || 1500);
      },
    };
  }

  R.entry = (host) => entryList(host);

  // VIP / 매니저 전용 오버레이: 해당 역할 시청자의 입장과 채팅을 강조 표시
  function roleSpot(roleName) {
    return (host) => {
      const list = entryList(host);
      return {
        event(d, test) {
          if (d.kind === 'join') list.event({ ...d, role: d.role === 'normal' ? roleName : d.role }, test);
          else list.event({ ...d, role: roleName, text: `${d.nickname}: ${d.message}`, sound: '' }, test);
        },
      };
    };
  }
  R.vip = roleSpot('vip');
  R.manager = roleSpot('manager');

  R.gemGoal = (host) => {
    const box = document.createElement('div');
    box.className = 'gem';
    host.appendChild(box);
    function render(g, test) {
      const d = state.design.gemGoal;
      const pct = g.target > 0 ? Math.min(100, Math.floor((g.current / g.target) * 100)) : 0;
      const reached = g.current >= g.target && g.target > 0;
      box.classList.toggle('reached', reached);
      box.innerHTML = `<div class="row"><span>${esc(d.title)}${testTag(test)}</span><span>${reached ? esc(d.reachedText) : `남은 ${Math.max(0, g.target - g.current).toLocaleString()} 젬`}</span></div>
        <div class="bar"><div class="fill" style="width:${pct}%"></div><div class="pct">${g.current.toLocaleString()} / ${g.target.toLocaleString()} (${pct}%)</div></div>`;
    }
    return {
      state: (s) => render(s.gemGoal, false),
      event(d, test) {
        render(d, test);
        if (d.reached) { confetti(host, 4500); playSound(state.design.donation.specialSound); }
        if (d.preview) setTimeout(() => render(state.gemGoal, false), 6000);
      },
    };
  };

  R.ranking = (host) => {
    const box = document.createElement('div');
    box.className = 'rank';
    host.appendChild(box);
    const label = { chat: '채팅', uniqueChat: '고유 메시지', donationCount: '후원 횟수', donationAmount: '후원 젬', visits: '참여' };
    function render(r, test) {
      if (isPreview && page !== 'all' && !r.top.length) r = { ...r, top: SAMPLE_RANK };
      const size = state.design.ranking.size || 5;
      const roleBadge = (roles) => [roles?.manager && state.design.roles.manager, roles?.vip && state.design.roles.vip].filter(Boolean)
        .map((x) => `<span class="badge" style="background:${esc(x.color)};color:${badgeInk(x.color)}">${esc(x.badge)}</span>`).join('');
      box.innerHTML = `<h3>${esc(state.design.ranking.title)} · ${esc(label[r.criterion] || '')}${testTag(test)}</h3>` +
        (r.top.length ? r.top.slice(0, size).map((x) => `<div class="r top${x.rank}"><span class="n">${x.rank <= 3 ? ['🥇', '🥈', '🥉'][x.rank - 1] : x.rank}</span>${profileImg(x.profile)}<span class="nm">${roleBadge(x.roles)}${esc(x.nickname)}</span><span class="v">${x.value}</span><span class="ch ${x.change > 0 ? 'up' : x.change < 0 ? 'down' : ''}">${x.change > 0 ? '▲' + x.change : x.change < 0 ? '▼' + -x.change : x.change === null ? 'NEW' : ''}</span></div>`).join('')
          : '<div style="opacity:.6">아직 참여 기록이 없습니다</div>');
    }
    return { state: (s) => render(s.ranking, false), event: (d, test) => render(d, test) };
  };

  // 럭키드롭 안내판: 진행 중일 때만 보인다 (단독 주소의 프로그램 미리보기에서는 예시를 보여 준다)
  R.luckyDrop = (host) => {
    const box = document.createElement('div');
    box.className = 'lucky';
    box.hidden = true;
    box.innerHTML = '<div class="info"><div class="mission"></div><div class="meta"></div></div><div class="time"></div>';
    host.appendChild(box);
    const [mission, meta, time] = ['.mission', '.meta', '.time'].map((s) => box.querySelector(s));
    let run = null;
    function tick() {
      if (!run) return;
      const left = run.sample || Math.max(0, Math.ceil((run.endsAt - Date.now()) / 1000));
      time.textContent = run.ended ? '종료' : left >= 60 ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : String(left);
      box.classList.toggle('hurry', !run.ended && left <= 10);
    }
    const iv = setInterval(() => { if (box.isConnected) tick(); else clearInterval(iv); }, 200);
    return {
      state(s) {
        const c = s.luckyDropSettings;
        run = s.luckyDrop || (isPreview && page !== 'all' ? { ...c, mission: c.mission || '미션 예시', sample: c.seconds } : null);
        box.hidden = !run;
        if (!run) return;
        host.style.setProperty('--u', Math.max(0.3, Math.min(host.clientHeight / 100, host.clientWidth / 600)) + 'px');
        mission.textContent = run.ended ? `🎁 ${run.endTitle}` : `🎁 ${run.mission}`;
        meta.textContent = run.ended ? run.endText : [run.gems ? `💎 ${run.gems.toLocaleString()}젬` : '', run.winners ? `${run.winners.toLocaleString()}명 당첨` : '', run.notice].filter(Boolean).join(' · ');
        tick();
      },
    };
  };
  const overlaps = (a, b) => a.offsetLeft < b.offsetLeft + b.offsetWidth && b.offsetLeft < a.offsetLeft + a.offsetWidth && a.offsetTop < b.offsetTop + b.offsetHeight && b.offsetTop < a.offsetTop + a.offsetHeight;

  // ---------- 프로그램 안 미리보기용 예시 ----------
  // 모듈 화면의 미리보기가 비어 있지 않도록 예시를 계속 띄운다. OBS와 통합 오버레이에는 나오지 않는다.
  const SAMPLE_RANK = [['딸기우유', 24], ['별빛토끼', 18], ['구름사탕', 15], ['민트초코', 9], ['하늘고래', 6]]
    .map(([nickname, value], i) => ({ rank: i + 1, nickname, value, roles: {}, change: 0 }));
  function sampleEvents(id) {
    const d = state.design;
    const role = (r) => { const x = d.roles[r]; return { badges: [{ text: x.badge, color: x.color }], nickColor: x.nickColor, border: x.border, effect: x.effect, frame: x.color }; };
    const chat = (nickname, message, r) => ({ sample: true, nickname, message, style: r ? role(r) : {}, highlight: Boolean(r) });
    const entry = (nickname, tpl, r) => ({ sample: true, nickname, role: r || 'normal', style: d.roles[r] ? role(r) : {}, text: String(tpl || '').replace(/\{nick\}/g, nickname).replace(/\{boost\}/g, '부스트') });
    if (id === 'chat') return [chat('딸기우유', '안녕하세요!'), chat('반짝별', '오늘 방송 너무 좋아요', 'vip'), chat('든든곰', '다들 어서오세요~', 'manager'), chat('민트초코', '아바타 예뻐요!!')];
    if (id === 'donation') return [{ sample: true, nickname: '별빛토끼', item: state.sampleGift?.name || '예시 선물', itemImage: state.sampleGift?.image || '', count: 1, gems: 100, gemsKnown: true }];
    if (id === 'boost') return [{ sample: true, nickname: '구름사탕', kind: '부스트', count: 1, style: {} }];
    if (id === 'entry') return [
      entry('딸기우유', d.entry.welcome), entry('반짝별', d.roles.vip.welcome, 'vip'),
      ...(d.boost.showIn !== 'own' ? [entry('구름사탕', d.boost.entryText || '🚀 {nick}님이 {boost}를 보냈어요!', 'boost')] : []),
      ...(d.entry.followEnabled !== false ? [entry('하늘고래', d.entry.followText, 'follow')] : []),
    ];
    if (id === 'vip') return [{ ...entry('반짝별', d.roles.vip.welcome, 'vip'), kind: 'join' }, chat('반짝별', '안녕하세요!', 'vip')];
    if (id === 'manager') return [{ ...entry('든든곰', d.roles.manager.welcome, 'manager'), kind: 'join' }, chat('든든곰', '안녕하세요!', 'manager')];
    return [];
  }
  // 실제(테스트) 알림이 떠 있는 동안에는 예시를 숨기고, 사라지면 다시 보여 준다
  function addSamples(id, host) {
    const list = sampleEvents(id);
    if (!list.length) return;
    const layer = document.createElement('div');
    layer.className = 'single';
    root.insertBefore(layer, host);
    applyVars(layer, state.design, id);
    const inst = R[id](layer);
    for (const e of list) inst.event(e, false);
    const sync = () => {
      layer.style.display = host.style.display;
      layer.style.visibility = host.querySelector('.msg, .alert, .entry') ? 'hidden' : '';
    };
    new MutationObserver(sync).observe(host, { childList: true, subtree: true, attributes: true, attributeFilter: ['style'] });
    sync();
  }

  // ---------- 화면 구성 ----------
  function build() {
    root.innerHTML = '';
    instances = [];
    if (page !== 'all') {
      const id = PATH_TO_MODULE[page];
      if (!id || !R[id]) return;
      const host = document.createElement('div');
      host.className = 'single';
      root.appendChild(host);
      applyVars(host, state.design, id);
      instances.push({ module: id, inst: R[id](host), host });
      if (isPreview) addSamples(id, host);
      return;
    }
    const L = state.layout;
    const scale = Math.min(window.innerWidth / L.width, window.innerHeight / L.height) || 1;
    const stage = document.createElement('div');
    stage.style.cssText = `position:absolute;left:0;top:0;width:${L.width}px;height:${L.height}px;transform:scale(${scale});transform-origin:0 0;`;
    root.appendChild(stage);
    for (const el of L.elements) {
      if (el.hidden) continue;
      const host = document.createElement('div');
      host.className = 'region';
      host.style.cssText = `left:${el.x}px;top:${el.y}px;width:${el.w}px;height:${el.h}px;transform:rotate(${el.rotation || 0}deg);opacity:${el.opacity ?? 1};`;
      stage.appendChild(host);
      if (el.anim && el.anim !== 'none') host.classList.add('anim-' + el.anim.replace(/\W/g, ''));
      if (el.type === 'module') {
        applyVars(host, state.design, el.module);
        if (R[el.module]) instances.push({ module: el.module, inst: R[el.module](host), host });
      } else if (el.type === 'text') {
        host.innerHTML = `<div class="el-text" style="width:100%;height:100%;color:${esc(el.color || '#fff')};font-size:${Number(el.fontSize) || 32}px;font-family:${esc(fontOf(el.font || state.design.font))};font-weight:${el.bold ? 800 : 400};justify-content:${esc(el.align || 'flex-start')};${el.stroke ? 'text-shadow:0 0 4px rgba(0,0,0,.8)' : ''}">${esc(el.text || '')}</div>`;
      } else if (el.type === 'image') {
        const u = safeUrl(el.src);
        if (u) host.innerHTML = `<img class="el-image" src="${esc(u)}">`;
      } else if (el.type === 'particles') {
        ambient(host, el.kind);
      } else if (el.type === 'shape') {
        host.style.background = el.fill || 'rgba(255,255,255,.3)';
        host.style.borderRadius = (el.radius || 0) + 'px';
        if (el.borderWidth) host.style.border = `${el.borderWidth}px solid ${el.borderColor || '#fff'}`;
      }
    }
  }

  function onState(s) {
    state = s;
    const sig = JSON.stringify([s.layout, s.design, s.modules, page === 'all' ? null : 0, isPreview && page === 'donation' ? s.sampleGift : null]);
    if (sig !== layoutSig) { layoutSig = sig; build(); }
    for (const { module, inst, host } of instances) {
      // 부스트를 입장 알림에 함께 표시하는 경우 부스트 전용 영역은 비워 둔다
      const boostInEntry = module === 'boost' && page === 'all' && s.design.boost?.showIn !== 'own' && s.modules.entry?.enabled !== false;
      host.style.display = s.modules[module]?.enabled === false || boostInEntry ? 'none' : '';
      inst.state && inst.state(s);
    }
    // 럭키드롭 안내판이 젬 목표를 덮으면 진행하는 동안 젬 목표를 숨긴다
    const lucky = page === 'all' && s.luckyDrop && s.modules.luckyDrop?.enabled !== false && instances.find((i) => i.module === 'luckyDrop');
    for (const { module, host } of instances) if (module === 'gemGoal') host.style.visibility = lucky && overlaps(host, lucky.host) ? 'hidden' : '';
  }

  function onEvent(m) {
    if (!state) return;
    if (m.module === 'gemGoal' && !m.test) state.gemGoal = { ...state.gemGoal, ...m.data };
    if (m.module === 'ranking' && !m.test) state.ranking = m.data;
    for (const { module, inst } of instances) if (module === m.module && inst.event) {
      try { inst.event(m.data, m.test); } catch (e) { console.error(e); }
    }
  }

  // ---------- 실시간 연결 (자동 재연결) ----------
  const conn = document.getElementById('conn');
  let retry = 0;
  function connect() {
    const ws = new WebSocket(`ws://${location.host}/ws${/preview=1/.test(location.search) ? '?preview=1' : ''}`);
    ws.onopen = () => { retry = 0; conn.classList.add('hidden'); };
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.channel === 'state') onState(m.data);
      else if (m.channel === 'event') onEvent(m);
    };
    ws.onclose = () => {
      if (retry > 2) conn.classList.remove('hidden');
      setTimeout(connect, Math.min(5000, 500 * ++retry));
    };
  }
  window.addEventListener('resize', () => { layoutSig = ''; state && onState(state); });
  connect();
})();

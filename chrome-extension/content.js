// 제페토 페이지 안에서 동작: 수집 규칙(선택자)에 따라 화면에 표시된 채팅/이벤트를 읽는다.
// 로그인 정보, 쿠키, 비밀번호는 읽거나 전송하지 않는다.
(function () {
  if (window.__zlsLoaded) return;
  window.__zlsLoaded = true;

  let rules = null;
  let attached = false;
  let observer = null;
  const processed = new WeakSet();
  const recent = new Map(); // 재렌더링으로 같은 항목이 다시 나타나는 경우 방지

  const send = (m) => chrome.runtime.sendMessage(m).catch(() => {});
  const text = (el) => (el ? (el.innerText || el.textContent || '').trim() : '');

  function q(root, sel) { try { return sel ? root.querySelector(sel) : null; } catch (e) { return null; } }
  function qa(root, sel) { try { return sel ? [...root.querySelectorAll(sel)] : []; } catch (e) { return []; } }

  function pageStatus() {
    let live = false;
    try { live = rules && rules.livePageUrlPattern ? new RegExp(rules.livePageUrlPattern).test(location.href) : false; } catch (e) { /* 무시 */ }
    const loggedIn = rules && rules.loginIndicator ? Boolean(q(document, rules.loginIndicator)) : undefined;
    send({ type: 'page', url: location.href, title: document.title, liveDetected: live, loggedIn, attached });
  }

  function num(s) {
    const m = String(s || '').replace(/,/g, '').match(/\d+/);
    return m ? Number(m[0]) : undefined;
  }

  function extract(feature, item) {
    const r = rules[feature];
    const nickEl = q(item, r.nickname);
    const p = { nickname: text(nickEl) };
    if (feature === 'chat') {
      p.message = text(q(item, r.message));
      const img = q(item, r.profile);
      if (img && img.src && img.src.startsWith('https://')) p.profile = img.src;
      if (r.userIdAttr) p.userId = (nickEl && nickEl.getAttribute(r.userIdAttr)) || item.getAttribute(r.userIdAttr) || undefined;
      if (!p.nickname || !p.message) return null;
      return { eventType: 'CHAT_MESSAGE', payload: p };
    }
    if (feature === 'join') {
      if (r.textPattern) {
        const m = text(item).match(new RegExp(r.textPattern));
        if (!m) return null;
        p.nickname = (m[1] || p.nickname || '').trim();
      }
      return p.nickname ? { eventType: 'VIEWER_JOIN', payload: p } : null;
    }
    if (feature === 'donation') {
      p.item = text(q(item, r.itemName));
      p.count = num(text(q(item, r.amount))) || 1;
      const g = num(text(q(item, r.gems)));
      if (g !== undefined) p.gems = g; // 화면에서 확인되는 경우에만 젬 수량 기록
      const img = q(item, r.profile);
      if (img && img.src && img.src.startsWith('https://')) p.profile = img.src;
      return p.nickname ? { eventType: 'DONATION', payload: p } : null;
    }
    if (feature === 'boost') {
      p.kind = text(q(item, r.kind)) || '부스트';
      p.count = num(text(q(item, r.count))) || 1;
      return p.nickname ? { eventType: 'BOOST', payload: p } : null;
    }
    return null;
  }

  function scan(initial) {
    for (const feature of ['chat', 'join', 'donation', 'boost']) {
      const r = rules && rules[feature];
      if (!r || !r.item) continue;
      const root = (r.container && q(document, r.container)) || document;
      for (const item of qa(root, r.item)) {
        if (processed.has(item)) continue;
        processed.add(item);
        if (initial) continue; // 연결 전에 이미 있던 채팅은 다시 보내지 않음
        const ev = extract(feature, item);
        if (!ev) continue;
        const sig = feature + '|' + JSON.stringify(ev.payload);
        const now = Date.now();
        if (recent.has(sig) && now - recent.get(sig) < 3000) continue;
        recent.set(sig, now);
        if (recent.size > 300) recent.delete(recent.keys().next().value);
        send({ type: 'event', event: { ...ev, timestamp: now, source: 'extension' } });
      }
    }
  }

  function attach(newRules) {
    if (newRules) rules = newRules;
    detach();
    if (!rules || !rules.chat || !rules.chat.item) {
      send({ type: 'attached', ok: false, reason: '채팅 수집 규칙이 아직 설정되지 않았습니다. 프로그램의 [방송 연결 > 수집 규칙]에서 "페이지에서 선택"으로 채팅 항목을 지정하세요.' });
      return;
    }
    const features = {};
    for (const f of ['chat', 'join', 'donation', 'boost']) {
      const r = rules[f];
      features[f] = Boolean(r && r.item && (!r.container || q(document, r.container)));
    }
    if (!features.chat) {
      send({ type: 'attached', ok: false, reason: '현재 페이지에서 채팅 영역을 찾지 못했습니다. 방송 페이지에 입장했는지, 수집 규칙이 최신인지 확인하세요.' });
      return;
    }
    scan(true);
    observer = new MutationObserver(() => {
      if (scan.pending) return;
      scan.pending = true;
      // requestAnimationFrame은 탭이 가려지면 멈추므로 타이머 사용 (OBS 화면으로 전환해도 수집 유지)
      setTimeout(() => { scan.pending = false; scan(false); }, 50);
    });
    observer.observe(document.body, { childList: true, subtree: true });
    attached = true;
    send({ type: 'attached', ok: true, features });
    pageStatus();
  }

  function detach() {
    if (observer) observer.disconnect();
    observer = null;
    attached = false;
  }

  // ---------- 선택자 지정 도우미 ----------
  function cssPath(el, generic) {
    const cls = (e) => [...e.classList].filter((c) => /^[a-zA-Z_][\w-]*$/.test(c) && !/\d{3,}/.test(c)).slice(0, 2);
    const part = (e) => { const c = cls(e); return e.tagName.toLowerCase() + (c.length ? '.' + c.map(CSS.escape).join('.') : ''); };
    if (generic) return part(el); // 같은 종류의 항목 전체와 일치하도록 클래스 기반
    if (el.id && !/\d{3,}/.test(el.id)) return '#' + CSS.escape(el.id);
    const parts = [];
    let e = el;
    while (e && e !== document.body && parts.length < 5) {
      parts.unshift(part(e));
      const sel = parts.join(' > ');
      if (qa(document, sel).length === 1) return sel;
      e = e.parentElement;
    }
    return parts.join(' > ');
  }

  function pick(field) {
    const box = document.createElement('div');
    box.style.cssText = 'position:fixed;pointer-events:none;border:3px solid #ff3d8b;background:rgba(255,61,139,.15);z-index:2147483647;border-radius:4px;transition:all .05s';
    const tip = document.createElement('div');
    tip.textContent = `[Ctrl+S Live Supporter] 지정할 요소를 클릭하세요: ${field}  (Esc: 취소)`;
    tip.style.cssText = 'position:fixed;top:8px;left:50%;transform:translateX(-50%);background:#ff3d8b;color:#fff;padding:6px 12px;border-radius:8px;z-index:2147483647;font:14px sans-serif';
    document.documentElement.append(box, tip);
    let target = null;
    const move = (e) => {
      target = e.target;
      const r = target.getBoundingClientRect();
      Object.assign(box.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
    };
    const done = (result) => {
      document.removeEventListener('mousemove', move, true);
      document.removeEventListener('click', click, true);
      document.removeEventListener('keydown', key, true);
      box.remove(); tip.remove();
      if (result) send({ type: 'pickResult', ...result });
    };
    const click = (e) => {
      e.preventDefault(); e.stopPropagation();
      const generic = !/container$/.test(field);
      done({ field, selector: cssPath(target, generic), sample: text(target).slice(0, 120) });
    };
    const key = (e) => { if (e.key === 'Escape') done(null); };
    document.addEventListener('mousemove', move, true);
    document.addEventListener('click', click, true);
    document.addEventListener('keydown', key, true);
  }

  chrome.runtime.onMessage.addListener((m) => {
    if (m.type === 'rules') { rules = m.rules; pageStatus(); }
    if (m.type === 'attach') attach(m.rules);
    if (m.type === 'detach') detach();
    if (m.type === 'pick') pick(m.field);
    if (m.type === 'status?') pageStatus();
  });

  // SPA 페이지 이동 감지
  let lastUrl = location.href;
  setInterval(() => {
    if (location.href !== lastUrl) { lastUrl = location.href; if (attached) { detach(); send({ type: 'attached', ok: false, reason: '방송 페이지에서 벗어났습니다. 다시 방송에 입장한 뒤 [현재 방송 연결]을 누르세요.' }); } }
    pageStatus();
  }, 3000);
  pageStatus();
})();

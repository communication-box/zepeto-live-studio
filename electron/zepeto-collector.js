// 제페토 라이브 웹페이지(web.zepeto.me/live/방송번호)에서 채팅·후원·부스트·팔로우를 읽는 수집기.
// 화면에 표시된 내용만 읽으며, 로그인 정보나 쿠키는 다루지 않는다.
// 선택자와 문구 패턴은 수집 규칙(rules.zepetoWeb)으로 받아서 원격으로 고칠 수 있다.
// 브라우저 환경(window, document)만 사용하므로 프로그램 안의 창과 테스트 페이지 모두에서 동작한다.
(function (root) {
  function createZepetoCollector({ emit, status, rules }) {
    let R = rules;
    let observer = null;
    let timer = null;
    let lastIndex = -1;
    let castId = null;
    let attached = false;
    let lastUrl = '';
    // 입장 알림은 채팅 목록이 아니라 목록 아래에 잠깐 뜨는 배너로 표시된다 (2026-12-20 확인)
    const seenBanner = new WeakMap(); // 배너 요소 → 마지막으로 읽은 문구
    const recentJoin = new Map(); // 닉네임 → 마지막 수집 시각 (같은 배너가 다시 그려질 때 중복 방지)

    const q = (el, sel) => { try { return sel ? el.querySelector(sel) : null; } catch (e) { return null; } };
    const qa = (el, sel) => { try { return sel ? [...el.querySelectorAll(sel)] : []; } catch (e) { return []; } };
    const txt = (el) => (el ? (el.innerText || el.textContent || '').replace(/\u00a0/g, ' ').trim() : '');
    const re = (s) => { try { return s ? new RegExp(s) : null; } catch (e) { return null; } };

    function liveId() {
      const m = location.pathname.match(re(R.livePath) || /\/live\/(\d+)/);
      return m ? m[1] : null;
    }

    function userIdFrom(img) {
      const src = img && img.getAttribute('src');
      const m = src && src.match(re(R.userIdFromImage) || /\/users\/([0-9a-f]{12,})\//i);
      return m ? m[1] : undefined;
    }

    function profileFrom(img) {
      const src = img && img.getAttribute('src');
      return src && /^https:\/\//.test(src) ? src : undefined;
    }

    // 한 줄(행)을 이벤트로 변환
    function parse(row) {
      const chatRoot = q(row, R.chatRow);
      if (chatRoot) {
        const nickname = txt(q(chatRoot, R.chatNickname));
        const message = txt(q(chatRoot, R.chatMessage));
        if (!nickname || !message) return null;
        const img = q(chatRoot, R.profileImage);
        const badges = qa(chatRoot, R.chatBadge).map(txt);
        const level = txt(q(chatRoot, R.chatLevel));
        return {
          eventType: 'CHAT_MESSAGE',
          payload: {
            nickname, message, userId: userIdFrom(img), profile: profileFrom(img),
            zepetoManager: badges.some((b) => b === (R.managerBadgeText || '매니저')),
            isStreamer: badges.some((b) => b === (R.streamerBadgeText || '스트리머')), // 스트리머 본인이 쓴 채팅
            fanLevel: /^\d+$/.test(level) ? Number(level) : undefined,
          },
        };
      }
      const sysRoot = q(row, R.systemRow);
      if (!sysRoot) return null;
      const text = txt(q(sysRoot, R.systemText) || sysRoot);
      const img = q(sysRoot, R.profileImage);
      const base = { userId: userIdFrom(img), profile: profileFrom(img) };
      let m;
      if ((m = text.match(re(R.giftPattern)))) {
        // 상품 사진: 문구 안의 그림을 먼저 쓴다. 문구 밖에는 프로필이 있고, 기본 프로필은 상품 사진과 같은 주소를 쓴다
        const body = q(sysRoot, R.systemText);
        const icon = q(body || sysRoot, R.giftIcon) || (body && q(body, 'img:not([src*="/users/"])'));
        return { eventType: 'DONATION', payload: { ...base, nickname: m[1].trim(), item: m[2].trim(), count: 1, itemImage: profileFrom(icon) } };
      }
      if ((m = text.match(re(R.boostPattern)))) {
        // "○○님이 2번째 부스트를 보냈어요": 같은 시청자가 이 방송에서 보낸 몇 번째 부스트인지
        const nth = Number(m[2]) || 1;
        return { eventType: 'BOOST', payload: { ...base, nickname: m[1].trim(), kind: nth > 1 ? `${nth}번째 부스트` : '부스트', nth, count: 1 } };
      }
      if ((m = text.match(re(R.followPattern)))) return { eventType: 'FOLLOW', payload: { ...base, nickname: m[1].trim() } };
      if ((m = text.match(re(R.joinPattern)))) return { eventType: 'VIEWER_JOIN', payload: { ...base, nickname: m[1].trim() } };
      return null;
    }

    function banners() {
      return qa(document, R.enterMessage || '.enter-message-dummy');
    }

    // initial: 연결 시점에 이미 떠 있는 배너는 보내지 않고 기억만 한다
    function scanJoins(initial) {
      const pat = re(R.joinPattern) || /^(.+?)\s*님이 (?:입장|들어왔)/;
      for (const b of banners()) {
        const t = txt(q(b, R.systemText) || b).split('\n')[0].trim();
        if (!t || seenBanner.get(b) === t) continue;
        seenBanner.set(b, t);
        if (initial) continue;
        const m = t.match(pat);
        if (!m) continue;
        const nickname = m[1].trim();
        const now = Date.now();
        if (now - (recentJoin.get(nickname) || 0) < 5000) continue;
        recentJoin.set(nickname, now);
        const days = t.match(/\((\d+)일째\)/);
        const img = q(b, R.profileImage);
        emit({
          eventType: 'VIEWER_JOIN',
          payload: { nickname, userId: userIdFrom(img), profile: profileFrom(img), visitDays: days ? Number(days[1]) : undefined },
          eventId: `zw-${castId}-join-${nickname}-${now}`, timestamp: now, source: 'zepeto-web',
        });
      }
    }

    function rows() {
      return qa(document, R.rowItem).map((el) => ({ el, i: Number(el.getAttribute(R.rowIndexAttr || 'data-index')) })).filter((r) => Number.isFinite(r.i));
    }

    function scan(initial) {
      const list = rows();
      if (!list.length) return;
      const max = Math.max(...list.map((r) => r.i));
      // 목록이 새로 시작된 경우(재연결 등) 기준을 다시 잡는다
      if (max < lastIndex - 50) lastIndex = -1;
      if (initial || lastIndex < 0) { lastIndex = max; return; } // 연결 전 채팅은 보내지 않음
      for (const r of list.sort((a, b) => a.i - b.i)) {
        if (r.i <= lastIndex) continue;
        const ev = parse(r.el);
        // 아직 내용이 그려지지 않은 행이면 다음 검사에서 다시 본다
        if (!ev && !txt(r.el)) break;
        lastIndex = r.i;
        if (ev) emit({ ...ev, eventId: `zw-${castId}-${r.i}`, timestamp: Date.now(), source: 'zepeto-web' });
      }
    }

    function attach() {
      castId = liveId();
      if (!castId) return;
      detach();
      lastIndex = -1;
      const waitList = () => {
        if (!attached) return;
        if (rows().length) { scan(true); scanJoins(true); status({ type: 'attached', castId, title: document.title }); return; }
        setTimeout(waitList, 1000);
      };
      attached = true;
      observer = new MutationObserver(() => {
        if (timer) return;
        // requestAnimationFrame은 창이 가려지면 멈추므로 타이머 사용
        timer = setTimeout(() => { timer = null; scan(false); scanJoins(false); }, 80);
      });
      observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
      status({ type: 'waiting', castId, title: document.title });
      waitList();
    }

    function detach() {
      if (observer) observer.disconnect();
      observer = null;
      attached = false;
    }

    // 주소 변화 감시 (사이트 안에서 페이지를 옮겨도 감지)
    function tick() {
      if (location.href === lastUrl) {
        if (attached && !rows().length && document.readyState === 'complete') status({ type: 'waiting', castId, title: document.title });
        return;
      }
      lastUrl = location.href;
      const id = liveId();
      if (id && id !== castId) attach();
      else if (!id && attached) { detach(); castId = null; status({ type: 'left', url: location.href }); }
      else if (!id) status({ type: 'page', url: location.href, title: document.title });
    }

    const interval = setInterval(tick, 1000);
    // 10초마다 현재 채팅 목록의 마지막 번호를 알린다 (채팅이 멈췄는지 프로그램이 판단해 창을 새로고침)
    const beat = setInterval(() => {
      if (!attached) return;
      const list = rows();
      status({ type: 'heartbeat', castId, maxIndex: list.length ? Math.max(...list.map((r) => r.i)) : -1 });
    }, 10000);
    tick();
    return {
      setRules(r) { R = r; },
      stop() { detach(); clearInterval(interval); clearInterval(beat); },
      _scan: scan,
      _parse: parse,
      _scanJoins: scanJoins,
    };
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { createZepetoCollector };
  else root.createZepetoCollector = createZepetoCollector;
})(typeof window !== 'undefined' ? window : globalThis);

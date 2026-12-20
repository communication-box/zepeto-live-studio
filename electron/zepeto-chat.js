// 프로그램 안의 제페토 라이브 창에서 채팅을 보낸다 (자동 채팅용).
// 스트리머가 그 창에서 제페토에 로그인해 두어야 한다. 로그인 정보는 창의 저장 공간(persist:zepeto)에만 남고,
// 프로그램은 비밀번호나 쿠키를 읽지 않는다.
// 페이지의 스크립트와 섞이지 않도록 분리된 공간(isolated world)에서 화면(DOM)만 다룬다.
// 채팅 입력창·전송 버튼 선택자는 수집 규칙(zepetoWeb.chatInput / chatSend)으로 고칠 수 있고,
// 규칙이 없으면 입력창 안내 문구(예: "채팅을 입력하세요")로 찾는다.

const WORLD = 1717; // 이 기능 전용 isolated world 번호
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// 페이지 안에서 실행할 공통 함수 (문자열로 주입)
const HELPERS = `
  const R = __RULES__;
  const vis = (el) => { if (!el) return false; const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
  const all = (sel) => { try { return [...document.querySelectorAll(sel)].filter(vis); } catch (e) { return []; } };
  const label = (el) => ((el.getAttribute('placeholder') || '') + ' ' + (el.getAttribute('aria-label') || '') + ' ' + (el.getAttribute('data-placeholder') || '')).trim();
  function findInput() {
    const marked = document.querySelector('[data-zls-chat-input]');
    if (marked && vis(marked)) return marked;
    let el = R.chatInput ? all(R.chatInput)[0] : null;
    if (!el) {
      const cands = all('textarea, input[type="text"], input:not([type]), [contenteditable="true"], [contenteditable=""]')
        .filter((x) => x.type !== 'search' && !/검색|search/i.test(label(x)));
      el = cands.find((x) => /채팅|메시지|대화|댓글|message|chat/i.test(label(x))) || null;
    }
    if (el) el.setAttribute('data-zls-chat-input', '1');
    return el;
  }
  const valueOf = (el) => (el.isContentEditable ? el.innerText : el.value || '').trim();
  const disabled = (el) => Boolean(el.disabled || el.readOnly || el.getAttribute('aria-disabled') === 'true' || el.getAttribute('contenteditable') === 'false');
  // 로그인 전 화면: 위쪽에 로그인 버튼(Header__Login)이 있고, 입력창 안내 문구가 "로그인 후 채팅이 가능합니다"
  const needsLogin = (el) => /로그인/.test(label(el));
  function loginPrompt() {
    return Boolean(document.querySelector('[class*="Header__Login"]'))
      || all('button, a').some((b) => /^(로그인|로그인하기|log ?in|sign ?in)$/i.test((b.innerText || '').trim()))
      || /로그인(이|을)? ?(후|하면|해야|하고)/.test((document.body.innerText || '').slice(0, 20000));
  }
`;

function script(rules, body) {
  return `(() => { ${HELPERS.replace('__RULES__', JSON.stringify(rules || {}))} ${body} })()`;
}

async function run(wc, rules, body) {
  return (await wc.executeJavaScriptInIsolatedWorld(WORLD, [{ code: script(rules, body) }])) || {};
}

// 로그인·입력창 상태 확인
async function probe(wc, rules) {
  return run(wc, rules, `
    const el = findInput();
    if (!el) return { inputFound: false, loggedIn: loginPrompt() ? false : null, placeholder: '' };
    const loggedOut = needsLogin(el) || loginPrompt();
    return { inputFound: true, loggedIn: !loggedOut, disabled: disabled(el), placeholder: label(el).slice(0, 80) };
  `);
}

/**
 * 채팅 한 줄을 보낸다.
 * @returns {Promise<{ok: boolean, reason?: string, fatal?: boolean}>} fatal이면 자동 채팅을 멈춘다 (로그인 필요 등)
 */
async function sendChat(wc, rules, text) {
  if (!wc || wc.isDestroyed()) return { ok: false, reason: '제페토 창이 열려 있지 않습니다', fatal: true };
  text = String(text || '').trim();
  if (!text) return { ok: false, reason: '보낼 내용이 없습니다' };

  // 1) 입력창을 찾아 글자를 넣는다
  const put = await run(wc, rules, `
    const el = findInput();
    if (!el) return { error: loginPrompt() ? 'login' : 'noInput' };
    if (needsLogin(el) || loginPrompt()) return { error: 'login' };
    if (disabled(el)) return { error: loginPrompt() ? 'login' : 'disabled' };
    if (valueOf(el)) return { error: 'busy' };
    const text = ${JSON.stringify(text)};
    el.focus();
    if (el.isContentEditable) {
      document.getSelection().selectAllChildren(el);
      document.execCommand('insertText', false, text);
    } else {
      el.select && el.select();
      const ok = document.execCommand('insertText', false, text);
      if (!ok || el.value !== text) {
        // React 등이 값 변경을 알아채도록 원래 setter로 넣고 input 이벤트를 보낸다
        const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, text);
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }
    return { value: valueOf(el) };
  `);
  if (put.error === 'login') return { ok: false, reason: '제페토에 로그인되어 있지 않습니다. 제페토 창에서 스트리머 계정으로 로그인하세요.', fatal: true };
  if (put.error === 'noInput') return { ok: false, reason: '제페토 창에서 채팅 입력창을 찾지 못했습니다. 로그인 상태와 방송 화면을 확인하세요.', fatal: true };
  if (put.error === 'disabled') return { ok: false, reason: '채팅 입력창이 잠겨 있습니다 (채팅 금지 또는 로그인 필요).', fatal: true };
  if (put.error === 'busy') return { ok: false, reason: '제페토 창의 입력창에 이미 다른 글자가 있어 보내지 않았습니다.' };
  if (put.value !== text) return { ok: false, reason: '입력창에 글자를 넣지 못했습니다.' };

  // 2) 실제 키보드처럼 Enter를 보낸다
  wc.sendInputEvent({ type: 'keyDown', keyCode: 'Enter' });
  wc.sendInputEvent({ type: 'char', keyCode: '\r' });
  wc.sendInputEvent({ type: 'keyUp', keyCode: 'Enter' });
  await wait(500);

  // 3) 입력창이 비었으면 보낸 것. 아니면 전송 버튼을 눌러 본다
  const after = await run(wc, rules, `
    const el = findInput();
    if (!el || !valueOf(el)) return { sent: true };
    let btn = R.chatSend ? all(R.chatSend)[0] : null;
    if (!btn) {
      let box = el.parentElement;
      for (let i = 0; i < 4 && box && !btn; i++, box = box.parentElement) {
        const bs = [...box.querySelectorAll('button, [role="button"]')].filter(vis);
        btn = bs.find((b) => /전송|보내기|send/i.test((b.innerText || '') + ' ' + (b.getAttribute('aria-label') || ''))) || (bs.length && bs.length <= 3 ? bs[bs.length - 1] : null);
      }
    }
    if (!btn || btn.disabled) return { sent: false, button: false };
    btn.click();
    return { sent: false, button: true };
  `);
  if (after.sent) return { ok: true };
  if (after.button) {
    await wait(500);
    const last = await run(wc, rules, `const el = findInput(); return { sent: !el || !valueOf(el) };`);
    if (last.sent) return { ok: true };
  }
  // 보내지 못한 글자가 남아 있으면 지워서 다음 메시지와 섞이지 않게 한다
  await run(wc, rules, `
    const el = findInput();
    if (el && valueOf(el) === ${JSON.stringify(text)}) {
      el.focus();
      if (el.isContentEditable) { document.getSelection().selectAllChildren(el); document.execCommand('delete'); }
      else { el.select && el.select(); if (!document.execCommand('delete')) { const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ''); el.dispatchEvent(new Event('input', { bubbles: true })); } }
    }
    return 0;
  `);
  return { ok: false, reason: '전송을 확인하지 못했습니다. 제페토 창에서 직접 채팅이 되는지 확인하세요.' };
}

module.exports = { sendChat, probe };

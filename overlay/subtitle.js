// 번역 자막 페이지 (OBS 브라우저 소스). 투명 배경에 자막만 그린다.
(function () {
  const page = decodeURIComponent(location.pathname.split('/')[2] || 'all');
  const preview = /[?&]preview=1/.test(location.search);
  const box = document.getElementById('box');
  // 언어별 Windows 기본 글꼴. 한자는 나라마다 모양이 달라 언어에 맞는 글꼴을 먼저 쓴다
  const FONTS = {
    ja: '"Yu Gothic UI","Meiryo","Noto Sans JP","Noto Sans CJK JP"', 'zh-CN': '"Microsoft YaHei UI","Microsoft YaHei","Noto Sans SC","Noto Sans CJK SC"',
    'zh-TW': '"Microsoft JhengHei UI","Microsoft JhengHei","Noto Sans TC","Noto Sans CJK TC"', th: '"Leelawadee UI","Tahoma","Noto Sans Thai"', src: 'Pretendard,"Malgun Gothic"',
  };
  const SAMPLE = { ja: '今日の配信に来てくれてありがとう！', 'zh-CN': '感谢大家来到今天的直播间！', en: "Thanks for joining today's stream!", 'zh-TW': '謝謝大家來看今天的直播！', id: 'Makasih sudah mampir ke live hari ini!', es: '¡Gracias por acompañarme en el directo de hoy!', th: 'ขอบคุณที่แวะมาดูไลฟ์วันนี้!' };
  let cfg = null, blocks = [], live = '', liveFinal = false, liveTimer = null;

  const rgba = (hex, a) => `rgba(${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)},${a})`;

  function row(text, lang) {
    const el = document.createElement('div');
    const own = lang === 'src' ? {} : cfg.langs.find((l) => l.code === lang)?.own || {};
    const s = cfg.page === 'all' ? { ...cfg.style, ...own } : cfg.style;
    el.className = lang === 'src' ? 'row src' : 'row';
    if (lang !== 'src') el.lang = lang;
    el.textContent = text;
    el.style.fontFamily = [s.font, FONTS[lang], 'Pretendard', '"Segoe UI"', 'sans-serif'].filter(Boolean).join(',');
    el.style.fontSize = (lang === 'src' ? s.fontSize * 0.7 : s.fontSize) + 'px';
    el.style.fontWeight = s.weight;
    el.style.color = s.color;
    // 외곽선은 여러 방향의 그림자로 그린다 (예전 OBS에서도 글자가 가늘어지지 않는다)
    const sh = [];
    for (let r = s.outlineWidth; r > 0; r -= 2) for (let i = 0; i < 24; i++) sh.push(`${(Math.cos((i * Math.PI) / 12) * r).toFixed(2)}px ${(Math.sin((i * Math.PI) / 12) * r).toFixed(2)}px 0 ${s.outlineColor}`);
    if (s.shadow) sh.push(`0 ${s.outlineWidth + 2}px ${s.outlineWidth + 4}px rgba(0,0,0,.65)`);
    el.style.textShadow = sh.join(',');
    return el;
  }

  function draw() {
    if (!cfg) return;
    const s = cfg.style;
    box.dataset.pos = s.position;
    box.dataset.align = s.align;
    box.textContent = '';
    let list = blocks;
    if (preview && !blocks.length && !live) list = [{ id: 0, source: '오늘 방송에 와주셔서 감사합니다!', text: SAMPLE }];
    const add = (cls, rows) => {
      if (!rows.length) return;
      const b = document.createElement('div');
      b.className = 'block ' + cls;
      if (s.bgOpacity > 0) b.style.background = rgba(s.bgColor, s.bgOpacity);
      b.append(...rows);
      box.append(b);
    };
    for (const b of list) {
      const rows = cfg.langs.filter((l) => b.text[l.code]).map((l) => row(b.text[l.code], l.code));
      if (rows.length && s.showOriginal) rows.unshift(row(b.source, 'src'));
      add((b.fresh && s.fade ? 'fade ' : '') + (b.out ? 'out' : ''), rows);
    }
    if (live && s.showOriginal && s.interim && cfg.langs.length) add('live', [row(live, 'src')]);
    for (const b of blocks) b.fresh = false;
    // 프로그램 안 미리보기는 칸이 작으므로 전체가 보이게 줄인다 (방송 화면은 정한 크기 그대로)
    if (preview) {
      box.style.zoom = 1;
      for (let z = 1; z > 0.2; z -= 0.05) { box.style.zoom = z; if ([...box.children].reduce((h, c) => h + c.offsetHeight + 16, 48) * z <= innerHeight) break; }
    }
  }

  function remove(b) {
    if (cfg.style.fade && !b.out) { b.out = true; draw(); b.timer = setTimeout(() => remove(b), 300); return; }
    clearTimeout(b.timer);
    blocks = blocks.filter((x) => x !== b);
    draw();
  }
  function arm(b) { clearTimeout(b.timer); b.out = false; if (cfg.style.autoClear) b.timer = setTimeout(() => remove(b), cfg.style.durationSec * 1000); }

  function onLine(m) {
    let b = blocks.find((x) => x.id === m.id);
    if (!b) {
      // 늦게 도착한 이전 문장은 최신 자막을 밀어내지 않는다
      b = { id: m.id, source: m.source, text: {}, fresh: true };
      blocks = [...blocks, b].sort((x, y) => x.id - y.id);
      while (blocks.length > cfg.style.lines) clearTimeout(blocks.shift().timer);
      if (!blocks.includes(b)) return;
    }
    b.text[m.lang] = m.text;
    if (liveFinal) live = '';
    arm(b);
    draw();
  }

  function connect() {
    const ws = new WebSocket(`ws://${location.host}/subtitle-ws?page=${encodeURIComponent(page)}`);
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.type === 'config') { cfg = m; while (blocks.length > cfg.style.lines) clearTimeout(blocks.shift().timer); blocks.forEach(arm); draw(); }
      if (!cfg) return;
      if (m.type === 'line') onLine(m);
      if (m.type === 'source') { live = m.text; liveFinal = m.final; clearTimeout(liveTimer); liveTimer = setTimeout(() => { live = ''; draw(); }, 8000); draw(); }
      if (m.type === 'clear') { blocks.forEach((b) => clearTimeout(b.timer)); blocks = []; live = ''; draw(); }
    };
    ws.onclose = () => setTimeout(connect, 1500); // 방송 화면에는 연결 안내를 띄우지 않는다
  }
  connect();
})();

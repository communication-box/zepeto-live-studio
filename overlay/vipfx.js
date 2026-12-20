// VIP 후원 효과 15종 — 후원 알림 "주변" 장식 (캔버스로 직접 그림, 외부 리소스 없음)
//
// 원칙
// - 후원 알림 상자 전체가 보호 영역(Safe Zone)이다. 장식은 상자 바깥 여백에만 그린다.
//   (그리기 전에 보호 영역을 잘라내므로 어떤 입자·빛도 상자 안에 찍히지 않는다)
// - 장식 캔버스는 후원 알림보다 뒤에 놓인다 (배경 → 장식 → 알림 프레임 → 알림 내용).
// - 입자는 작게, 개수·반짝임·움직임으로 화려함을 낸다. 큰 오브젝트·플래시·화면 전체 효과는 쓰지 않는다.
// - 상자 쪽으로 향하는 입자는 보호 영역에 닿기 전에 방향을 바꾼다.
(function (root) {
  const TAU = Math.PI * 2;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (a) => a[(Math.random() * a.length) | 0];
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));

  // ---------- 작은 입자 모양 ----------
  const SHAPE = {
    dot(c, r) { c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill(); },
    glow(c, r, col) {
      const g = c.createRadialGradient(0, 0, 0, 0, 0, r * 2.2);
      g.addColorStop(0, col); g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g; c.beginPath(); c.arc(0, 0, r * 2.2, 0, TAU); c.fill();
    },
    star(c, r) { // 4갈래 반짝임
      c.beginPath();
      for (let i = 0; i < 8; i++) { const rr = i % 2 ? r * 0.32 : r; const a = (i / 8) * TAU - Math.PI / 2; c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
      c.closePath(); c.fill();
    },
    star5(c, r) {
      c.beginPath();
      for (let i = 0; i < 10; i++) { const rr = i % 2 ? r * 0.45 : r; const a = (i / 10) * TAU - Math.PI / 2; c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
      c.closePath(); c.fill();
    },
    heart(c, r) {
      c.beginPath(); c.moveTo(0, r * 0.9);
      c.bezierCurveTo(-r * 1.6, -r * 0.2, -r * 0.7, -r * 1.3, 0, -r * 0.45);
      c.bezierCurveTo(r * 0.7, -r * 1.3, r * 1.6, -r * 0.2, 0, r * 0.9); c.fill();
    },
    petal(c, r) { c.beginPath(); c.ellipse(0, 0, r * 0.55, r, 0, 0, TAU); c.fill(); c.globalAlpha *= 0.5; c.fillStyle = '#fff'; c.beginPath(); c.ellipse(-r * 0.15, -r * 0.3, r * 0.15, r * 0.35, 0, 0, TAU); c.fill(); },
    leaf(c, r) {
      c.beginPath(); c.moveTo(0, -r); c.quadraticCurveTo(r * 0.8, 0, 0, r); c.quadraticCurveTo(-r * 0.8, 0, 0, -r); c.fill();
      c.globalAlpha *= 0.6; c.strokeStyle = '#E8FFF3'; c.lineWidth = Math.max(0.6, r * 0.08); c.beginPath(); c.moveTo(0, -r * 0.8); c.lineTo(0, r * 0.8); c.stroke();
    },
    flake(c, r, col) {
      c.strokeStyle = col; c.lineWidth = Math.max(0.8, r * 0.16); c.lineCap = 'round';
      for (let i = 0; i < 6; i++) { c.rotate(TAU / 6); c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -r); c.moveTo(0, -r * 0.55); c.lineTo(r * 0.25, -r * 0.75); c.moveTo(0, -r * 0.55); c.lineTo(-r * 0.25, -r * 0.75); c.stroke(); }
    },
    bubble(c, r, col) {
      c.strokeStyle = col; c.lineWidth = Math.max(0.8, r * 0.14); c.fillStyle = 'rgba(160,240,235,.12)';
      c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill(); c.stroke();
      c.fillStyle = 'rgba(255,255,255,.85)'; c.beginPath(); c.arc(-r * 0.35, -r * 0.35, r * 0.22, 0, TAU); c.fill();
    },
    ember(c, r) { c.beginPath(); c.ellipse(0, 0, r * 0.45, r, 0, 0, TAU); c.fill(); c.globalAlpha *= 0.6; c.fillStyle = '#FFF2B0'; c.beginPath(); c.ellipse(0, r * 0.2, r * 0.2, r * 0.45, 0, 0, TAU); c.fill(); },
    coin(c, r, col, p) {
      c.scale(0.25 + 0.75 * Math.abs(Math.cos(p.spin)), 1);
      c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill();
      c.fillStyle = '#FFE9A3'; c.beginPath(); c.arc(0, 0, r * 0.58, 0, TAU); c.fill();
    },
    gem(c, r) {
      c.beginPath(); c.moveTo(0, -r); c.lineTo(r * 0.75, -r * 0.2); c.lineTo(0, r); c.lineTo(-r * 0.75, -r * 0.2); c.closePath(); c.fill();
      c.globalAlpha *= 0.7; c.fillStyle = '#fff'; c.beginPath(); c.moveTo(0, -r); c.lineTo(r * 0.3, -r * 0.2); c.lineTo(-r * 0.3, -r * 0.2); c.closePath(); c.fill();
    },
    shard(c, r) { c.beginPath(); c.moveTo(0, -r); c.lineTo(r * 0.45, r * 0.2); c.lineTo(-r * 0.1, r); c.lineTo(-r * 0.5, 0); c.closePath(); c.fill(); },
    ring(c, r, col) { c.strokeStyle = col; c.lineWidth = Math.max(0.8, r * 0.18); c.beginPath(); c.arc(0, 0, r, 0, TAU); c.stroke(); },
    cloud(c, r) { for (const [x, y, k] of [[-0.6, 0.15, 0.55], [0, -0.15, 0.75], [0.6, 0.15, 0.55], [0, 0.25, 0.6]]) { c.beginPath(); c.arc(x * r, y * r, r * k, 0, TAU); c.fill(); } },
    feather(c, r) {
      c.beginPath(); c.moveTo(0, -r); c.quadraticCurveTo(r * 0.55, -r * 0.1, 0, r); c.quadraticCurveTo(-r * 0.4, -r * 0.1, 0, -r); c.fill();
      c.globalAlpha *= 0.6; c.strokeStyle = '#E9D9A6'; c.lineWidth = Math.max(0.6, r * 0.07); c.beginPath(); c.moveTo(0, -r); c.lineTo(0, r * 1.15); c.stroke();
    },
    butterfly(c, r, col, p) {
      const flap = 0.25 + 0.75 * Math.abs(Math.sin(p.age * 22 + p.ph));
      for (const s of [-1, 1]) {
        c.save(); c.scale(s * flap, 1);
        c.beginPath(); c.ellipse(r * 0.55, -r * 0.35, r * 0.6, r * 0.45, -0.5, 0, TAU); c.fill();
        c.beginPath(); c.ellipse(r * 0.4, r * 0.35, r * 0.38, r * 0.3, 0.5, 0, TAU); c.fill();
        c.restore();
      }
      c.fillStyle = '#3B3F6B'; c.beginPath(); c.ellipse(0, 0, r * 0.08, r * 0.42, 0, 0, TAU); c.fill();
    },
  };

  // ---------- 15종 설정 ----------
  // spawn: 입자가 생기는 곳 (edge: 테두리 전체, sides: 좌우, corners: 모서리, topbottom: 위·아래)
  // motion: outward(바깥으로 톡), rise(위로 떠오름), fall(아래로 흩날림), orbit(테두리를 따라 흐름), drift(천천히 바깥으로)
  // trail: 테두리 바깥을 따라 흐르는 얇은 빛 / glint: 모서리 반짝임 / streak: 바깥 여백을 지나가는 별똥별
  const FX = {
    bluePop: { colors: ['#4C8DFF', '#7FB0FF', '#A9C7FF', '#ffffff'], shapes: [['star', 3], ['dot', 2], ['glow', 1]], spawn: 'edge', motion: 'outward', size: [2.2, 5], rate: 34, life: [0.7, 1.3], speed: 46, trail: '#7FB0FF', glint: '#CFE0FF' },
    roseBloom: { colors: ['#FF6FA8', '#FF9CC2', '#F0417F', '#FFD0E2'], shapes: [['petal', 5], ['heart', 2], ['star', 1]], spawn: 'sides', motion: 'fall', size: [3.5, 6.5], rate: 26, life: [1.2, 2.2], speed: 34, spinv: 3, glint: '#FFD6E6' },
    goldenTreasure: { colors: ['#F7C948', '#FFD96A', '#F2B53A', '#FFF3C4'], shapes: [['dot', 4], ['star', 3], ['coin', 2], ['gem', 1]], spawn: 'corners', motion: 'outward', size: [2, 5], rate: 32, life: [0.8, 1.5], speed: 40, gemColors: ['#5AD1FF', '#FF5A8A', '#7CF0A8'], glint: '#FFF1B8' },
    galaxyPortal: { colors: ['#C4B5FD', '#8B5CF6', '#F0ABFC', '#ffffff'], shapes: [['dot', 4], ['star', 2], ['glow', 1]], spawn: 'edge', motion: 'orbit', size: [1.6, 3.6], rate: 40, life: [1.2, 2.2], speed: 52, trail: '#A78BFA', streak: '#E9D5FF' },
    emeraldGarden: { colors: ['#22B07D', '#34C77B', '#6EE7B7', '#1F9D6B'], shapes: [['leaf', 5], ['dot', 1], ['star', 1]], spawn: 'sides', motion: 'fall', size: [3.5, 6.5], rate: 24, life: [1.4, 2.4], speed: 30, spinv: 2.4, glint: '#B9F6CA' },
    phoenixFlare: { colors: ['#FF8A3D', '#F0533A', '#FFD36E', '#FF5E3A'], shapes: [['ember', 5], ['dot', 2], ['glow', 1]], spawn: 'sides', motion: 'rise', size: [2, 4.5], rate: 38, life: [0.8, 1.5], speed: 58, flicker: true, glint: '#FFD9A0' },
    prismRainbow: { colors: ['#ff6b6b', '#ffa94d', '#ffd93d', '#6bcb77', '#4d96ff', '#9b5de5'], shapes: [['shard', 3], ['star', 2], ['dot', 1]], spawn: 'edge', motion: 'orbit', size: [2.4, 5], rate: 32, life: [1, 1.8], speed: 44, rainbow: true, trail: 'rainbow', glint: '#ffffff' },
    silverSnow: { colors: ['#FFFFFF', '#E8EEF8', '#C9D3E3'], shapes: [['flake', 3], ['dot', 3], ['star', 1]], spawn: 'sides', motion: 'fall', size: [2.4, 5.5], rate: 30, life: [1.6, 2.6], speed: 24, spinv: 1.2, glint: '#F3F6FF' },
    sunsetBurst: { colors: ['#FF9F43', '#FFB27A', '#FFD08A', '#FF7F50'], shapes: [['dot', 3], ['glow', 2], ['star', 2]], spawn: 'topbottom', motion: 'outward', size: [2, 4.5], rate: 36, life: [0.7, 1.3], speed: 44, trail: '#FFB27A', glint: '#FFE2B8' },
    aquaDream: { colors: ['#A0F0EB', '#3DD6C6', '#7FE8F5', '#ffffff'], shapes: [['bubble', 4], ['dot', 2], ['star', 1]], spawn: 'sides', motion: 'rise', size: [2.5, 6], rate: 26, life: [1.4, 2.4], speed: 32, wobble: true, glint: '#CFFAF6' },
    blackEclipse: { colors: ['#E5E7EB', '#C0C7D4', '#ffffff', 'rgba(20,22,28,.55)'], shapes: [['dot', 3], ['star', 2], ['ring', 1]], spawn: 'edge', motion: 'drift', size: [1.8, 4], rate: 32, life: [1.2, 2], speed: 26, trail: '#D7DCE6', glint: '#F3F4F6' },
    cloudPop: { colors: ['#FFB3C7', '#A9C7FF', '#FFE08A', '#C8B6FF', '#B8F2D7'], shapes: [['cloud', 2], ['heart', 3], ['star5', 2]], spawn: 'edge', motion: 'outward', size: [3, 6], rate: 26, life: [0.7, 1.2], speed: 40, pop: true, cloudColor: '#FFFFFF', glint: '#FFFFFF' },
    butterfly: { colors: ['#7FA2FF', '#B9A7FF', '#9AD0FF'], shapes: [['butterfly', 1]], spawn: 'edge', motion: 'orbit', size: [6, 9], rate: 3, life: [2.6, 3.6], speed: 60, dust: '#E6ECFF', maxOf: 6, glint: '#E6ECFF' },
    diamond: { colors: ['#CDEBFF', '#9FD3FF', '#ffffff', '#BFE3FF'], shapes: [['gem', 3], ['shard', 2], ['star', 2]], spawn: 'corners', motion: 'outward', size: [2.2, 5], rate: 30, life: [0.8, 1.4], speed: 40, glint: '#ffffff', glintStrong: true },
    angelWings: { colors: ['#FFFFFF', '#FBF7EA', '#F5E3A1'], shapes: [['feather', 4], ['dot', 1], ['star', 2]], spawn: 'sides', motion: 'fall', size: [4, 7], rate: 20, life: [1.6, 2.6], speed: 22, spinv: 1.5, goldDust: '#F2C14E', glint: '#F5E3A1' },
  };

  // ---------- 상자 둘레 위의 점 ----------
  // box: {x, y, w, h} (캔버스 좌표), gap: 보호 영역과 띄울 간격
  function perimeterPoint(box, mode, gap) {
    const { x, y, w, h } = box;
    let side;
    if (mode === 'sides') side = Math.random() < 0.82 ? pick(['l', 'r']) : pick(['t', 'b']);
    else if (mode === 'topbottom') side = Math.random() < 0.8 ? pick(['t', 'b']) : pick(['l', 'r']);
    else if (mode === 'corners') side = 'c';
    else { const P = 2 * (w + h); const k = Math.random() * P; side = k < w ? 't' : k < 2 * w ? 'b' : k < 2 * w + h ? 'l' : 'r'; }
    const o = gap + Math.random() * gap * 2; // 테두리에서 조금 떨어진 곳
    if (side === 'c') {
      const cx = pick([x, x + w]), cy = pick([y, y + h]);
      const nx = cx === x ? -1 : 1, ny = cy === y ? -1 : 1;
      const len = Math.SQRT1_2;
      return { px: cx + nx * o * len + nx * rnd(0, 10), py: cy + ny * o * len + ny * rnd(0, 10), nx: nx * len, ny: ny * len };
    }
    if (side === 't') return { px: x + Math.random() * w, py: y - o, nx: 0, ny: -1 };
    if (side === 'b') return { px: x + Math.random() * w, py: y + h + o, nx: 0, ny: 1 };
    if (side === 'l') return { px: x - o, py: y + Math.random() * h, nx: -1, ny: 0 };
    return { px: x + w + o, py: y + Math.random() * h, nx: 1, ny: 0 };
  }

  // 둘레를 따라 가는 경로 (테두리에서 off만큼 바깥) 위의 위치. u: 0~1
  function ringPos(box, off, u) {
    const x = box.x - off, y = box.y - off, w = box.w + off * 2, h = box.h + off * 2;
    const P = 2 * (w + h); let k = ((u % 1) + 1) % 1 * P;
    if (k < w) return [x + k, y];
    k -= w; if (k < h) return [x + w, y + k];
    k -= h; if (k < w) return [x + w - k, y + h];
    k -= w; return [x, y + h - k];
  }

  function insideSafe(box, pad, px, py) {
    return px > box.x - pad && px < box.x + box.w + pad && py > box.y - pad && py < box.y + box.h + pad;
  }

  // ---------- 하나의 효과 인스턴스 ----------
  // opt: { box, W, H, margin, density, size, speed }
  function createEffect(id, opt) {
    const F = FX[id] || FX.bluePop;
    const { box, margin } = opt;
    const gap = Math.max(4, margin * 0.06); // 보호 영역 바깥으로 두는 최소 간격
    // 후원 상자 크기에 맞춰 입자 크기·속도를 키운다 (상자 높이 170px 기준)
    const unit = clamp(box.h / 170, 0.6, 3);
    const sizeK = ((opt.size || 100) / 100) * unit, speedK = ((opt.speed || 100) / 100) * unit, densK = (opt.density || 100) / 100;
    const maxN = Math.min(140, Math.round((F.maxOf || 120) * Math.max(0.3, densK)));
    const shapeBag = []; for (const [s, n] of F.shapes) for (let i = 0; i < n; i++) shapeBag.push(s);
    const ps = [];
    const dust = [];
    const streaks = [];
    let acc = 0, streakT = rnd(0.15, 0.3);

    function spawn() {
      if (ps.length >= maxN) return;
      const shape = pick(shapeBag);
      const p0 = F.motion === 'orbit' ? null : perimeterPoint(box, F.spawn, gap);
      const p = {
        shape, age: 0, life: rnd(F.life[0], F.life[1]), r: rnd(F.size[0], F.size[1]) * sizeK * (shape === 'cloud' ? 1.8 : 1),
        c: shape === 'gem' && F.gemColors ? pick(F.gemColors) : shape === 'cloud' && F.cloudColor ? F.cloudColor : pick(F.colors),
        rot: rnd(0, TAU), spin: rnd(0, TAU), vr: rnd(-1, 1) * (F.spinv || 1.5), ph: rnd(0, TAU), hue: rnd(0, 360), tw: rnd(6, 14),
      };
      const sp = F.speed * speedK * rnd(0.6, 1.3);
      if (F.motion === 'orbit') {
        p.u = Math.random(); p.off = gap + rnd(0.15, 0.85) * margin * 0.8;
        p.du = (sp / (2 * (box.w + box.h))) * (Math.random() < 0.5 ? 1 : -1) * (shape === 'butterfly' ? 0.8 : 1);
        [p.x, p.y] = ringPos(box, p.off, p.u);
      } else {
        p.x = p0.px; p.y = p0.py;
        const tx = -p0.ny, ty = p0.nx; // 테두리 방향
        const jitter = rnd(-0.5, 0.5);
        if (F.motion === 'outward') { p.vx = (p0.nx + tx * jitter) * sp; p.vy = (p0.ny + ty * jitter) * sp; p.drag = 0.97; }
        else if (F.motion === 'drift') { p.vx = (p0.nx * 0.6 + tx * jitter) * sp; p.vy = (p0.ny * 0.6 + ty * jitter) * sp; p.drag = 0.99; }
        else if (F.motion === 'rise') { p.vx = p0.nx * sp * 0.3 + rnd(-6, 6) * unit; p.vy = -sp; p.drag = 1; }
        else { p.vx = p0.nx * sp * 0.35 + rnd(-6, 6) * unit; p.vy = sp * 0.8; p.drag = 1; }
      }
      ps.push(p);
    }

    function step(dt, t) {
      // 입자 생성은 전체 시간의 75%까지
      if (t < 0.75) { acc += F.rate * densK * dt; while (acc >= 1) { spawn(); acc -= 1; } }
      for (const p of ps) {
        p.age += dt; p.rot += p.vr * dt; p.spin += dt * 6;
        if (F.motion === 'orbit') {
          p.u += p.du * dt; [p.x, p.y] = ringPos(box, p.off, p.u);
          if (F.dust && Math.random() < 0.25) dust.push({ x: p.x + rnd(-3, 3) * unit, y: p.y + rnd(-3, 3) * unit, life: 1 });
          continue;
        }
        const nx = p.x + p.vx * dt, ny = p.y + p.vy * dt;
        // 보호 영역으로 들어가려 하면 방향을 바꿔 바깥으로 흘려보낸다
        if (insideSafe(box, gap, nx, ny)) {
          const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
          const dx = (p.x - cx) / (box.w / 2 + 1), dy = (p.y - cy) / (box.h / 2 + 1);
          if (Math.abs(dx) > Math.abs(dy)) p.vx = Math.sign(dx || 1) * Math.max(10 * unit, Math.abs(p.vx)); else p.vy = Math.sign(dy || 1) * Math.max(10 * unit, Math.abs(p.vy));
        } else { p.x = nx; p.y = ny; }
        if (F.wobble) p.x += Math.sin(p.age * 5 + p.ph) * 0.4 * unit;
        if (F.motion === 'fall') p.x += Math.sin(p.age * 2.4 + p.ph) * 0.35 * unit;
        p.vx *= Math.pow(p.drag || 1, dt * 60); p.vy *= Math.pow(p.drag || 1, dt * 60);
      }
      for (let i = ps.length - 1; i >= 0; i--) if (ps[i].age > ps[i].life) ps.splice(i, 1);
      for (let i = dust.length - 1; i >= 0; i--) { dust[i].life -= dt * 1.6; if (dust[i].life <= 0) dust.splice(i, 1); }
      if (dust.length > 80) dust.splice(0, dust.length - 80);
      // 별똥별: 바깥 여백(위·아래)을 가로지름
      if (F.streak && t < 0.8) {
        streakT -= dt;
        if (streakT <= 0) {
          streakT = rnd(0.35, 0.7);
          const top = Math.random() < 0.5;
          streaks.push({ y: top ? box.y - gap - rnd(0.2, 0.9) * margin : box.y + box.h + gap + rnd(0.2, 0.9) * margin, x: rnd(0, opt.W * 0.3), age: 0, life: 0.9 });
        }
      }
      for (const s of streaks) s.age += dt;
      for (let i = streaks.length - 1; i >= 0; i--) if (streaks[i].age > streaks[i].life) streaks.splice(i, 1);
    }

    function draw(c, t) {
      const fadeIn = clamp(t / 0.1), fadeOut = 1 - clamp((t - 0.82) / 0.18);
      const env = Math.min(fadeIn, fadeOut);
      // 테두리 바깥을 따라 흐르는 얇은 빛
      if (F.trail) {
        const off = gap + 3 * unit;
        const head = (t * 1.3) % 1;
        for (let k = 0; k < 24; k++) {
          const u = head - k * 0.006;
          c.globalAlpha = env * 0.55 * (1 - k / 24);
          c.fillStyle = F.trail === 'rainbow' ? `hsl(${(u * 720 + t * 200) % 360},90%,70%)` : F.trail;
          for (const uu of [u, u + 0.5]) { // 반대편에도
            const [x, y] = ringPos(box, off, uu);
            c.beginPath(); c.arc(x, y, Math.max(1, 1.8 * sizeK), 0, TAU); c.fill();
          }
        }
      }
      // 모서리 반짝임
      if (F.glint) {
        const corners = [[box.x, box.y, -1, -1], [box.x + box.w, box.y, 1, -1], [box.x, box.y + box.h, -1, 1], [box.x + box.w, box.y + box.h, 1, 1]];
        corners.forEach(([x, y, sx, sy], i) => {
          const tw = Math.max(0, Math.sin(t * 9 + i * 1.7));
          c.save(); c.translate(x + sx * (gap + 6 * unit), y + sy * (gap + 6 * unit)); c.rotate(t * 2);
          c.globalAlpha = env * tw * (F.glintStrong ? 1 : 0.8); c.fillStyle = F.glint;
          SHAPE.star(c, (F.glintStrong ? 7 : 5) * sizeK * (0.6 + 0.4 * tw));
          c.restore();
        });
      }
      for (const s of streaks) {
        const q = s.age / s.life; const x = s.x + q * opt.W * 0.9;
        const len = 60 * unit;
        const g = c.createLinearGradient(x - len, s.y, x, s.y);
        g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, F.streak);
        c.globalAlpha = env * (1 - q); c.strokeStyle = g; c.lineWidth = 1.6 * sizeK;
        c.beginPath(); c.moveTo(x - len, s.y + 6 * unit); c.lineTo(x, s.y); c.stroke();
        c.fillStyle = '#fff'; c.beginPath(); c.arc(x, s.y, 1.8 * sizeK, 0, TAU); c.fill();
      }
      for (const d of dust) { c.globalAlpha = env * d.life * 0.9; c.fillStyle = F.dust; c.beginPath(); c.arc(d.x, d.y, 1.2 * sizeK, 0, TAU); c.fill(); }
      for (const p of ps) {
        const lq = p.age / p.life;
        let a = Math.min(1, lq / 0.15) * (1 - Math.max(0, (lq - 0.6) / 0.4));
        if (p.shape === 'star' || p.shape === 'glow') a *= 0.55 + 0.45 * Math.sin(p.age * p.tw + p.ph);
        if (F.flicker) a *= 0.7 + 0.3 * Math.sin(p.age * 30 + p.ph);
        let r = p.r;
        if (F.pop && p.shape === 'cloud') r *= lq < 0.3 ? 0.4 + (lq / 0.3) * 0.8 : 1.2 * (1 - (lq - 0.3) / 0.7); // 통통 나타나 빠르게 작아짐
        if (r <= 0.2) continue;
        c.save(); c.translate(p.x, p.y);
        if (p.shape === 'butterfly') c.rotate(Math.sin(p.age * 2 + p.ph) * 0.3); else c.rotate(p.rot);
        c.globalAlpha = env * clamp(a);
        const col = F.rainbow ? `hsl(${(p.hue + p.age * 160) % 360},90%,68%)` : p.c;
        c.fillStyle = (F.goldDust && p.shape === 'dot') ? F.goldDust : col;
        SHAPE[p.shape](c, r, col, p);
        c.restore();
      }
    }
    return { step, draw, count: () => ps.length };
  }

  // ---------- 재생기 ----------
  // 대기열, 동시 재생 1개, 같은 후원 중복 방지, 예외 처리, 끝나면 캔버스·애니메이션 정리
  function createVipFxPlayer() {
    const queue = [];
    const played = new Set();
    let playing = false;

    function play(job) {
      playing = true;
      let cv = null, raf = 0;
      const done = () => { playing = false; cancelAnimationFrame(raf); if (cv) cv.remove(); next(); };
      try {
        const L = job.layout(); // { parent, before, x, y, w, h, scale, margin }
        const margin = Math.max(24, L.margin || 0);
        const W = L.w + margin * 2, H = L.h + margin * 2;
        cv = document.createElement('canvas');
        cv.className = 'vipfx';
        const k = Math.min(3, (L.scale || 1) * (window.devicePixelRatio || 1));
        cv.width = Math.max(1, Math.round(W * k)); cv.height = Math.max(1, Math.round(H * k));
        cv.style.cssText = `position:absolute;left:${L.x - margin}px;top:${L.y - margin}px;width:${W}px;height:${H}px;pointer-events:none;`;
        // 후원 알림보다 뒤에 놓는다 (같은 부모 안에서 알림보다 앞 순서)
        L.parent.insertBefore(cv, L.before || L.parent.firstChild);
        const c = cv.getContext('2d');
        const box = { x: margin, y: margin, w: L.w, h: L.h };
        const fx = createEffect(job.id, { box, W, H, margin, density: job.density, size: job.size, speed: job.speed });
        const ms = Math.max(1000, (job.duration || 3.5) * 1000);
        const start = performance.now();
        let last = start;
        const frame = (now) => {
          if (!cv.isConnected) return done();
          const t = Math.min(1, (now - start) / ms);
          const dt = Math.min(0.05, (now - last) / 1000); last = now;
          try {
            fx.step(dt, t);
            c.setTransform(k, 0, 0, k, 0, 0);
            c.clearRect(0, 0, W, H);
            c.save();
            // 보호 영역(후원 상자)을 잘라내고 바깥에만 그린다
            c.beginPath(); c.rect(0, 0, W, H); c.rect(box.x - 1, box.y - 1, box.w + 2, box.h + 2); c.clip('evenodd');
            c.globalAlpha = 1; c.shadowBlur = 0;
            fx.draw(c, t);
            c.restore();
          } catch (e) { console.error('VIP 효과 오류', job.id, e); return done(); }
          if (t < 1) raf = requestAnimationFrame(frame); else done();
        };
        raf = requestAnimationFrame(frame);
      } catch (e) { console.error('VIP 효과 시작 실패', e); done(); }
    }
    function next() { if (!playing && queue.length) play(queue.shift()); }
    return {
      push(job, maxQueue = 3) {
        if (job.key) { if (played.has(job.key)) return false; played.add(job.key); if (played.size > 500) played.delete(played.values().next().value); }
        if (queue.length >= maxQueue) { console.warn('VIP 효과 대기열이 가득 차 건너뜁니다', job.id); return false; }
        queue.push(job);
        next();
        return true;
      },
      clear() { queue.length = 0; document.querySelectorAll('canvas.vipfx').forEach((x) => x.remove()); },
    };
  }

  const api = { FX, createEffect, createVipFxPlayer, ids: Object.keys(FX) };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.VipFx = api;
})(typeof window !== 'undefined' ? window : globalThis);

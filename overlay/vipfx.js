// VIP 후원 효과 15종 (캔버스로 직접 그림, 외부 이미지·리소스 없음)
// 모든 효과는 같은 틀을 따른다: 시작(등장) → 전개 → 피크 → 종료(서서히 사라짐).
// 각 효과는 init(w, h)로 상태를 만들고, draw(ctx, t, s)로 한 프레임을 그린다. t는 0~1 진행률.
(function (root) {
  const TAU = Math.PI * 2;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const easeOut = (x) => 1 - Math.pow(1 - clamp(x), 3);
  const easeInOut = (x) => { x = clamp(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
  // 살짝 튀어나왔다 돌아오는 등장 (계산 오차로 음수가 되지 않게 0 이상으로)
  const back = (x) => { x = clamp(x); const c = 1.7; return Math.max(0, 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2)); };
  // 구간 진행률: t가 a~b 사이에서 0→1
  const seg = (t, a, b) => clamp((t - a) / (b - a));
  // 공통 등장·퇴장 (앞 12% 서서히 나타나고 뒤 22% 서서히 사라짐)
  const env = (t) => Math.min(seg(t, 0, 0.12), 1 - seg(t, 0.78, 1));

  function star(ctx, x, y, r, spikes = 4, inner = 0.42) {
    ctx.beginPath();
    for (let i = 0; i < spikes * 2; i++) {
      const rr = i % 2 ? r * inner : r;
      const a = (i / (spikes * 2)) * TAU - Math.PI / 2;
      ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.fill();
  }
  function heart(ctx, x, y, r) {
    ctx.beginPath();
    ctx.moveTo(x, y + r * 0.9);
    ctx.bezierCurveTo(x - r * 1.6, y - r * 0.2, x - r * 0.7, y - r * 1.3, x, y - r * 0.45);
    ctx.bezierCurveTo(x + r * 0.7, y - r * 1.3, x + r * 1.6, y - r * 0.2, x, y + r * 0.9);
    ctx.fill();
  }
  function glowDot(ctx, x, y, r, color, a = 1) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.globalAlpha = a;
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  }
  // 퍼지는 입자 묶음 (공통)
  function burst(n, opt) {
    return Array.from({ length: n }, () => {
      const a = rnd(0, TAU), sp = rnd(opt.min, opt.max);
      return { a, sp, r: rnd(opt.rmin, opt.rmax), c: opt.colors[(Math.random() * opt.colors.length) | 0], rot: rnd(0, TAU), vr: rnd(-3, 3), delay: rnd(0, opt.spread || 0) };
    });
  }

  const FX = {};

  // 01. 블루 팝: 원형 파동 + 별빛
  FX.bluePop = {
    init: (w, h) => ({ ps: burst(26, { min: 0.25, max: 0.5, rmin: 4, rmax: 9, colors: ['#4C8DFF', '#A9C7FF', '#ffffff', '#6FA8FF'], spread: 0.15 }) }),
    draw(ctx, t, s, w, h) {
      const cx = w / 2, cy = h / 2, u = Math.min(w, h), e = env(t);
      glowDot(ctx, cx, cy, u * 0.22 * easeOut(seg(t, 0, 0.3)), 'rgba(120,170,255,.55)', e);
      for (let i = 0; i < 3; i++) {
        const p = seg(t, 0.05 + i * 0.13, 0.65 + i * 0.13);
        if (p <= 0 || p >= 1) continue;
        ctx.globalAlpha = e * (1 - p) * 0.9;
        ctx.strokeStyle = i === 1 ? '#A9C7FF' : '#4C8DFF';
        ctx.lineWidth = u * 0.02 * (1 - p) + 1.5;
        ctx.beginPath(); ctx.arc(cx, cy, u * 0.46 * easeOut(p), 0, TAU); ctx.stroke();
      }
      for (const p of s.ps) {
        const q = seg(t, 0.12 + p.delay, 0.9);
        if (q <= 0) continue;
        const d = u * p.sp * easeOut(q);
        ctx.globalAlpha = e * (1 - q * 0.6);
        ctx.fillStyle = p.c;
        star(ctx, cx + Math.cos(p.a) * d, cy + Math.sin(p.a) * d, p.r * (1 + 0.3 * Math.sin(t * 20 + p.rot)));
      }
    },
  };

  // 02. 로즈 블룸: 꽃이 피고 꽃잎·하트가 흩어짐
  FX.roseBloom = {
    init: () => ({ petals: burst(22, { min: 0.25, max: 0.5, rmin: 7, rmax: 13, colors: ['#FF6FA8', '#FF9CC2', '#F0417F', '#FFC2D9'] }), hearts: burst(10, { min: 0.2, max: 0.42, rmin: 6, rmax: 10, colors: ['#FF4F8B', '#FF9CC2'] }) }),
    draw(ctx, t, s, w, h) {
      const cx = w / 2, cy = h / 2, u = Math.min(w, h), e = env(t);
      const bloom = back(seg(t, 0.05, 0.45));
      const R = u * 0.16 * bloom;
      // 꽃 (바깥 꽃잎부터 겹겹이)
      ctx.save(); ctx.translate(cx, cy); ctx.globalAlpha = e * (1 - seg(t, 0.6, 0.9) * 0.7);
      const layers = [[8, 1, '#F0417F'], [6, 0.75, '#FF6FA8'], [5, 0.5, '#FF9CC2'], [4, 0.28, '#FFD0E2']];
      layers.forEach(([n, k, c], li) => {
        ctx.fillStyle = c;
        for (let i = 0; i < n; i++) {
          ctx.save(); ctx.rotate((i / n) * TAU + li * 0.4 + t * 0.6);
          ctx.beginPath(); ctx.ellipse(0, -R * k * 0.55, R * k * 0.42, R * k * 0.62, 0, 0, TAU); ctx.fill();
          ctx.restore();
        }
      });
      ctx.restore();
      // 흩어지는 꽃잎
      for (const p of s.petals) {
        const q = seg(t, 0.4, 1);
        if (q <= 0) continue;
        const d = u * p.sp * easeOut(q);
        ctx.save(); ctx.translate(cx + Math.cos(p.a) * d, cy + Math.sin(p.a) * d + q * u * 0.08); ctx.rotate(p.rot + q * p.vr);
        ctx.globalAlpha = e * (1 - q * 0.5); ctx.fillStyle = p.c;
        ctx.beginPath(); ctx.ellipse(0, 0, p.r * 0.6, p.r, 0, 0, TAU); ctx.fill(); ctx.restore();
      }
      for (const p of s.hearts) {
        const q = seg(t, 0.3, 0.95);
        if (q <= 0) continue;
        const d = u * p.sp * easeOut(q);
        ctx.globalAlpha = e * (1 - q * 0.4); ctx.fillStyle = p.c;
        heart(ctx, cx + Math.cos(p.a) * d, cy + Math.sin(p.a) * d - q * u * 0.1, p.r);
      }
    },
  };

  // 03. 골든 트레저: 보물상자가 열리고 코인·보석이 솟아오름
  FX.goldenTreasure = {
    init: () => ({ items: Array.from({ length: 22 }, (_, i) => ({ vx: rnd(-0.35, 0.35), vy: rnd(0.75, 1.15), kind: i % 3, r: rnd(7, 12), rot: rnd(0, TAU), delay: rnd(0, 0.18) })), sp: burst(18, { min: 0.1, max: 0.35, rmin: 2, rmax: 5, colors: ['#FFF3C4', '#FFD96A'] }) }),
    draw(ctx, t, s, w, h) {
      const u = Math.min(w, h), cx = w / 2, by = h * 0.72, e = env(t);
      const bw = u * 0.34, bh = u * 0.18;
      const rise = back(seg(t, 0, 0.25));
      ctx.save(); ctx.globalAlpha = e; ctx.translate(cx, by + (1 - rise) * u * 0.15);
      // 상자 몸통
      const g = ctx.createLinearGradient(0, -bh, 0, 0);
      g.addColorStop(0, '#C98A1E'); g.addColorStop(1, '#8A5A12');
      ctx.fillStyle = g; ctx.fillRect(-bw / 2, -bh, bw, bh);
      ctx.fillStyle = '#F2C14E'; ctx.fillRect(-bw / 2, -bh * 0.62, bw, bh * 0.12); ctx.fillRect(-bw * 0.06, -bh, bw * 0.12, bh);
      // 열린 안쪽 빛
      const open = easeOut(seg(t, 0.25, 0.45));
      if (open > 0) glowDot(ctx, 0, -bh, u * 0.3 * open, 'rgba(255,214,102,.8)', e * open);
      ctx.globalAlpha = e;
      // 뚜껑 (뒤로 젖혀짐)
      ctx.save(); ctx.translate(0, -bh); ctx.scale(1, Math.cos(open * Math.PI * 0.62));
      const g2 = ctx.createLinearGradient(0, -bh * 0.5, 0, 0);
      g2.addColorStop(0, '#E0A632'); g2.addColorStop(1, '#A86E16');
      ctx.fillStyle = g2; ctx.beginPath(); ctx.moveTo(-bw / 2, 0); ctx.lineTo(-bw / 2, -bh * 0.35); ctx.quadraticCurveTo(0, -bh * 0.75, bw / 2, -bh * 0.35); ctx.lineTo(bw / 2, 0); ctx.fill();
      ctx.restore(); ctx.restore();
      // 솟아오르는 코인·보석
      for (const it of s.items) {
        const q = seg(t, 0.38 + it.delay, 0.95);
        if (q <= 0) continue;
        const x = cx + it.vx * u * q, y = by - bh - (it.vy * u * 0.75 * q - 0.55 * u * q * q * 0.9);
        ctx.save(); ctx.translate(x, y); ctx.rotate(it.rot + q * 4); ctx.globalAlpha = e;
        if (it.kind === 0) { ctx.fillStyle = '#F7C948'; ctx.scale(Math.abs(Math.cos(q * 9 + it.rot)) * 0.8 + 0.2, 1); ctx.beginPath(); ctx.arc(0, 0, it.r, 0, TAU); ctx.fill(); ctx.fillStyle = '#FFE38A'; ctx.beginPath(); ctx.arc(0, 0, it.r * 0.6, 0, TAU); ctx.fill(); }
        else { ctx.fillStyle = it.kind === 1 ? '#5AD1FF' : '#FF5A8A'; ctx.beginPath(); ctx.moveTo(0, -it.r); ctx.lineTo(it.r * 0.8, 0); ctx.lineTo(0, it.r); ctx.lineTo(-it.r * 0.8, 0); ctx.fill(); ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.beginPath(); ctx.moveTo(0, -it.r); ctx.lineTo(it.r * 0.3, -it.r * 0.2); ctx.lineTo(-it.r * 0.3, -it.r * 0.2); ctx.fill(); }
        ctx.restore();
      }
      for (const p of s.sp) {
        const q = seg(t, 0.4, 1);
        if (q <= 0) continue;
        ctx.globalAlpha = e * (0.5 + 0.5 * Math.sin(t * 30 + p.rot)); ctx.fillStyle = p.c;
        star(ctx, cx + Math.cos(p.a) * u * p.sp * 1.4, by - bh - u * 0.15 + Math.sin(p.a) * u * p.sp, p.r);
      }
    },
  };

  // 04. 갤럭시 포털: 소용돌이가 모였다가 바깥으로 퍼짐
  FX.galaxyPortal = {
    init: () => ({ ps: Array.from({ length: 140 }, (_, i) => ({ arm: i % 3, d: Math.pow(Math.random(), 0.7), off: rnd(-0.35, 0.35), r: rnd(1, 3.2), c: ['#C4B5FD', '#8B5CF6', '#F0ABFC', '#ffffff'][i % 4] })) }),
    draw(ctx, t, s, w, h) {
      const cx = w / 2, cy = h / 2, u = Math.min(w, h), e = env(t);
      const gather = seg(t, 0, 0.5), out = seg(t, 0.55, 1);
      const core = u * (0.06 + 0.12 * easeOut(gather) - 0.05 * out);
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, u * 0.42);
      g.addColorStop(0, 'rgba(196,181,253,.55)'); g.addColorStop(0.4, 'rgba(139,92,246,.28)'); g.addColorStop(1, 'rgba(76,29,149,0)');
      ctx.globalAlpha = e; ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, u * 0.42, 0, TAU); ctx.fill();
      glowDot(ctx, cx, cy, core, 'rgba(255,255,255,.9)', e);
      const spin = t * 7;
      for (const p of s.ps) {
        const rad = u * 0.42 * p.d * (1 - 0.55 * easeInOut(gather) + 0.9 * easeOut(out));
        const a = (p.arm / 3) * TAU + p.d * 4.2 + p.off + spin * (1.2 - p.d * 0.5);
        ctx.globalAlpha = e * (0.4 + 0.6 * (1 - p.d * 0.5)) * (1 - out * 0.5);
        ctx.fillStyle = p.c;
        ctx.beginPath(); ctx.arc(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad * 0.62, p.r, 0, TAU); ctx.fill();
      }
    },
  };

  // 05. 에메랄드 가든: 덩굴이 자라고 꽃이 핌
  FX.emeraldGarden = {
    init(w, h) {
      const vines = Array.from({ length: 6 }, (_, i) => {
        const side = i % 2 ? 1 : -1;
        const x0 = w / 2 + side * rnd(0.05, 0.38) * w, y0 = h;
        return { x0, y0, c1: [x0 - side * rnd(20, 70), h * rnd(0.6, 0.75)], c2: [x0 + side * rnd(10, 60), h * rnd(0.35, 0.5)], end: [x0 + side * rnd(-30, 40), h * rnd(0.18, 0.35)], delay: i * 0.04 };
      });
      return { vines, glow: burst(30, { min: 0.1, max: 0.45, rmin: 2, rmax: 4, colors: ['#B9F6CA', '#6EE7B7', '#ffffff'] }) };
    },
    draw(ctx, t, s, w, h) {
      const e = env(t), u = Math.min(w, h);
      const pt = (v, k) => {
        const m = 1 - k;
        return [m * m * m * v.x0 + 3 * m * m * k * v.c1[0] + 3 * m * k * k * v.c2[0] + k * k * k * v.end[0], m * m * m * v.y0 + 3 * m * m * k * v.c1[1] + 3 * m * k * k * v.c2[1] + k * k * k * v.end[1]];
      };
      for (const v of s.vines) {
        const grow = easeOut(seg(t, 0.03 + v.delay, 0.55 + v.delay));
        if (grow <= 0) continue;
        ctx.globalAlpha = e; ctx.strokeStyle = '#1F9D6B'; ctx.lineWidth = u * 0.012; ctx.lineCap = 'round';
        ctx.beginPath();
        for (let k = 0; k <= grow + 1e-6; k += 0.04) { const [x, y] = pt(v, k); k === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y); }
        ctx.stroke();
        // 잎
        for (let k = 0.18; k < grow; k += 0.18) {
          const [x, y] = pt(v, k); const side = Math.round(k * 10) % 2 ? 1 : -1;
          ctx.save(); ctx.translate(x, y); ctx.rotate(side * 0.9 - 0.3); ctx.fillStyle = side > 0 ? '#34C77B' : '#22B07D';
          ctx.beginPath(); ctx.ellipse(side * u * 0.025, 0, u * 0.028, u * 0.012, 0, 0, TAU); ctx.fill(); ctx.restore();
        }
        // 끝의 꽃
        const bloom = back(seg(t, 0.5 + v.delay, 0.75 + v.delay));
        if (bloom > 0) {
          const [x, y] = pt(v, 1); const r = u * 0.035 * bloom;
          ctx.fillStyle = '#7EF0B5';
          for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU + t * 2; ctx.beginPath(); ctx.ellipse(x + Math.cos(a) * r, y + Math.sin(a) * r, r * 0.75, r * 0.45, a, 0, TAU); ctx.fill(); }
          ctx.fillStyle = '#F8FFB0'; ctx.beginPath(); ctx.arc(x, y, r * 0.45, 0, TAU); ctx.fill();
        }
      }
      for (const p of s.glow) {
        const q = seg(t, 0.35, 1);
        if (q <= 0) continue;
        glowDot(ctx, w / 2 + Math.cos(p.a) * u * p.sp * 1.3, h * 0.45 + Math.sin(p.a) * u * p.sp - q * u * 0.1, p.r * 3, p.c, e * (0.4 + 0.4 * Math.sin(t * 15 + p.rot)));
      }
    },
  };

  // 06. 피닉스 플레어: 불꽃 날개가 펼쳐지고 깃털 불씨로 흩어짐
  FX.phoenixFlare = {
    init: () => ({ embers: Array.from({ length: 46 }, () => ({ side: Math.random() < 0.5 ? -1 : 1, k: Math.random(), vy: rnd(0.05, 0.2), vx: rnd(0.02, 0.12), r: rnd(3, 7), rot: rnd(0, TAU) })) }),
    draw(ctx, t, s, w, h) {
      const cx = w / 2, cy = h * 0.55, u = Math.min(w, h), e = env(t);
      const open = back(seg(t, 0.05, 0.45)), fade = seg(t, 0.55, 0.9);
      glowDot(ctx, cx, cy, u * 0.16, 'rgba(255,170,80,.7)', e * (1 - fade * 0.6));
      for (const side of [-1, 1]) {
        for (let i = 0; i < 9; i++) {
          const k = i / 8;
          // 위쪽 깃(긴 깃)부터 아래쪽 깃(짧은 깃)까지 부채꼴로 펼침
          const ang = -(0.12 + (1 - k) * 1.0) * open + 0.05;
          const len = u * (0.3 + (1 - k) * 0.16);
          ctx.save(); ctx.translate(cx, cy); ctx.scale(side, 1); ctx.rotate(ang);
          const g = ctx.createLinearGradient(0, 0, len, 0);
          g.addColorStop(0, 'rgba(255,240,180,.95)'); g.addColorStop(0.35, 'rgba(255,140,40,.9)'); g.addColorStop(1, 'rgba(220,40,40,0)');
          ctx.globalAlpha = e * (1 - fade) * (0.85 - k * 0.3);
          ctx.fillStyle = g;
          const flick = 1 + 0.06 * Math.sin(t * 40 + i);
          ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(len * 0.5, -u * 0.05 * flick, len * flick, 0); ctx.quadraticCurveTo(len * 0.5, u * 0.035, 0, 0); ctx.fill();
          ctx.restore();
        }
      }
      for (const p of s.embers) {
        const q = seg(t, 0.45, 1);
        if (q <= 0) continue;
        const x = cx + p.side * (u * 0.08 + p.k * u * 0.4 + p.vx * u * q), y = cy - p.k * u * 0.2 - p.vy * u * q * 1.5 + Math.sin(q * 6 + p.rot) * 6;
        ctx.save(); ctx.translate(x, y); ctx.rotate(p.rot + q * 3); ctx.globalAlpha = e * (1 - q);
        ctx.fillStyle = ['#FFD36E', '#FF8A3D', '#F0533A'][(p.k * 3) | 0];
        ctx.beginPath(); ctx.ellipse(0, 0, p.r * 0.45, p.r * 1.2, 0, 0, TAU); ctx.fill(); ctx.restore();
      }
    },
  };

  // 07. 프리즘 레인보우: 회전하는 프리즘과 무지갯빛 광선
  FX.prismRainbow = {
    init: () => ({ sp: burst(24, { min: 0.2, max: 0.48, rmin: 3, rmax: 6, colors: ['#ff6b6b', '#ffd93d', '#6bcb77', '#4d96ff', '#9b5de5', '#ffffff'], spread: 0.2 }) }),
    draw(ctx, t, s, w, h) {
      const cx = w / 2, cy = h / 2, u = Math.min(w, h), e = env(t);
      const colors = ['#ff6b6b', '#ffa94d', '#ffd93d', '#6bcb77', '#4d96ff', '#9b5de5'];
      const ray = easeOut(seg(t, 0.2, 0.6));
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(t * 0.8);
      colors.forEach((c, i) => {
        const a = (i / colors.length) * TAU;
        ctx.save(); ctx.rotate(a);
        const g = ctx.createLinearGradient(0, 0, u * 0.5, 0);
        g.addColorStop(0, c); g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.globalAlpha = e * 0.45 * ray; ctx.fillStyle = g;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(u * 0.5 * ray, -u * 0.035); ctx.lineTo(u * 0.5 * ray, u * 0.035); ctx.fill();
        ctx.restore();
      });
      ctx.restore();
      // 프리즘 (반투명 삼각 결정)
      const sc = back(seg(t, 0, 0.3)) * u * 0.14;
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(t * 2.2); ctx.globalAlpha = e;
      const g = ctx.createLinearGradient(-sc, -sc, sc, sc);
      g.addColorStop(0, 'rgba(255,255,255,.85)'); g.addColorStop(0.5, 'rgba(200,230,255,.45)'); g.addColorStop(1, 'rgba(255,255,255,.75)');
      ctx.fillStyle = g; ctx.strokeStyle = 'rgba(255,255,255,.95)'; ctx.lineWidth = 2;
      ctx.beginPath(); for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU - Math.PI / 2; ctx.lineTo(Math.cos(a) * sc, Math.sin(a) * sc); } ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
      for (const p of s.sp) {
        const q = seg(t, 0.25 + p.delay, 1);
        if (q <= 0) continue;
        const d = u * p.sp * easeOut(q);
        ctx.globalAlpha = e * (0.5 + 0.5 * Math.sin(t * 25 + p.rot)); ctx.fillStyle = p.c;
        star(ctx, cx + Math.cos(p.a) * d, cy + Math.sin(p.a) * d, p.r);
      }
    },
  };

  // 08. 실버 스노우: 은빛 결정과 흩날리는 눈송이
  FX.silverSnow = {
    init: (w, h) => ({ flakes: Array.from({ length: 40 }, () => ({ x: Math.random() * w, y: rnd(-h * 0.6, h * 0.1), r: rnd(2, 6), v: rnd(0.25, 0.6), ph: rnd(0, TAU) })) }),
    draw(ctx, t, s, w, h) {
      const cx = w / 2, cy = h * 0.38, u = Math.min(w, h), e = env(t);
      const sc = back(seg(t, 0, 0.3)) * u * 0.15;
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(t * 1.2); ctx.globalAlpha = e;
      ctx.strokeStyle = '#E8EEF8'; ctx.lineWidth = u * 0.012; ctx.lineCap = 'round';
      ctx.shadowColor = 'rgba(200,215,240,.9)'; ctx.shadowBlur = 10;
      for (let i = 0; i < 6; i++) {
        ctx.save(); ctx.rotate((i / 6) * TAU);
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -sc);
        for (const k of [0.45, 0.72]) { ctx.moveTo(0, -sc * k); ctx.lineTo(sc * 0.2, -sc * (k + 0.16)); ctx.moveTo(0, -sc * k); ctx.lineTo(-sc * 0.2, -sc * (k + 0.16)); }
        ctx.stroke(); ctx.restore();
      }
      ctx.restore(); ctx.shadowBlur = 0;
      for (const f of s.flakes) {
        const y = f.y + t * h * f.v * 1.6, x = f.x + Math.sin(t * 6 + f.ph) * 10;
        ctx.globalAlpha = e * 0.9;
        glowDot(ctx, x, y, f.r * 2.2, 'rgba(255,255,255,.95)', e * 0.9);
      }
    },
  };

  // 09. 선셋 버스트: 석양빛과 살구빛 입자
  FX.sunsetBurst = {
    init: () => ({ ps: burst(40, { min: 0.2, max: 0.5, rmin: 3, rmax: 7, colors: ['#FF9F43', '#FFB27A', '#FFD08A', '#FF7F50'], spread: 0.12 }) }),
    draw(ctx, t, s, w, h) {
      const cx = w / 2, cy = h / 2, u = Math.min(w, h), e = env(t);
      const p0 = easeOut(seg(t, 0, 0.5));
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, u * 0.5 * p0 + 1);
      g.addColorStop(0, 'rgba(255,236,180,.9)'); g.addColorStop(0.35, 'rgba(255,159,67,.5)'); g.addColorStop(1, 'rgba(255,120,80,0)');
      ctx.globalAlpha = e; ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, u * 0.5 * p0 + 1, 0, TAU); ctx.fill();
      // 햇살
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(t * 0.6);
      for (let i = 0; i < 12; i++) { ctx.rotate(TAU / 12); ctx.globalAlpha = e * 0.25 * p0; ctx.fillStyle = '#FFD08A'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(u * 0.48 * p0, -u * 0.02); ctx.lineTo(u * 0.48 * p0, u * 0.02); ctx.fill(); }
      ctx.restore();
      for (const p of s.ps) {
        const q = seg(t, 0.15 + p.delay, 1);
        if (q <= 0) continue;
        const d = u * p.sp * easeOut(q);
        glowDot(ctx, cx + Math.cos(p.a) * d, cy + Math.sin(p.a) * d + q * q * u * 0.05, p.r * 2, p.c, e * (1 - q * 0.6));
      }
    },
  };

  // 10. 아쿠아 드림: 물방울과 해파리
  FX.aquaDream = {
    init: (w, h) => ({
      bubbles: Array.from({ length: 30 }, () => ({ x: Math.random() * w, r: rnd(4, 12), v: rnd(0.5, 1), ph: rnd(0, TAU), d: rnd(0, 0.3) })),
      jelly: Array.from({ length: 3 }, (_, i) => ({ x: w * (0.25 + i * 0.25), r: Math.min(w, h) * rnd(0.06, 0.09), ph: rnd(0, TAU), d: i * 0.08 })),
    }),
    draw(ctx, t, s, w, h) {
      const e = env(t);
      for (const b of s.bubbles) {
        const q = seg(t, b.d, 1);
        if (q <= 0) continue;
        const x = b.x + Math.sin(q * 8 + b.ph) * 8, y = h + b.r - q * (h + b.r * 2) * b.v * 1.2;
        ctx.globalAlpha = e * 0.85; ctx.strokeStyle = 'rgba(160,240,235,.9)'; ctx.lineWidth = 1.5;
        ctx.fillStyle = 'rgba(61,214,198,.15)';
        ctx.beginPath(); ctx.arc(x, y, b.r, 0, TAU); ctx.fill(); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,.8)'; ctx.beginPath(); ctx.arc(x - b.r * 0.35, y - b.r * 0.35, b.r * 0.25, 0, TAU); ctx.fill();
      }
      for (const j of s.jelly) {
        const q = seg(t, j.d, 1);
        const y = h * 0.8 - q * h * 0.55;
        const pulse = 1 + 0.12 * Math.sin(t * 18 + j.ph);
        ctx.save(); ctx.translate(j.x + Math.sin(t * 4 + j.ph) * 12, y); ctx.globalAlpha = e * 0.9;
        glowDot(ctx, 0, 0, j.r * 2, 'rgba(120,240,230,.45)', e * 0.8);
        ctx.globalAlpha = e * 0.9;
        const g = ctx.createRadialGradient(0, -j.r * 0.3, 0, 0, 0, j.r * pulse);
        g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(1, 'rgba(61,214,198,.55)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(0, 0, j.r * pulse, j.r * 0.75, 0, Math.PI, TAU); ctx.fill();
        ctx.strokeStyle = 'rgba(170,250,240,.8)'; ctx.lineWidth = 2;
        for (let i = -2; i <= 2; i++) {
          ctx.beginPath(); ctx.moveTo(i * j.r * 0.35, 0);
          for (let k = 1; k <= 6; k++) ctx.lineTo(i * j.r * 0.35 + Math.sin(t * 14 + k + i) * 4, k * j.r * 0.28);
          ctx.stroke();
        }
        ctx.restore();
      }
    },
  };

  // 11. 블랙 이클립스: 투명한 어두운 원 + 은빛 코로나 + 별빛 (화면 전체를 덮지 않음)
  FX.blackEclipse = {
    init: () => ({ stars: burst(26, { min: 0.22, max: 0.48, rmin: 2, rmax: 4.5, colors: ['#E5E7EB', '#ffffff', '#C0C7D4'] }) }),
    draw(ctx, t, s, w, h) {
      const cx = w / 2, cy = h / 2, u = Math.min(w, h), e = env(t);
      const R = u * 0.17 * easeOut(seg(t, 0, 0.3));
      const corona = easeOut(seg(t, 0.25, 0.7));
      const g = ctx.createRadialGradient(cx, cy, R * 0.9, cx, cy, R * (1.2 + corona * 0.9));
      g.addColorStop(0, 'rgba(230,235,245,.9)'); g.addColorStop(0.3, 'rgba(192,199,212,.45)'); g.addColorStop(1, 'rgba(192,199,212,0)');
      ctx.globalAlpha = e * corona; ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R * (1.2 + corona * 0.9), 0, TAU); ctx.fill();
      ctx.globalAlpha = e * 0.82; ctx.fillStyle = '#14161C'; ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.fill();
      ctx.globalAlpha = e * corona; ctx.strokeStyle = '#F3F4F6'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cx, cy, R, -0.9 + t, 1.2 + t); ctx.stroke();
      for (const p of s.stars) {
        const q = seg(t, 0.35, 1);
        if (q <= 0) continue;
        ctx.globalAlpha = e * q * (0.4 + 0.6 * Math.abs(Math.sin(t * 9 + p.rot))); ctx.fillStyle = p.c;
        star(ctx, cx + Math.cos(p.a) * u * p.sp, cy + Math.sin(p.a) * u * p.sp, p.r);
      }
    },
  };

  // 12. 구름 팡팡: 구름이 통통 튀다 팡 터지며 하트·별
  FX.cloudPop = {
    init: () => ({ ps: burst(26, { min: 0.2, max: 0.45, rmin: 6, rmax: 11, colors: ['#FFB3C7', '#A9C7FF', '#FFE08A', '#C8B6FF', '#B8F2D7'] }) }),
    draw(ctx, t, s, w, h) {
      const cx = w / 2, cy = h / 2, u = Math.min(w, h), e = env(t);
      const popAt = 0.5;
      if (t < popAt + 0.08) {
        const bounce = Math.abs(Math.sin(seg(t, 0, popAt) * Math.PI * 3)) * (1 - seg(t, 0, popAt)) * u * 0.08;
        const sc = back(seg(t, 0, 0.2)) * (1 + 0.25 * seg(t, popAt - 0.08, popAt + 0.08));
        ctx.save(); ctx.translate(cx, cy - bounce); ctx.scale(sc, sc); ctx.globalAlpha = e * (1 - seg(t, popAt, popAt + 0.08));
        ctx.fillStyle = '#FFFFFF'; ctx.shadowColor = 'rgba(169,199,255,.8)'; ctx.shadowBlur = 16;
        const r = u * 0.08;
        for (const [x, y, k] of [[-1.3, 0.25, 0.8], [-0.5, -0.25, 1.05], [0.5, -0.15, 0.95], [1.3, 0.25, 0.75], [0, 0.35, 0.95]]) { ctx.beginPath(); ctx.arc(x * r, y * r, r * k, 0, TAU); ctx.fill(); }
        ctx.restore(); ctx.shadowBlur = 0;
      }
      for (const p of s.ps) {
        const q = seg(t, popAt, 1);
        if (q <= 0) continue;
        const d = u * p.sp * easeOut(q);
        ctx.globalAlpha = e * (1 - q * 0.5); ctx.fillStyle = p.c;
        const x = cx + Math.cos(p.a) * d, y = cy + Math.sin(p.a) * d;
        (Math.round(p.rot * 10) % 2 ? heart : star)(ctx, x, y, p.r);
      }
    },
  };

  // 13. 버터플라이: 나비가 날아들며 반짝이는 가루
  FX.butterfly = {
    init(w, h) {
      return {
        bs: Array.from({ length: 5 }, (_, i) => {
          const fromLeft = i % 2 === 0;
          return { sx: fromLeft ? -0.02 : 1.02, sy: rnd(0.25, 0.85), ex: rnd(0.25, 0.75), ey: rnd(0.25, 0.7), s: rnd(0.8, 1.2), ph: rnd(0, TAU), c: ['#7FA2FF', '#B9A7FF', '#9AD0FF'][i % 3], d: i * 0.04 };
        }),
        dust: [],
      };
    },
    draw(ctx, t, s, w, h) {
      const e = env(t), u = Math.min(w, h);
      for (const b of s.bs) {
        const q = easeInOut(seg(t, b.d, 0.75 + b.d * 0.3));
        const x = (b.sx + (b.ex - b.sx) * q) * w + Math.sin(t * 6 + b.ph) * 20;
        const y = (b.sy + (b.ey - b.sy) * q) * h + Math.cos(t * 5 + b.ph) * 14;
        if (Math.random() < 0.18 && s.dust.length < 60) s.dust.push({ x, y: y + 6, life: 1, r: rnd(1.2, 2.6) });
        const flap = 0.25 + 0.75 * Math.abs(Math.sin(t * 28 + b.ph));
        const r = u * 0.085 * b.s;
        ctx.save(); ctx.translate(x, y); ctx.rotate(Math.sin(t * 4 + b.ph) * 0.4); ctx.globalAlpha = e;
        for (const side of [-1, 1]) {
          ctx.save(); ctx.scale(side * flap, 1);
          const g = ctx.createRadialGradient(r * 0.5, -r * 0.4, 0, r * 0.5, -r * 0.4, r);
          g.addColorStop(0, '#ffffff'); g.addColorStop(1, b.c);
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.ellipse(r * 0.55, -r * 0.45, r * 0.6, r * 0.5, -0.5, 0, TAU); ctx.fill();
          ctx.beginPath(); ctx.ellipse(r * 0.4, r * 0.3, r * 0.4, r * 0.32, 0.5, 0, TAU); ctx.fill();
          ctx.restore();
        }
        ctx.fillStyle = '#3B3F6B'; ctx.beginPath(); ctx.ellipse(0, 0, r * 0.08, r * 0.45, 0, 0, TAU); ctx.fill();
        ctx.restore();
      }
      for (const d of s.dust) {
        d.life -= 0.025; d.y += 0.5;
        if (d.life <= 0) continue;
        ctx.globalAlpha = e * d.life; ctx.fillStyle = '#E6ECFF'; ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, TAU); ctx.fill();
      }
      s.dust = s.dust.filter((d) => d.life > 0);
    },
  };

  // 14. 다이아몬드: 회전하며 면마다 빛 반사, 마지막에 짧은 반짝임
  FX.diamond = {
    init: () => ({ sp: burst(22, { min: 0.2, max: 0.46, rmin: 3, rmax: 7, colors: ['#ffffff', '#CDEBFF', '#9FD3FF'] }) }),
    draw(ctx, t, s, w, h) {
      const cx = w / 2, cy = h / 2, u = Math.min(w, h), e = env(t);
      const sc = back(seg(t, 0, 0.3)) * u * 0.2;
      const spin = t * Math.PI * 2.4;
      const wk = 0.6 + 0.4 * Math.abs(Math.cos(spin)); // 회전에 따라 폭이 좁아졌다 넓어짐 (항상 보임)
      glowDot(ctx, cx, cy, u * 0.3, 'rgba(159,211,255,.45)', e);
      ctx.save(); ctx.translate(cx, cy); ctx.scale(wk, 1); ctx.globalAlpha = e;
      const top = -sc * 0.45, girdle = 0, tip = sc, tw = sc * 0.62, gw = sc;
      const n = 5;
      for (let i = 0; i < n; i++) {
        const k0 = i / n, k1 = (i + 1) / n;
        const light = 0.5 + 0.5 * Math.cos(spin * 2 + i * 1.3); // 면마다 다른 반사
        ctx.fillStyle = `rgba(${(175 + 80 * light) | 0},${(220 + 35 * light) | 0},255,.93)`;
        ctx.beginPath(); ctx.moveTo(-tw + 2 * tw * k0, top); ctx.lineTo(-tw + 2 * tw * k1, top); ctx.lineTo(-gw + 2 * gw * k1, girdle); ctx.lineTo(-gw + 2 * gw * k0, girdle); ctx.fill();
        ctx.fillStyle = `rgba(${(110 + 120 * (1 - light)) | 0},${(175 + 70 * (1 - light)) | 0},255,.9)`;
        ctx.beginPath(); ctx.moveTo(-gw + 2 * gw * k0, girdle); ctx.lineTo(-gw + 2 * gw * k1, girdle); ctx.lineTo(0, tip); ctx.fill();
      }
      ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 1.5 / wk;
      ctx.beginPath(); ctx.moveTo(-tw, top); ctx.lineTo(tw, top); ctx.lineTo(gw, girdle); ctx.lineTo(0, tip); ctx.lineTo(-gw, girdle); ctx.closePath(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-gw, girdle); ctx.lineTo(gw, girdle); ctx.stroke();
      ctx.restore();
      // 반사 반짝임과 마지막 짧은 빛 퍼짐 (강한 섬광은 쓰지 않음)
      const glint = Math.max(0, Math.sin(t * 18));
      ctx.globalAlpha = e * glint * 0.9; ctx.fillStyle = '#ffffff';
      star(ctx, cx + sc * 0.3 * wk, cy - sc * 0.25, u * 0.03);
      for (const p of s.sp) {
        const q = seg(t, 0.68, 1);
        if (q <= 0) continue;
        const d = u * p.sp * easeOut(q);
        ctx.globalAlpha = e * (1 - q); ctx.fillStyle = p.c;
        star(ctx, cx + Math.cos(p.a) * d, cy + Math.sin(p.a) * d, p.r);
      }
    },
  };

  // 15. 엔젤 윙: 날개가 펼쳐지고 흰 깃털이 흩날림, 가장자리 금빛
  FX.angelWings = {
    init: (w, h) => ({ feathers: Array.from({ length: 22 }, () => ({ x: rnd(0.15, 0.85) * w, y: rnd(-0.3, 0.3) * h, r: rnd(6, 11), v: rnd(0.25, 0.5), ph: rnd(0, TAU), d: rnd(0.3, 0.5) })) }),
    draw(ctx, t, s, w, h) {
      const cx = w / 2, cy = h * 0.45, u = Math.min(w, h), e = env(t);
      const open = easeOut(seg(t, 0.05, 0.5));
      glowDot(ctx, cx, cy, u * 0.18, 'rgba(255,236,170,.55)', e);
      for (const side of [-1, 1]) {
        ctx.save(); ctx.translate(cx + side * u * 0.03, cy); ctx.scale(side, 1); ctx.rotate(-0.35 + open * 0.35);
        // 세 줄의 깃털 (긴 깃털 → 짧은 덮깃)
        [[9, 0.42, '#FFFFFF'], [7, 0.3, '#FBF7EA'], [5, 0.18, '#FFFFFF']].forEach(([n, len, c], row) => {
          for (let i = 0; i < n; i++) {
            const k = i / (n - 1);
            const ang = (-0.9 + k * 1.5) * open;
            const L = u * len * (1 - k * 0.35);
            ctx.save(); ctx.rotate(-ang); ctx.translate(row * u * 0.015, 0);
            ctx.globalAlpha = e;
            ctx.shadowColor = 'rgba(242,193,78,.85)'; ctx.shadowBlur = 8;
            ctx.fillStyle = c;
            ctx.beginPath(); ctx.ellipse(L * 0.55, 0, L * 0.5, u * 0.022, 0, 0, TAU); ctx.fill();
            ctx.restore();
          }
        });
        ctx.restore();
      }
      ctx.shadowBlur = 0;
      for (const f of s.feathers) {
        const q = seg(t, f.d, 1);
        if (q <= 0) continue;
        const x = f.x + Math.sin(q * 6 + f.ph) * 18, y = f.y + q * h * f.v * 1.8;
        ctx.save(); ctx.translate(x, y); ctx.rotate(Math.sin(q * 5 + f.ph) * 0.8); ctx.globalAlpha = e * 0.95;
        ctx.fillStyle = '#FFFFFF'; ctx.shadowColor = 'rgba(242,193,78,.7)'; ctx.shadowBlur = 6;
        ctx.beginPath(); ctx.ellipse(0, 0, f.r * 0.35, f.r, 0, 0, TAU); ctx.fill(); ctx.restore();
      }
      ctx.shadowBlur = 0;
    },
  };

  // ---------- 재생기: 대기열, 동시 재생 1개, 중복 방지, 예외 처리, 종료 후 정리 ----------
  function createVipFxPlayer() {
    const queue = [];
    const played = new Set(); // 같은 후원 이벤트가 다시 와도 한 번만
    let playing = false;

    function play(job) {
      playing = true;
      const done = () => { playing = false; job.cv?.remove(); next(); };
      try {
        const id = FX[job.id] ? job.id : 'bluePop'; // 없는 효과는 기본 효과로
        const r = job.rect();
        const cv = document.createElement('canvas');
        cv.className = 'vipfx';
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        cv.width = Math.max(1, Math.round(r.width * dpr)); cv.height = Math.max(1, Math.round(r.height * dpr));
        cv.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;pointer-events:none;z-index:50;`;
        document.body.appendChild(cv);
        job.cv = cv;
        const ctx = cv.getContext('2d');
        ctx.scale(dpr, dpr);
        const st = FX[id].init(r.width, r.height);
        const ms = Math.max(1000, (job.duration || 3.5) * 1000);
        const start = performance.now();
        (function frame(now) {
          if (!cv.isConnected) return done();
          const t = Math.min(1, (now - start) / ms);
          try {
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.clearRect(0, 0, r.width, r.height);
            ctx.globalAlpha = 1; ctx.shadowBlur = 0;
            FX[id].draw(ctx, t, st, r.width, r.height);
          } catch (e) { console.error('VIP 효과 오류', id, e); return done(); }
          if (t < 1) requestAnimationFrame(frame); else done();
        })(start);
      } catch (e) { console.error('VIP 효과 시작 실패', e); done(); }
    }
    function next() { if (!playing && queue.length) play(queue.shift()); }
    return {
      // job: { key, id, duration, rect: () => DOMRect 비슷한 {left, top, width, height} }
      push(job, maxQueue = 3) {
        if (job.key) { if (played.has(job.key)) return false; played.add(job.key); if (played.size > 500) played.delete(played.values().next().value); }
        if (queue.length >= maxQueue) { console.warn('VIP 효과 대기열이 가득 차 건너뜁니다', job.id); return false; }
        queue.push(job);
        next();
        return true;
      },
      clear() { queue.length = 0; document.querySelectorAll('canvas.vipfx').forEach((c) => c.remove()); },
    };
  }

  const api = { FX, createVipFxPlayer, ids: Object.keys(FX) };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.VipFx = api;
})(typeof window !== 'undefined' ? window : globalThis);

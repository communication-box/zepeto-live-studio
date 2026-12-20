import React, { useEffect, useRef, useState, useCallback } from 'react';
import { useStore, patch, call, safe, assetUrl } from '../api';
import { Row, Color, Num, Select, Text, Toggle, AssetPick, UrlBox } from '../ui';

type El = any;
const uid = () => 'e' + Math.random().toString(36).slice(2, 9);
const MOD_COLOR: Record<string, string> = { chat: '#ff5fa2', donation: '#ffb300', gemGoal: '#00bfa5', entry: '#7c4dff', boost: '#40c4ff', ranking: '#ff7043', vip: '#ffd740', manager: '#536dfe' };
const RES: [string, string][] = [['1080x1920', '1080 × 1920 (제페토 9:16)'], ['720x1280', '720 × 1280 (9:16)'], ['1920x1080', '1920 × 1080 (가로)'], ['1280x720', '1280 × 720 (가로)'], ['custom', '사용자 지정']];

export default function Editor() {
  const saved = useStore((s) => s.settings.layout);
  const init = useStore((s) => s.init);
  const [layout, setLayout] = useState<any>(saved);
  const [selIds, setSelIds] = useState<string[]>([]);
  const [snap, setSnap] = useState(true);
  const [guides, setGuides] = useState<{ x?: number; y?: number }>({});
  const hist = useRef<{ past: any[]; future: any[] }>({ past: [], future: [] });
  const clip = useRef<El[]>([]);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.4);
  const saveTimer = useRef<any>(null);

  // 저장 (변경 후 0.3초 뒤 → OBS에 실시간 반영)
  const commit = useCallback((next: any, record = true) => {
    if (record) { hist.current.past.push(layout); if (hist.current.past.length > 100) hist.current.past.shift(); hist.current.future = []; }
    setLayout(next);
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => patch({ layout: next }), 300);
  }, [layout]);

  useEffect(() => {
    const fit = () => { if (wrapRef.current) setScale(Math.min((wrapRef.current.clientWidth - 20) / layout.width, (wrapRef.current.clientHeight - 20) / layout.height)); };
    fit();
    const ro = new ResizeObserver(fit);
    if (wrapRef.current) ro.observe(wrapRef.current);
    window.addEventListener('resize', fit);
    return () => { ro.disconnect(); window.removeEventListener('resize', fit); };
  }, [layout.width, layout.height]);

  const els: El[] = layout.elements;
  const sel = els.filter((e) => selIds.includes(e.id));
  const one = sel.length === 1 ? sel[0] : null;
  const update = (ids: string[], fn: (e: El) => El, record = true) => commit({ ...layout, elements: els.map((e) => (ids.includes(e.id) ? fn(e) : e)) }, record);
  const setProp = (k: string, v: any) => update(selIds, (e) => ({ ...e, [k]: v }));

  const undo = () => { const p = hist.current.past.pop(); if (!p) return; hist.current.future.push(layout); commit(p, false); };
  const redo = () => { const f = hist.current.future.pop(); if (!f) return; hist.current.past.push(layout); commit(f, false); };
  const remove = () => { commit({ ...layout, elements: els.filter((e) => !selIds.includes(e.id) || e.locked) }); setSelIds([]); };
  const copy = () => { clip.current = sel.map((e) => ({ ...e })); };
  const paste = () => {
    if (!clip.current.length) return;
    const g = uid();
    const add = clip.current.map((e) => ({ ...e, id: uid(), x: e.x + 30, y: e.y + 30, locked: false, group: e.group ? g : undefined }));
    commit({ ...layout, elements: [...els, ...add] });
    setSelIds(add.map((e) => e.id));
  };
  const addEl = (e: El) => { const el = { id: uid(), x: 100, y: 100, w: 400, h: 120, rotation: 0, opacity: 1, locked: false, hidden: false, ...e }; commit({ ...layout, elements: [...els, el] }); setSelIds([el.id]); };
  const reorder = (dir: number) => {
    if (!one) return;
    const i = els.findIndex((e) => e.id === one.id);
    const j = dir === 99 ? els.length - 1 : dir === -99 ? 0 : i + dir;
    if (j < 0 || j >= els.length) return;
    const arr = [...els];
    arr.splice(j, 0, arr.splice(i, 1)[0]);
    commit({ ...layout, elements: arr });
  };
  const group = () => { if (sel.length < 2) return; const g = uid(); update(selIds, (e) => ({ ...e, group: g })); };
  const ungroup = () => update(selIds, (e) => ({ ...e, group: undefined }));
  const align = (how: string) => {
    const box = sel.length > 1
      ? { x: Math.min(...sel.map((e) => e.x)), y: Math.min(...sel.map((e) => e.y)), r: Math.max(...sel.map((e) => e.x + e.w)), b: Math.max(...sel.map((e) => e.y + e.h)) }
      : { x: 0, y: 0, r: layout.width, b: layout.height };
    update(selIds, (e) => ({
      ...e,
      ...(how === 'left' && { x: box.x }), ...(how === 'right' && { x: box.r - e.w }), ...(how === 'center' && { x: Math.round((box.x + box.r) / 2 - e.w / 2) }),
      ...(how === 'top' && { y: box.y }), ...(how === 'bottom' && { y: box.b - e.h }), ...(how === 'middle' && { y: Math.round((box.y + box.b) / 2 - e.h / 2) }),
    }));
  };

  // 키보드 단축키
  useEffect(() => {
    const k = (ev: KeyboardEvent) => {
      if ((ev.target as HTMLElement).closest('input,textarea,select')) return;
      const ctrl = ev.ctrlKey || ev.metaKey;
      if (ctrl && ev.key.toLowerCase() === 'z') { ev.preventDefault(); ev.shiftKey ? redo() : undo(); }
      else if (ctrl && ev.key.toLowerCase() === 'y') { ev.preventDefault(); redo(); }
      else if (ctrl && ev.key.toLowerCase() === 'c') copy();
      else if (ctrl && ev.key.toLowerCase() === 'v') paste();
      else if (ev.key === 'Delete') remove();
      else if (ev.key.startsWith('Arrow') && selIds.length) {
        ev.preventDefault();
        const d = ev.shiftKey ? 10 : 1;
        const dx = ev.key === 'ArrowLeft' ? -d : ev.key === 'ArrowRight' ? d : 0;
        const dy = ev.key === 'ArrowUp' ? -d : ev.key === 'ArrowDown' ? d : 0;
        update(selIds, (e) => (e.locked ? e : { ...e, x: e.x + dx, y: e.y + dy }));
      }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  // 드래그 이동 / 크기 조절
  const startDrag = (ev: React.MouseEvent, el: El, mode: 'move' | 'resize') => {
    ev.stopPropagation();
    let ids = selIds;
    const groupIds = el.group ? els.filter((e) => e.group === el.group).map((e) => e.id) : [el.id];
    if (ev.shiftKey) ids = selIds.includes(el.id) ? selIds.filter((i) => !groupIds.includes(i)) : [...selIds, ...groupIds];
    else if (!selIds.includes(el.id)) ids = groupIds;
    setSelIds(ids);
    if (el.locked) return;
    const sx = ev.clientX, sy = ev.clientY;
    const start = els.filter((e) => ids.includes(e.id)).map((e) => ({ ...e }));
    const before = layout;
    let moved = false;
    const grid = (v: number) => (snap ? Math.round(v / 10) * 10 : Math.round(v));
    const mm = (m: MouseEvent) => {
      const dx = (m.clientX - sx) / scale, dy = (m.clientY - sy) / scale;
      if (Math.abs(dx) + Math.abs(dy) > 1) moved = true;
      const g: any = {};
      const next = els.map((e) => {
        const s0 = start.find((s) => s.id === e.id);
        if (!s0 || e.locked) return e;
        if (mode === 'resize') return { ...e, w: Math.max(20, grid(s0.w + dx)), h: Math.max(20, grid(s0.h + dy)) };
        let x = grid(s0.x + dx), y = grid(s0.y + dy);
        if (snap) { // 화면 중앙 가이드
          if (Math.abs(x + e.w / 2 - layout.width / 2) < 12) { x = Math.round(layout.width / 2 - e.w / 2); g.x = layout.width / 2; }
          if (Math.abs(y + e.h / 2 - layout.height / 2) < 12) { y = Math.round(layout.height / 2 - e.h / 2); g.y = layout.height / 2; }
        }
        return { ...e, x, y };
      });
      setGuides(g);
      setLayout({ ...layout, elements: next });
    };
    const mu = () => {
      window.removeEventListener('mousemove', mm);
      window.removeEventListener('mouseup', mu);
      setGuides({});
      if (!moved) return;
      setLayout((cur: any) => {
        hist.current.past.push(before); hist.current.future = [];
        clearTimeout(saveTimer.current);
        saveTimer.current = setTimeout(() => patch({ layout: cur }), 100);
        return cur;
      });
    };
    window.addEventListener('mousemove', mm);
    window.addEventListener('mouseup', mu);
  };

  // 제페토 라이브 9:16 세로 기본 배치로 바꾸기: 모듈은 세로 기본 위치로, 직접 추가한 요소는 화면 안으로 비율 이동
  const toVertical = () => {
    const V = init.verticalLayout;
    if (!V || !window.confirm('모듈을 제페토 라이브 세로(1080×1920) 기본 위치로 다시 배치할까요?\n직접 추가한 텍스트·이미지는 화면 안으로 옮겨집니다. 실행 취소로 되돌릴 수 있습니다.')) return;
    const pos: Record<string, any> = Object.fromEntries(V.elements.map((e: El) => [e.module, e]));
    const sx = V.width / layout.width, sy = V.height / layout.height;
    const elements = els.map((e) => {
      if (e.type === 'module' && pos[e.module]) { const p = pos[e.module]; return { ...e, x: p.x, y: p.y, w: p.w, h: p.h, rotation: 0 }; }
      const w = Math.min(e.w, V.width), h = Math.min(e.h, V.height);
      return { ...e, w, h, x: Math.max(0, Math.min(Math.round(e.x * sx), V.width - w)), y: Math.max(0, Math.min(Math.round(e.y * sy), V.height - h)) };
    });
    for (const p of V.elements) if (!elements.some((e) => e.type === 'module' && e.module === p.module)) elements.push({ ...p, id: uid() });
    commit({ ...layout, width: V.width, height: V.height, elements });
  };
  const isVertical = layout.width === 1080 && layout.height === 1920;

  const resVal = RES.some(([v]) => v === `${layout.width}x${layout.height}`) ? `${layout.width}x${layout.height}` : 'custom';
  const usedModules = new Set(els.filter((e) => e.type === 'module').map((e) => e.module));

  return (
    <>
    <div className="page-head"><div><h2>오버레이 편집기</h2><p className="muted">방송 화면에 표시할 모듈과 요소의 위치·크기를 편집합니다.</p></div></div>
    <div className="editor">
      <div className="ed-left">
        <h4>요소 추가</h4>
        <div className="btn-grid two">
          <button onClick={() => addEl({ type: 'text', text: '텍스트', fontSize: 48, color: '#ffffff', bold: true, stroke: true, w: 500, h: 80 })}>텍스트</button>
          <button onClick={async () => { const r: any = await safe(call('asset:add')); if (r?.[0]) addEl({ type: 'image', src: r[0].url, w: 300, h: 300 }); }}>이미지/GIF</button>
          <button onClick={() => addEl({ type: 'shape', fill: 'rgba(255,95,162,0.35)', radius: 24, w: 400, h: 200 })}>도형</button>
          <button onClick={() => addEl({ type: 'shape', fill: 'rgba(0,0,0,0.35)', radius: 0, x: 0, y: 0, w: layout.width, h: layout.height })}>배경</button>
          <button onClick={() => addEl({ type: 'text', text: '★', fontSize: 80, color: '#ffd54f', w: 120, h: 120, anim: 'pulse' })}>아이콘</button>
          <button onClick={() => addEl({ type: 'particles', kind: 'hearts', x: 0, y: 0, w: layout.width, h: layout.height })}>파티클 효과</button>
        </div>
        <h4>모듈</h4>
        <div className="btn-grid two">
          {init.modules.map((m: any) => <button key={m.id} disabled={usedModules.has(m.id)} onClick={() => addEl({ type: 'module', module: m.id, w: 480, h: 300 })}>{m.name}</button>)}
        </div>
        <h4>레이어</h4>
        <div className="layers">
          {[...els].reverse().map((e) => (
            <div key={e.id} className={`layer ${selIds.includes(e.id) ? 'sel' : ''}`} onClick={(ev) => setSelIds(ev.shiftKey ? [...selIds, e.id] : [e.id])}>
              <span className="sw" style={{ background: e.type === 'module' ? MOD_COLOR[e.module] : '#888' }} />
              <span className="nm">{e.type === 'module' ? init.modules.find((m: any) => m.id === e.module)?.name : e.type === 'text' ? `텍스트: ${e.text}` : { image: '이미지', shape: '도형', particles: '파티클' }[e.type as string]}{e.group ? ' ⛓' : ''}</span>
              <button title="숨기기" onClick={(ev) => { ev.stopPropagation(); update([e.id], (x) => ({ ...x, hidden: !x.hidden })); }}>{e.hidden ? '◌' : '●'}</button>
              <button title="잠금" onClick={(ev) => { ev.stopPropagation(); update([e.id], (x) => ({ ...x, locked: !x.locked })); }}>{e.locked ? '🔒' : '🔓'}</button>
            </div>
          ))}
        </div>
      </div>

      <div className="ed-center">
        <div className="ed-toolbar">
          <Select value={resVal} onChange={(v) => { if (v !== 'custom') { const [w, h] = v.split('x').map(Number); commit({ ...layout, width: w, height: h }); } }} options={RES} />
          <span className="inline small-inputs"><input type="number" value={layout.width} onChange={(e) => commit({ ...layout, width: Math.max(100, Number(e.target.value)) })} />×<input type="number" value={layout.height} onChange={(e) => commit({ ...layout, height: Math.max(100, Number(e.target.value)) })} /></span>
          <button className={isVertical ? '' : 'primary'} onClick={toVertical} title="제페토 라이브 9:16 세로 화면에 맞게 모듈을 다시 배치합니다">9:16 세로 기본 배치</button>
          <button onClick={undo} title="Ctrl+Z">실행 취소</button><button onClick={redo} title="Ctrl+Y">다시 실행</button>
          <button onClick={copy}>복사</button><button onClick={paste}>붙여넣기</button><button onClick={remove}>삭제</button>
          <button onClick={group} disabled={sel.length < 2}>그룹</button><button onClick={ungroup} disabled={!sel.some((e) => e.group)}>그룹 해제</button>
          <span className="inline">스냅 <Toggle value={snap} onChange={setSnap} /></span>
        </div>
        <div className="ed-canvas-wrap" ref={wrapRef} onMouseDown={() => setSelIds([])}>
          <div className="ed-canvas" style={{ width: layout.width * scale, height: layout.height * scale }}>
            <div style={{ width: layout.width, height: layout.height, transform: `scale(${scale})`, transformOrigin: '0 0', position: 'relative' }}>
              {els.map((e) => (
                <div key={e.id} className={`ed-el ${selIds.includes(e.id) ? 'sel' : ''} ${e.locked ? 'locked' : ''} ${e.hidden ? 'hid' : ''}`}
                  style={{ left: e.x, top: e.y, width: e.w, height: e.h, transform: `rotate(${e.rotation || 0}deg)`, opacity: e.hidden ? 0.15 : e.opacity }}
                  onMouseDown={(ev) => startDrag(ev, e, 'move')}>
                  {e.type === 'module' && <div className="ed-mod" style={{ borderColor: MOD_COLOR[e.module], background: MOD_COLOR[e.module] + '33' }}><b>{init.modules.find((m: any) => m.id === e.module)?.name}</b></div>}
                  {e.type === 'text' && <div style={{ color: e.color, fontSize: e.fontSize, fontWeight: e.bold ? 800 : 400, width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: e.align || 'flex-start', whiteSpace: 'pre-wrap', fontFamily: e.font, textShadow: e.stroke ? '0 0 4px rgba(0,0,0,.8)' : undefined }}>{e.text}</div>}
                  {e.type === 'image' && <img src={assetUrl(e.src)} style={{ width: '100%', height: '100%', objectFit: 'contain' }} draggable={false} alt="" />}
                  {e.type === 'shape' && <div style={{ width: '100%', height: '100%', background: e.fill, borderRadius: e.radius, border: e.borderWidth ? `${e.borderWidth}px solid ${e.borderColor}` : undefined }} />}
                  {e.type === 'particles' && <div className="ed-mod" style={{ borderColor: '#aaa', background: 'rgba(255,255,255,.05)' }}><b>파티클: {{ hearts: '하트', stars: '별', snow: '눈' }[e.kind as string]}</b></div>}
                  {selIds.includes(e.id) && !e.locked && <div className="handle" onMouseDown={(ev) => startDrag(ev, e, 'resize')} />}
                </div>
              ))}
              {guides.x !== undefined && <div className="guide v" style={{ left: guides.x }} />}
              {guides.y !== undefined && <div className="guide h" style={{ top: guides.y }} />}
            </div>
          </div>
        </div>
        <div className="ed-foot"><span className="muted">편집 내용은 자동 저장되어 OBS 통합 오버레이에 바로 반영됩니다.</span><UrlBox path="all" /></div>
      </div>

      <div className="ed-right">
        <h4>속성</h4>
        {sel.length === 0 && <p className="muted small">요소를 선택하세요. Shift+클릭으로 여러 개를 선택할 수 있습니다.</p>}
        {sel.length > 0 && (
          <>
            <div className="btn-grid three">
              {[['left', '왼쪽'], ['center', '가운데'], ['right', '오른쪽'], ['top', '위'], ['middle', '중간'], ['bottom', '아래']].map(([k, l]) => <button key={k} onClick={() => align(k)}>{l}</button>)}
            </div>
            <div className="btn-grid two">
              <button onClick={() => reorder(99)} disabled={!one}>맨 앞으로</button><button onClick={() => reorder(1)} disabled={!one}>앞으로</button>
              <button onClick={() => reorder(-1)} disabled={!one}>뒤로</button><button onClick={() => reorder(-99)} disabled={!one}>맨 뒤로</button>
            </div>
          </>
        )}
        {one && (
          <div className="props">
            <Row label="X"><input type="number" value={one.x} onChange={(e) => setProp('x', Number(e.target.value))} /></Row>
            <Row label="Y"><input type="number" value={one.y} onChange={(e) => setProp('y', Number(e.target.value))} /></Row>
            <Row label="너비"><input type="number" value={one.w} onChange={(e) => setProp('w', Math.max(10, Number(e.target.value)))} /></Row>
            <Row label="높이"><input type="number" value={one.h} onChange={(e) => setProp('h', Math.max(10, Number(e.target.value)))} /></Row>
            <Row label="회전"><Num value={one.rotation || 0} min={-180} max={180} onChange={(v) => setProp('rotation', v)} /></Row>
            <Row label="투명도"><Num value={one.opacity ?? 1} min={0} max={1} step={0.05} onChange={(v) => setProp('opacity', v)} /></Row>
            <Row label="애니메이션"><Select value={one.anim || 'none'} onChange={(v) => setProp('anim', v)} options={[['none', '없음'], ['float', '둥실둥실'], ['pulse', '두근두근'], ['spin', '회전'], ['blink', '깜빡임']]} /></Row>
            {one.type === 'text' && <>
              <Row label="내용"><textarea rows={2} value={one.text} onChange={(e) => setProp('text', e.target.value)} /></Row>
              <Row label="색상"><Color value={one.color} onChange={(v) => setProp('color', v)} /></Row>
              <Row label="글자 크기"><Num value={one.fontSize} min={8} max={300} onChange={(v) => setProp('fontSize', v)} /></Row>
              <Row label="굵게"><Toggle value={!!one.bold} onChange={(v) => setProp('bold', v)} /></Row>
              <Row label="외곽 그림자"><Toggle value={!!one.stroke} onChange={(v) => setProp('stroke', v)} /></Row>
              <Row label="정렬"><Select value={one.align || 'flex-start'} onChange={(v) => setProp('align', v)} options={[['flex-start', '왼쪽'], ['center', '가운데'], ['flex-end', '오른쪽']]} /></Row>
              <Row label="글꼴"><Text value={one.font || ''} placeholder="기본 테마 글꼴" onChange={(v) => setProp('font', v)} /></Row>
            </>}
            {one.type === 'image' && <Row label="이미지"><AssetPick value={one.src} onChange={(v) => setProp('src', v)} /></Row>}
            {one.type === 'shape' && <>
              <Row label="채우기"><Color value={one.fill} onChange={(v) => setProp('fill', v)} /></Row>
              <Row label="모서리"><Num value={one.radius || 0} min={0} max={500} onChange={(v) => setProp('radius', v)} /></Row>
              <Row label="테두리 두께"><Num value={one.borderWidth || 0} min={0} max={30} onChange={(v) => setProp('borderWidth', v)} /></Row>
              <Row label="테두리 색"><Color value={one.borderColor || '#ffffff'} onChange={(v) => setProp('borderColor', v)} /></Row>
            </>}
            {one.type === 'particles' && <Row label="종류"><Select value={one.kind} onChange={(v) => setProp('kind', v)} options={[['hearts', '하트'], ['stars', '별'], ['snow', '눈']]} /></Row>}
            <Row label="잠금"><Toggle value={!!one.locked} onChange={(v) => setProp('locked', v)} /></Row>
            <Row label="숨기기"><Toggle value={!!one.hidden} onChange={(v) => setProp('hidden', v)} /></Row>
          </div>
        )}
      </div>
    </div>
    </>
  );
}

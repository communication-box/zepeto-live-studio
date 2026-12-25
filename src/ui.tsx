import React, { useEffect, useState } from 'react';
import { call, safe, assetUrl, useStore, overlayUrl, patch, toast } from './api';

// 프로그램에 포함된 글꼴 (설치하지 않아도 방송 화면에 그대로 나온다)
export const FONT_OPTIONS: [string, string][] = [
  ['Pretendard, "Malgun Gothic", sans-serif', '프리텐다드'], ['"Malgun Gothic", sans-serif', '맑은 고딕'], ['"Nanum Gothic", "Malgun Gothic", sans-serif', '나눔고딕'],
  ['"Nanum Pen Script", "Malgun Gothic", cursive', '나눔손글씨 펜'], ['"Jua", "Malgun Gothic", sans-serif', '주아'], ['"Nanum Myeongjo", serif', '나눔명조'], ['"Consolas", "Malgun Gothic", monospace', '고정폭'],
];

// 연한 배지에는 진한 글자 (오버레이와 같은 규칙)
export const badgeInk = (hex: string) => {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || '');
  return m && parseInt(m[1], 16) * 0.299 + parseInt(m[2], 16) * 0.587 + parseInt(m[3], 16) * 0.114 > 150 ? '#3a3a4a' : '#ffffff';
};

export const Card = ({ title, children, right }: { title?: string; children: any; right?: any }) => (
  <section className="card">
    {title && <header><h3>{title}</h3>{right}</header>}
    {children}
  </section>
);

export const Row = ({ label, children, hint }: { label: string; children: any; hint?: string }) => (
  <label className="row">
    <span className="lbl">{label}{hint && <small>{hint}</small>}</span>
    <span className="ctl">{children}</span>
  </label>
);

export const Toggle = ({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) => (
  <button type="button" className={`toggle ${value ? 'on' : ''}`} onClick={() => onChange(!value)} aria-pressed={value}><i /></button>
);

export const Color = ({ value, onChange }: { value: string; onChange: (v: string) => void }) => {
  const hex = /^#[0-9a-f]{6}$/i.test(value || '') ? value : '#ffffff';
  return (
    <span className="color">
      <input type="color" value={hex} onChange={(e) => onChange(e.target.value)} />
      <input type="text" value={value || ''} onChange={(e) => onChange(e.target.value)} />
    </span>
  );
};

export const Num = ({ value, onChange, min, max, step = 1 }: { value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number }) => (
  <span className="num">
    <input type="range" min={min} max={max} step={step} value={value ?? 0} onChange={(e) => onChange(Number(e.target.value))} />
    <input type="number" min={min} max={max} step={step} value={value ?? 0} onChange={(e) => onChange(Number(e.target.value))} />
  </span>
);

export const Select = ({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: [string, string][] }) => (
  <select value={value} onChange={(e) => onChange(e.target.value)}>
    {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
  </select>
);

export const Text = ({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) => (
  <input type="text" value={value ?? ''} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
);

// 에셋(이미지/효과음) 선택기
export function AssetPick({ value, onChange, kind = 'image' }: { value: string; onChange: (v: string) => void; kind?: 'image' | 'sound' }) {
  const [list, setList] = useState<any[]>([]);
  const load = () => call('asset:list').then(setList);
  useEffect(() => { load(); }, []);
  const ok = (n: string) => (kind === 'sound' ? /\.(mp3|wav|ogg)$/i.test(n) : /\.(png|gif|jpe?g|webp)$/i.test(n));
  return (
    <span className="asset">
      <select value={value || ''} onChange={(e) => onChange(e.target.value)}>
        <option value="">없음</option>
        {list.filter((a) => ok(a.name)).map((a) => <option key={a.name} value={a.url}>{a.name.replace(/^\d+-/, '')}</option>)}
      </select>
      <button type="button" onClick={async () => { const r = await safe(call('asset:add')); await load(); if (r && r[0] && ok(r[0].name)) onChange(r[0].url); }}>파일 추가</button>
      {kind === 'sound' && value && <button type="button" onClick={() => new Audio(assetUrl(value)).play().catch(() => {})}>▶</button>}
      {kind === 'image' && value && <img src={assetUrl(value)} alt="" />}
    </span>
  );
}

export function UrlBox({ path }: { path: string }) {
  const url = overlayUrl(path);
  return (
    <span className="urlbox">
      <code>{url}</code>
      <button type="button" onClick={() => safe(call('clipboard', url), 'URL을 복사했습니다')}>복사</button>
    </span>
  );
}

export function Preview({ path, height = 300 }: { path: string; height?: number }) {
  const port = useStore((s) => s.settings?.port);
  const layout = useStore((s) => s.settings?.layout);
  // 통합 오버레이는 실제 방송 화면 비율(기본 9:16 세로)과 같은 틀로 보여준다
  const ratio = path === 'all' && layout?.width && layout?.height ? layout.width / layout.height : 0;
  return (
    <div className={`preview${ratio ? ' fit' : ''}`} style={ratio ? { height, width: Math.round(height * ratio) } : { height }}>
      <iframe title="preview" src={`http://127.0.0.1:${port}/overlay/${path}?preview=1`} />
    </div>
  );
}

export function ModuleHeader({ id, path, title, desc }: { id: string; path: string; title: string; desc?: string }) {
  const settings = useStore((s) => s.settings);
  const on = settings.modules[id]?.enabled !== false;
  return (
    <div className="page-head">
      <div>
        <h2>{title}</h2>
        {desc && <p className="muted">{desc}</p>}
      </div>
      <div className="head-right">
        <span className="muted">모듈 사용</span>
        <Toggle value={on} onChange={(v) => patch({ modules: { [id]: { enabled: v } } })} />
        <UrlBox path={path} />
      </div>
    </div>
  );
}

// 모듈별 색상: 비워 둔 색은 전체 테마 색을 따른다. 바꾼 색은 이 모듈에만 적용된다.
const EXTRA_COLOR: Record<string, string> = { track: 'rgba(0,0,0,0.15)', pct: '#ffffff' };
export function ModuleColors({ id, fields, children }: { id: string; fields: [string, string, string?][]; children?: any }) {
  const d = useStore((s) => s.settings.design);
  const own = d.moduleThemes?.[id]?.colors || {};
  const value = (k: string) => own[k] ?? d.colors[k] ?? EXTRA_COLOR[k] ?? '';
  const set = (k: string, v: string) => patch({ design: { moduleThemes: { [id]: { colors: { [k]: v, ...(k === 'accent' ? { ink: v } : {}) } } } } });
  const init = useStore((s) => s.init);
  const custom = Object.keys(own).length > 0;
  return (
    <Card title="색상" right={custom && <button className="ghost" onClick={() => safe(call('design:resetModuleColors', id), '테마 기본 색으로 되돌렸습니다')}>테마 색으로 되돌리기</button>}>
      <p className="muted small">색 테마를 누르면 이 모듈의 색이 한 번에 맞춰집니다.</p>
      {['light', 'dark'].map((g) => (
        <div key={g} className="hues">
          {Object.keys(init.themes).filter((t) => init.themeInfo[t].group === g).map((t) => (
            <button key={t} type="button" title={init.themes[t]} aria-label={init.themes[t]} className={d.moduleThemes?.[id]?.themeId === t ? 'active' : ''} style={{ background: init.themeInfo[t].swatch[g === 'dark' ? 0 : 1], borderColor: init.themeInfo[t].swatch[1] }} onClick={() => safe(call('theme:apply', t, id), `${init.themes[t]} 색을 적용했습니다`)} />
          ))}
        </div>
      ))}
      {fields.map(([k, label, hint]) => <Row key={k} label={label} hint={hint}><Color value={value(k)} onChange={(v) => set(k, v)} /></Row>)}
      {children}
      <p className="muted small">여기서 바꾼 색은 이 모듈에만 적용됩니다. 테마 관리에서 전체 테마를 적용하면 테마 색으로 다시 맞춰집니다.</p>
    </Card>
  );
}

// 예전 버전에서 저장된 "명조 계열"("Malgun Gothic", serif)은 나눔명조로 보여 준다
export function FontSelect({ value, onChange, allowDefault }: { value: string; onChange: (v: string) => void; allowDefault?: boolean }) {
  const v = value === '"Malgun Gothic", serif' ? '"Nanum Myeongjo", serif' : value || '';
  const opts: [string, string][] = [...(allowDefault ? [['', '테마 기본 글꼴'] as [string, string]] : []), ...FONT_OPTIONS];
  if (v && !opts.some(([k]) => k === v)) opts.push([v, v]);
  return <Select value={v} onChange={onChange} options={opts} />;
}

// 모듈별 글씨 두께. 정하지 않으면 실시간 채팅과 같은 보통(400) 두께로 나온다.
const WEIGHTS: [string, string][] = [['300', '얇게'], ['400', '보통 (실시간 채팅과 같음)'], ['500', '중간'], ['600', '약간 굵게'], ['700', '굵게'], ['900', '아주 굵게']];
const WEIGHT_MODULES = ['donation', 'gemGoal', 'entry', 'boost', 'ranking', 'luckyDrop'];
export function ModuleFontWeight({ id, note }: { id: string; note?: string }) {
  const own = useStore((s) => s.settings.design.fontWeights) || {};
  const value = own[id] ?? 400;
  const save = (ids: string[], v: number) => patch({ design: { fontWeights: Object.fromEntries(ids.map((m) => [m, v])) } });
  return (
    <Card title="글씨 두께">
      <Row label="두께"><Select value={String(value)} onChange={(v) => save([id], Number(v))} options={WEIGHTS} /></Row>
      <Row label="다른 모듈에도 적용" hint="실시간 채팅은 바뀌지 않음"><button type="button" onClick={() => safe(Promise.resolve(save(WEIGHT_MODULES, value)), '모든 모듈의 글씨 두께를 맞췄습니다')}>모든 모듈을 이 두께로</button></Row>
      <p className="muted small">{note ? note + ' ' : ''}프리텐다드는 모든 단계가 다르게 보입니다. 다른 글꼴은 가지고 있는 두께 중 가까운 것으로 나와 일부 단계가 같게 보일 수 있습니다.</p>
    </Card>
  );
}

// 채팅·입장·부스트가 나오는 방향. 고른 쪽에 붙어서 그쪽에서 나온다
export function SideRow({ value, onChange, box, first, hint }: { value: string; onChange: (v: string) => void; box: string; first?: string; hint?: string }) {
  const layout = useStore((s) => s.settings.layout);
  const el = layout.elements.find((e: any) => e.type === 'module' && e.module === box && !e.hidden);
  const now = el && (el.x + el.w / 2 <= layout.width / 2 ? 'left' : 'right');
  const opts: [string, string][] = [...(first ? [['', first] as [string, string]] : []), ['left', '← 왼쪽'], ['right', '오른쪽 →']];
  const ko = value === 'right' ? '오른쪽' : '왼쪽';
  const move = async () => {
    const r = await safe(call('layout:toSide', box, value));
    if (r) toast(r.overlap ? '옮겼습니다. 다른 상자와 겹치니 오버레이 편집기에서 위치를 확인하세요' : r.moved.length > 1 ? '옮겼습니다. 겹치지 않게 다른 상자도 반대쪽으로 옮겼습니다' : '옮겼습니다', 'ok');
  };
  return (
    <>
      <Row label="나오는 방향" hint={hint}><span className="inline">{opts.map(([v, l]) => <button key={v} type="button" aria-pressed={value === v} className={value === v ? 'active' : ''} onClick={() => onChange(v)}>{l}</button>)}</span></Row>
      {value && now && now !== value && <div className="warnbox small">통합 오버레이에서는 이 모듈의 상자가 화면 {now === 'left' ? '왼쪽' : '오른쪽'}에 있어, 그 상자의 {ko} 끝에서 나옵니다. <button type="button" onClick={move}>상자를 {ko}으로 옮기기</button></div>}
    </>
  );
}

import React, { useEffect, useState } from 'react';
import { call, safe, assetUrl, useStore, overlayUrl, patch } from './api';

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

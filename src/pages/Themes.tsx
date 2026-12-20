import React, { useState } from 'react';
import { useStore, call, safe } from '../api';
import { Card, Row, Select, Color, Preview } from '../ui';
import { setDesign } from './Chat';

const SWATCH: Record<string, string[]> = {
  blue: ['#EAF1FF', '#648FF5', '#3458B8'], pink: ['#fff0f6', '#ff5fa2', '#ffb300'], cyber: ['#0a0a12', '#00f0ff', '#ff2bd6'], minimal: ['#ffffff', '#222222', '#c49b2b'],
  pastel: ['#f7f3ff', '#9ad0ec', '#f2b880'], christmas: ['#0f3d2e', '#c62828', '#ffd54f'], moon: ['#10142b', '#c9d6ff', '#ffe8a3'], fantasy: ['#1d0b33', '#b388ff', '#ffd740'],
};

export default function Themes() {
  const init = useStore((s) => s.init);
  const d = useStore((s) => s.settings.design);
  const [target, setTarget] = useState('');
  const apply = (id: string) => safe(call('theme:apply', id, target || undefined), `${init.themes[id]} 테마를 ${target ? '선택한 모듈에' : '전체에'} 적용했습니다`);
  return (
    <div className="col">
      <div className="page-head"><div><h2>테마 관리</h2><p className="muted">테마를 적용하면 관련 모듈의 색상, 글꼴, VIP·매니저 색상이 한 번에 바뀝니다. 직접 쓴 문구와 효과음은 유지됩니다.</p></div></div>
      <Card title="테마 프리셋" right={<span className="inline">적용 대상 <Select value={target} onChange={setTarget} options={[['', '전체 모듈'], ...init.modules.map((m: any) => [m.id, m.name] as [string, string])]} /></span>}>
        <div className="themes">
          {Object.entries(init.themes).map(([id, name]: any) => (
            <button key={id} className={`theme ${d.themeId === id ? 'active' : ''}`} onClick={() => apply(id)}>
              <span className="sw">{SWATCH[id].map((c) => <i key={c} style={{ background: c }} />)}</span>{name}
            </button>
          ))}
        </div>
        {target && d.moduleThemes?.[target] && <button className="ghost" onClick={() => { const mt = { ...d.moduleThemes }; delete mt[target]; setDesign({ moduleThemes: null }).then(() => setDesign({ moduleThemes: mt })); }}>이 모듈의 개별 테마 해제</button>}
      </Card>
      <div className="grid2">
        <Card title="사용자 커스텀 색상">
          <Row label="강조 색상"><Color value={d.colors.accent} onChange={(v) => setDesign({ colors: { accent: v }, themeId: 'custom' })} /></Row>
          <Row label="글자 색상"><Color value={d.colors.text} onChange={(v) => setDesign({ colors: { text: v }, themeId: 'custom' })} /></Row>
          <Row label="닉네임 색상"><Color value={d.colors.nick} onChange={(v) => setDesign({ colors: { nick: v }, themeId: 'custom' })} /></Row>
          <Row label="패널 배경"><Color value={d.colors.panel} onChange={(v) => setDesign({ colors: { panel: v }, themeId: 'custom' })} /></Row>
          <Row label="테두리"><Color value={d.colors.border} onChange={(v) => setDesign({ colors: { border: v }, themeId: 'custom' })} /></Row>
        </Card>
        <Card title="미리보기"><Preview path="all" height={420} /></Card>
      </div>
      <Card title="테마 저장 및 공유 (.zls-theme)">
        <p className="muted">현재 디자인, 레이아웃, VIP·매니저 배지와 연출, 사용 중인 이미지·GIF·효과음을 하나의 파일로 저장합니다. 가져올 때 파일 형식을 검사합니다.</p>
        <div className="inline">
          <button className="primary" onClick={async () => { const p = await safe(call('theme:export')); if (p) safe(Promise.resolve(p), '테마 파일을 저장했습니다'); }}>테마 내보내기</button>
          <button onClick={async () => { const n = await safe(call('theme:import')); if (n) safe(Promise.resolve(n), `"${n}" 테마를 가져왔습니다`); }}>테마 가져오기</button>
        </div>
      </Card>
    </div>
  );
}

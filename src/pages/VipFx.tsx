import React, { useEffect, useState } from 'react';
import { useStore, call, safe, toast } from '../api';
import { Card, Row, Num, Select, Toggle, Preview } from '../ui';
import { setDesign } from './Chat';

type Fx = { id: string; name: string; color: string; desc: string; duration: number };

// VIP별 효과 지정: 기존 VIP 목록(시청자 기록의 개별 디자인 custom.vipFx)에 저장한다
function PerVip({ list }: { list: Fx[] }) {
  const [vips, setVips] = useState<any[]>([]);
  const load = () => call('viewers:list', { role: 'vip', sort: 'nickname' }).then(setVips);
  useEffect(() => { load(); }, []);
  const custom = (v: any) => { try { return JSON.parse(v.custom || '{}'); } catch { return {}; } };
  const set = async (v: any, id: string) => {
    const c = custom(v);
    if (id) c.vipFx = id; else delete c.vipFx;
    await safe(call('viewers:update', v.key, { custom: c }), id ? `${v.nickname}님에게 효과를 지정했습니다` : `${v.nickname}님의 지정 효과를 해제했습니다`);
    load();
  };
  return (
    <Card title={`VIP별 후원 효과 (${vips.length}명)`}>
      {vips.length === 0 ? <p className="muted small">등록된 VIP가 없습니다. VIP 관리에서 먼저 VIP를 지정하세요.</p> : (
        <table>
          <thead><tr><th>VIP</th><th>후원 시 효과</th></tr></thead>
          <tbody>{vips.map((v) => (
            <tr key={v.key}>
              <td>{v.nickname}</td>
              <td><Select value={custom(v).vipFx || ''} onChange={(id) => set(v, id)} options={[['', '설정 따름 (기본·랜덤)'], ...list.map((f) => [f.id, f.name] as [string, string])]} /></td>
            </tr>
          ))}</tbody>
        </table>
      )}
      <p className="muted small">효과는 VIP 후원에만 나옵니다. VIP마다 다른 효과를 고를 수 있고, "설정 따름"이면 아래 재생 방식(기본 효과 또는 랜덤)을 따릅니다. 지정한 효과를 꺼 두면 그 VIP도 설정을 따릅니다. VIP 관리 목록에서도 바로 고를 수 있습니다.</p>
    </Card>
  );
}

export default function VipFxPage() {
  const init = useStore((s) => s.init);
  const c = useStore((s) => s.settings.design.vipFx) || {};
  const list: Fx[] = init.vipFx || [];
  const set = (p: any) => setDesign({ vipFx: p });
  const setFx = (id: string, p: any) => set({ effects: { [id]: p } });
  const on = (id: string) => c.effects?.[id]?.enabled !== false;
  const enabledList = list.filter((f) => on(f.id));
  const preview = (id: string) => safe(call('vipfx:preview', id));

  return (
    <div className="col">
      <div className="page-head">
        <div><h2>VIP 후원 효과</h2><p className="muted">VIP 관리에 등록된 VIP가 후원했을 때만, 후원 알림 바깥 여백을 작은 입자로 꾸밉니다. 후원 알림 상자 안(그림·닉네임·후원명·젬)은 보호 영역이라 장식이 겹치지 않습니다. 일반 시청자 후원은 기존 후원 알림 그대로입니다.</p></div>
        <div className="head-right"><span className="muted">효과 사용</span><Toggle value={c.enabled !== false} onChange={(v) => set({ enabled: v })} /></div>
      </div>
      <PerVip list={list} />
      <div className="grid2">
        <Card title="재생 방식">
          <Row label="효과 고르기"><span className="inline">{([['default', '기본 효과'], ['random', '랜덤 (켜진 효과 중)']] as [string, string][]).map(([v, l]) => (
            <button key={v} type="button" className={(c.mode || 'default') === v ? 'active' : ''} onClick={() => set({ mode: v })}>{l}</button>
          ))}</span></Row>
          <Row label="기본 효과"><Select value={c.defaultId || 'bluePop'} onChange={(v) => set({ defaultId: v })} options={list.map((f) => [f.id, f.name + (on(f.id) ? '' : ' (꺼짐)')] as [string, string])} /></Row>
          <Row label="입자 밀도" hint="기본 100%"><Num value={c.density ?? 100} min={30} max={200} step={10} onChange={(v) => set({ density: v })} /></Row>
          <Row label="입자 크기" hint="기본 100%"><Num value={c.particleSize ?? 100} min={50} max={200} step={10} onChange={(v) => set({ particleSize: v })} /></Row>
          <Row label="움직임 속도" hint="기본 100%"><Num value={c.speed ?? 100} min={40} max={200} step={10} onChange={(v) => set({ speed: v })} /></Row>
          <Row label="외곽 여백 범위" hint="후원 상자 높이 대비 %"><Num value={c.margin ?? 35} min={10} max={100} step={5} onChange={(v) => set({ margin: v })} /></Row>
          <Row label="대기열 최대" hint="연속 후원 시 쌓이는 효과 수"><Num value={c.maxQueue ?? 3} min={1} max={10} onChange={(v) => set({ maxQueue: v })} /></Row>
          <p className="muted small">장식은 후원 상자 바깥 여백에만, 알림보다 뒤에 그려집니다. 효과는 한 번에 하나씩 차례로 재생되고, 대기열이 가득 차면 넘치는 효과는 건너뜁니다. 같은 후원이 다시 들어와도 효과는 한 번만 재생됩니다. 선택 순서: VIP별 지정 효과 → (랜덤이면) 켜진 효과 중 무작위 → 기본 효과.</p>
        </Card>
        <Card title="미리보기" right={<button onClick={() => safe(call('test:run', 'vipDonation'))}>VIP 후원 테스트</button>}>
          <Preview path="donation" height={340} />
          <p className="muted small">효과 카드의 [미리보기]는 효과만 재생하며 후원·채팅 기록을 만들지 않습니다. OBS에는 테스트 모드의 "OBS에도 출력"을 켰을 때만 나옵니다.</p>
        </Card>
      </div>
      <Card title={`효과 목록 (켜짐 ${enabledList.length} / ${list.length})`} right={<span className="inline"><button onClick={() => set({ effects: Object.fromEntries(list.map((f) => [f.id, { enabled: true }])) })}>모두 켜기</button></span>}>
        <div className="fxgrid">
          {list.map((f, i) => {
            const isDefault = (c.defaultId || 'bluePop') === f.id;
            return (
              <div key={f.id} className={`fxcard ${on(f.id) ? '' : 'off'} ${isDefault ? 'default' : ''}`}>
                <div className="fxtop">
                  <span className="fxsw" style={{ background: f.color }} />
                  <div className="fxname"><b>{String(i + 1).padStart(2, '0')}. {f.name}</b>{isDefault && <span className="role r-vip">기본</span>}</div>
                  <Toggle value={on(f.id)} onChange={(v) => setFx(f.id, { enabled: v })} />
                </div>
                <p className="small muted">{f.desc}</p>
                <div className="fxrow">
                  <span className="small muted">재생 시간</span>
                  <input type="number" min={1} max={10} step={0.5} value={c.effects?.[f.id]?.duration ?? f.duration} onChange={(e) => setFx(f.id, { duration: Math.min(10, Math.max(1, Number(e.target.value) || f.duration)) })} />
                  <span className="small muted">초</span>
                  <span className="spacer" />
                  {!isDefault && <button className="ghost" onClick={() => { set({ defaultId: f.id }); if (!on(f.id)) setFx(f.id, { enabled: true }); toast(`${f.name}을(를) 기본 효과로 정했습니다`, 'ok'); }}>기본으로</button>}
                  <button onClick={() => preview(f.id)}>미리보기</button>
                </div>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}

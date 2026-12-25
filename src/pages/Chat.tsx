import React, { useState } from 'react';
import { useStore, patch } from '../api';
import { Card, Row, Color, Num, Select, Toggle, ModuleHeader, Preview, ModuleColors, FontSelect, SideRow } from '../ui';

export const setDesign = (part: any) => patch({ design: part });

function ListEditor({ value, onChange, placeholder }: { value: string[]; onChange: (v: string[]) => void; placeholder: string }) {
  const [t, setT] = useState('');
  const add = () => { const v = t.trim(); if (v && !value.includes(v)) onChange([...value, v]); setT(''); };
  return (
    <div className="listedit">
      <div className="inline"><input value={t} placeholder={placeholder} onChange={(e) => setT(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} /><button onClick={add}>추가</button></div>
      <div className="chips">{value.map((v) => <span key={v} className="chip on">{v}<button onClick={() => onChange(value.filter((x) => x !== v))}>×</button></span>)}</div>
    </div>
  );
}

export default function ChatPage() {
  const s = useStore((x) => x.settings);
  const d = s.design;
  const c = d.chat;
  const setC = (k: string, v: any) => setDesign({ chat: { [k]: v } });
  const f = s.filters;
  return (
    <div className="col">
      <ModuleHeader id="chat" path="chat" title="실시간 채팅" desc="수집한 채팅을 방송 화면에 표시합니다. VIP·매니저·닉네임별 디자인은 각 관리 화면에서 지정합니다." />
      <div className="grid2">
        <div className="col">
          <Card title="채팅창 디자인">
            <Row label="말풍선 종류"><span className="inline">{([['bubble', '말풍선형'], ['card', '카드형'], ['simple', '말풍선 없음'], ['transparent', '반투명형'], ['custom', '커스텀형']] as [string, string][]).map(([v, l]) => (
              <button key={v} type="button" className={c.style === v ? 'active' : ''} onClick={() => setC('style', v)}>{l}</button>
            ))}</span></Row>
            {c.style === 'simple' && <>
              <Row label="글자 외곽선" hint="방송 배경 위에서 글자가 잘 보이게"><Toggle value={c.textOutline !== false} onChange={(v) => setC('textOutline', v)} /></Row>
              {c.textOutline !== false && <Row label="외곽선 색상"><Color value={c.outlineColor || '#ffffff'} onChange={(v) => setC('outlineColor', v)} /></Row>}
            </>}
            <Row label="배경 투명도"><Num value={c.bgOpacity} min={0} max={1} step={0.05} onChange={(v) => setC('bgOpacity', v)} /></Row>
            <Row label="테두리 두께"><Num value={c.borderWidth} min={0} max={8} onChange={(v) => setC('borderWidth', v)} /></Row>
            <Row label="모서리 둥글기"><Num value={c.radius} min={0} max={40} onChange={(v) => setC('radius', v)} /></Row>
            <Row label="글꼴" hint="모든 모듈에 적용"><FontSelect value={d.font} onChange={(v) => setDesign({ font: v })} /></Row>
            <Row label="글자 크기"><Num value={d.fontSize} min={12} max={60} onChange={(v) => setDesign({ fontSize: v })} /></Row>
            <Row label="닉네임 위치"><Select value={c.nickPos || 'above'} onChange={(v) => setC('nickPos', v)} options={[['above', '말풍선 위'], ['inside', '말풍선 안']]} /></Row>
            <Row label="VIP·매니저 배지 위치" hint={(c.nickPos || 'above') === 'above' ? '닉네임이 말풍선 위면 배지도 닉네임 옆에 표시' : undefined}><Select value={c.badgePos || 'above'} onChange={(v) => setC('badgePos', v)} options={[['above', '말풍선 위에 작게'], ['inline', '닉네임 앞']]} /></Row>
            <Row label="프로필 이미지"><Toggle value={c.showProfile} onChange={(v) => setC('showProfile', v)} /></Row>
            <Row label="프로필 크기"><Num value={c.profileSize} min={16} max={80} onChange={(v) => setC('profileSize', v)} /></Row>
            <Row label="메시지 간격"><Num value={c.gap} min={0} max={30} onChange={(v) => setC('gap', v)} /></Row>
            <Row label="그림자"><Toggle value={c.shadow} onChange={(v) => setC('shadow', v)} /></Row>
            <SideRow value={c.side === 'right' ? 'right' : 'left'} onChange={(v) => setC('side', v)} box="chat" />
            <Row label="등장 애니메이션"><Select value={c.animIn} onChange={(v) => setC('animIn', v)} options={[['slide', '슬라이드'], ['fade', '페이드'], ['pop', '팝'], ['none', '없음']]} /></Row>
            <Row label="퇴장 애니메이션"><Select value={c.animOut} onChange={(v) => setC('animOut', v)} options={[['fade', '페이드'], ['slide', '슬라이드']]} /></Row>
          </Card>
          <ModuleColors id="chat" fields={[['panel', '말풍선 배경'], ['border', '테두리'], ['nick', '닉네임'], ['text', '채팅 글자'], ['accent', '프로필 기본 원']]} />
        </div>
        <div className="col">
          <Card title="미리보기 (예시 채팅이며, 실제 채팅이 오면 바뀝니다)"><Preview path="chat" height={360} /></Card>
          <Card title="표시 설정">
            <Row label="최대 표시 메시지 수"><Num value={c.maxMessages} min={1} max={50} onChange={(v) => setC('maxMessages', v)} /></Row>
            <Row label="메시지 유지 시간(초)" hint="0이면 계속 표시"><Num value={c.holdSeconds} min={0} max={120} onChange={(v) => setC('holdSeconds', v)} /></Row>
          </Card>
          <Card title="채팅 필터">
            <Row label="금칙어 / 제외 키워드"><ListEditor value={f.bannedWords} placeholder="단어 입력 후 Enter" onChange={(v) => patch({ filters: { bannedWords: v } })} /></Row>
            <Row label="표시하지 않을 닉네임"><ListEditor value={f.excludeNicknames} placeholder="닉네임" onChange={(v) => patch({ filters: { excludeNicknames: v } })} /></Row>
            <Row label="강조할 닉네임"><ListEditor value={f.highlightNicknames} placeholder="닉네임" onChange={(v) => patch({ filters: { highlightNicknames: v } })} /></Row>
          </Card>
        </div>
      </div>
    </div>
  );
}

import React, { useState } from 'react';
import { useStore, patch } from '../api';
import { Card, Row, Color, Num, Select, Toggle, ModuleHeader, Preview } from '../ui';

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
            <Row label="스타일"><Select value={c.style} onChange={(v) => setC('style', v)} options={[['bubble', '말풍선형'], ['card', '카드형'], ['simple', '심플형'], ['transparent', '투명형'], ['custom', '커스텀형']]} /></Row>
            <Row label="닉네임 색상"><Color value={d.colors.nick} onChange={(v) => setDesign({ colors: { nick: v } })} /></Row>
            <Row label="글자 색상"><Color value={d.colors.text} onChange={(v) => setDesign({ colors: { text: v } })} /></Row>
            <Row label="배경 색상"><Color value={d.colors.panel} onChange={(v) => setDesign({ colors: { panel: v } })} /></Row>
            <Row label="배경 투명도"><Num value={c.bgOpacity} min={0} max={1} step={0.05} onChange={(v) => setC('bgOpacity', v)} /></Row>
            <Row label="테두리 색상"><Color value={d.colors.border} onChange={(v) => setDesign({ colors: { border: v } })} /></Row>
            <Row label="테두리 두께"><Num value={c.borderWidth} min={0} max={8} onChange={(v) => setC('borderWidth', v)} /></Row>
            <Row label="모서리 둥글기"><Num value={c.radius} min={0} max={40} onChange={(v) => setC('radius', v)} /></Row>
            <Row label="글꼴"><Select value={d.font} onChange={(v) => setDesign({ font: v })} options={[
              ['Pretendard, "Malgun Gothic", sans-serif', '프리텐다드 / 맑은 고딕'], ['"Malgun Gothic", sans-serif', '맑은 고딕'], ['"Nanum Gothic", "Malgun Gothic", sans-serif', '나눔고딕'],
              ['"Nanum Pen Script", "Malgun Gothic", cursive', '나눔손글씨 펜'], ['"Jua", "Malgun Gothic", sans-serif', '주아'], ['"Malgun Gothic", serif', '명조 계열'], ['"Consolas", "Malgun Gothic", monospace', '고정폭'],
            ]} /></Row>
            <Row label="글자 크기"><Num value={d.fontSize} min={12} max={60} onChange={(v) => setDesign({ fontSize: v })} /></Row>
            <Row label="프로필 이미지"><Toggle value={c.showProfile} onChange={(v) => setC('showProfile', v)} /></Row>
            <Row label="프로필 크기"><Num value={c.profileSize} min={16} max={80} onChange={(v) => setC('profileSize', v)} /></Row>
            <Row label="메시지 간격"><Num value={c.gap} min={0} max={30} onChange={(v) => setC('gap', v)} /></Row>
            <Row label="그림자"><Toggle value={c.shadow} onChange={(v) => setC('shadow', v)} /></Row>
            <Row label="등장 애니메이션"><Select value={c.animIn} onChange={(v) => setC('animIn', v)} options={[['slide', '슬라이드'], ['fade', '페이드'], ['pop', '팝'], ['none', '없음']]} /></Row>
            <Row label="퇴장 애니메이션"><Select value={c.animOut} onChange={(v) => setC('animOut', v)} options={[['fade', '페이드'], ['slide', '슬라이드']]} /></Row>
          </Card>
        </div>
        <div className="col">
          <Card title="미리보기 (대시보드의 테스트 버튼으로 채팅을 보내 보세요)"><Preview path="chat" height={360} /></Card>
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

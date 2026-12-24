import React, { useEffect, useState } from 'react';
import { useStore, patch, call, safe } from '../api';
import { Card, Row, Toggle, Num, Text, Preview, ModuleHeader, ModuleColors, ModuleFontWeight } from '../ui';

const mmss = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

export default function LuckyDropPage() {
  const c = useStore((x) => x.settings.luckyDrop);
  const def = useStore((x) => x.init.luckyDropDefaults);
  const run = useStore((x) => x.status.luckyDrop);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!run) return;
    const t = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(t);
  }, [run]);
  const set = (p: any) => patch({ luckyDrop: p });
  const active = run && !run.ended;

  return (
    <div className="col">
      <ModuleHeader id="luckyDrop" path="lucky-drop" title="럭키드롭" desc="럭키드롭을 하는 동안 방송 화면에 미션과 남은 시간을 띄우고, 자동 채팅과 알림을 잠시 줄입니다." />
      <div className="grid2">
        <Card title="진행">
          <div className="bigstat">{active ? <>남은 시간 <b>{mmss(run.endsAt - Date.now())}</b></> : run?.ended ? '시간 종료' : '대기 중'}</div>
          <div className="inline">
            {!active
              ? <button className="primary big" disabled={!c.mission.trim()} onClick={() => safe(call('lucky:start'))}>▶ 럭키드롭 시작</button>
              : <>
                <button onClick={() => safe(call('lucky:adjust', -10))}>−10초</button>
                <button onClick={() => safe(call('lucky:adjust', 10))}>+10초</button>
                <button onClick={() => safe(call('lucky:stop'))}>끝내기</button>
              </>}
          </div>
          {!c.mission.trim() && <p className="muted small">미션을 입력하면 시작할 수 있습니다.</p>}
          <p className="muted small"><b>제페토의 럭키드롭은 제페토에서 따로 시작해야 합니다.</b> 제페토에서 시작한 직후 이 버튼을 누르고, 시간이 어긋나면 ±10초로 맞추세요. 추첨과 젬 지급은 제페토가 합니다.</p>
        </Card>
        <Card title="내용">
          <Row label="미션" hint="예: 부스트 1개 보내기"><Text value={c.mission} placeholder="스트리머 팔로우하기" onChange={(v) => set({ mission: v })} /></Row>
          <Row label="시간(초)" hint={mmss(c.seconds * 1000)}><Num value={c.seconds} min={10} max={1800} step={10} onChange={(v) => set({ seconds: v })} /></Row>
          <Row label="걸어 둔 젬" hint="0이면 표시하지 않음"><input type="number" min={0} value={c.gems} onChange={(e) => set({ gems: Math.max(0, Number(e.target.value)) })} /></Row>
          <Row label="당첨 인원" hint="0이면 표시하지 않음"><input type="number" min={0} value={c.winners} onChange={(e) => set({ winners: Math.max(0, Number(e.target.value)) })} /></Row>
          {active && <p className="muted small">진행 중에 바꾼 내용은 다음 럭키드롭부터 적용됩니다.</p>}
        </Card>
        <Card title="안내 문구" right={<button className="ghost" onClick={() => set({ notice: def.notice, endTitle: def.endTitle, endText: def.endText })}>기본 문구로 되돌리기</button>}>
          <label className="stack">진행 중 안내<input maxLength={80} value={c.notice} placeholder="비워 두면 표시하지 않음" onChange={(e) => set({ notice: e.target.value })} /></label>
          <label className="stack">끝났을 때 제목<input maxLength={60} value={c.endTitle} onChange={(e) => set({ endTitle: e.target.value })} /></label>
          <label className="stack">끝났을 때 안내<input maxLength={80} value={c.endText} onChange={(e) => set({ endText: e.target.value })} /></label>
          <p className="muted small">자유롭게 바꿔 쓰세요. 자동으로 저장되고 아래 미리보기에 바로 보입니다.</p>
        </Card>
        <Card title="진행하는 동안">
          <Row label="자동 채팅 쉬기" hint="입장 인사·감사 메시지·정기 인삿말. 쉬는 동안의 메시지는 나중에 보내지 않음"><Toggle value={c.pauseAutoChat} onChange={(v) => set({ pauseAutoChat: v })} /></Row>
          <Row label="부스트·팔로우 알림 숨기기" hint="방송 화면 알림만 숨기고 기록은 그대로 남김"><Toggle value={c.quietAlerts} onChange={(v) => set({ quietAlerts: v })} /></Row>
          <p className="muted small">후원 알림은 계속 나옵니다. 제페토 채팅창에 뜨는 부스트·팔로우 알림은 제페토가 표시하는 것이라 숨길 수 없습니다.</p>
        </Card>
        <Card title="미리보기">
          <Preview path="lucky-drop" height={72} />
          <p className="muted small">진행하지 않을 때 방송 화면에는 아무것도 나오지 않습니다. 통합 오버레이에서 젬 목표와 겹치면 진행하는 동안 젬 목표를 숨깁니다. 위치와 크기는 오버레이 편집기에서 바꿀 수 있습니다.</p>
        </Card>
        <ModuleFontWeight id="luckyDrop" />
        <ModuleColors id="luckyDrop" fields={[['panel', '배경'], ['border', '테두리'], ['text', '글자'], ['accent', '남은 시간']]} />
      </div>
    </div>
  );
}

import React, { useState } from 'react';
import { useStore, patch, call, safe, ROLE_LABEL } from '../api';
import { Card, Row, Color, Num, Select, Toggle, Text, ModuleHeader, Preview, AssetPick } from '../ui';
import { setDesign } from './Chat';

const CollectNote = ({ k }: { k: 'donation' | 'join' | 'boost' }) => {
  const v = useStore((s) => s.status.eventsCollecting?.[k]);
  if (v === true) return <div className="okbox">실제 방송에서 이벤트가 수집되고 있습니다.</div>;
  if (v === false) return <div className="warnbox">현재 수집 규칙으로는 이 이벤트를 수집할 수 없습니다. 자동 표시는 동작하지 않으며, 테스트 모드로만 디자인을 확인할 수 있습니다. [방송 연결 &gt; 수집 규칙]에서 지정할 수 있습니다.</div>;
  return <div className="warnbox">아직 실제 방송에서 이 이벤트의 수집이 확인되지 않았습니다. 실제 이벤트가 수집되는 경우에만 자동으로 표시됩니다.</div>;
};

export function DonationPage() {
  const d = useStore((s) => s.settings.design);
  const set = (k: string, v: any) => setDesign({ donation: { [k]: v } });
  return (
    <div className="col">
      <ModuleHeader id="donation" path="donation" title="후원 관리" desc="실제로 수집된 후원 이벤트를 알림으로 표시합니다. 여러 후원은 대기열로 차례대로 표시되고, 같은 후원자의 같은 아이템은 묶어서 표시됩니다." />
      <CollectNote k="donation" />
      <div className="grid2">
        <Card title="후원 연출">
          <Row label="표시 시간(초)"><Num value={d.donation.seconds} min={2} max={30} onChange={(v) => set('seconds', v)} /></Row>
          <Row label="묶어서 표시하는 시간(ms)"><Num value={d.donation.mergeWindowMs} min={0} max={10000} step={500} onChange={(v) => set('mergeWindowMs', v)} /></Row>
          <Row label="효과음"><AssetPick kind="sound" value={d.donation.sound} onChange={(v) => set('sound', v)} /></Row>
          <Row label="특별 후원 기준(젬)" hint="이 수량 이상이면 특별 연출"><Num value={d.donation.specialThreshold} min={1} max={100000} onChange={(v) => set('specialThreshold', v)} /></Row>
          <Row label="특별 후원 효과음"><AssetPick kind="sound" value={d.donation.specialSound} onChange={(v) => set('specialSound', v)} /></Row>
          <p className="muted small">특별 후원은 큰 알림과 폭죽 효과로 표시됩니다. VIP·매니저의 후원에는 역할 배지와 역할 색상이 함께 적용됩니다.</p>
        </Card>
        <Card title="미리보기"><Preview path="donation" height={320} /><div className="inline"><button onClick={() => safe(call('test:run', 'donation'))}>테스트 후원</button><button onClick={() => safe(call('test:run', 'specialDonation'))}>특별 후원</button></div></Card>
      </div>
    </div>
  );
}

export function GemGoalPage() {
  const s = useStore((x) => x.settings);
  const g = s.gemGoal;
  const d = s.design.gemGoal;
  const [delta, setDelta] = useState(10);
  const setG = (p: any) => safe(call('gem:set', p));
  const pct = g.target ? Math.min(100, Math.floor((g.current / g.target) * 100)) : 0;
  return (
    <div className="col">
      <ModuleHeader id="gemGoal" path="gem-goal" title="젬 목표" desc="목표 젬 수와 진행률을 표시합니다. 실제로 수집되어 젬 수량이 확인된 후원만 자동으로 누적됩니다." />
      <div className="grid2">
        <Card title="목표 설정">
          <div className="bigstat"><b>{g.current.toLocaleString()}</b> / {g.target.toLocaleString()} 젬 ({pct}%) · 남은 {Math.max(0, g.target - g.current).toLocaleString()}</div>
          <Row label="목표 젬 수"><input type="number" value={g.target} min={1} onChange={(e) => setG({ target: Number(e.target.value) })} /></Row>
          <Row label="현재 젬 수 (수동 조정)"><input type="number" value={g.current} min={0} onChange={(e) => setG({ current: Math.max(0, Number(e.target.value)) })} /></Row>
          <Row label="빠른 조정"><span className="inline"><input type="number" value={delta} onChange={(e) => setDelta(Number(e.target.value))} style={{ width: 80 }} /><button onClick={() => setG({ current: g.current + delta })}>+ 더하기</button><button onClick={() => setG({ current: Math.max(0, g.current - delta) })}>− 빼기</button><button onClick={() => setG({ current: 0 })}>초기화</button></span></Row>
          <Row label="확인된 후원 자동 누적"><Toggle value={g.autoAccumulate} onChange={(v) => setG({ autoAccumulate: v })} /></Row>
        </Card>
        <Card title="디자인">
          <Row label="제목"><Text value={d.title} onChange={(v) => setDesign({ gemGoal: { title: v } })} /></Row>
          <Row label="진행률 바 색상"><Color value={d.barColor} onChange={(v) => setDesign({ gemGoal: { barColor: v } })} /></Row>
          <Row label="달성 문구"><Text value={d.reachedText} onChange={(v) => setDesign({ gemGoal: { reachedText: v } })} /></Row>
          <Row label="달성 효과음"><AssetPick kind="sound" value={s.design.donation.specialSound} onChange={(v) => setDesign({ donation: { specialSound: v } })} /></Row>
          <Preview path="gem-goal" height={130} />
          <button onClick={() => safe(call('test:run', 'gemReached'))}>달성 연출 테스트</button>
        </Card>
      </div>
    </div>
  );
}

export function EntryPage() {
  const d = useStore((s) => s.settings.design);
  const setE = (k: string, v: any) => setDesign({ entry: { [k]: v } });
  const setR = (r: string, k: string, v: any) => setDesign({ roles: { [r]: { [k]: v } } });
  return (
    <div className="col">
      <ModuleHeader id="entry" path="entry" title="입장 알림" desc="실제 입장 이벤트가 수집되는 경우에만 자동으로 표시됩니다. {nick}은 닉네임으로 바뀝니다." />
      <CollectNote k="join" />
      <div className="grid2">
        <Card title="일반 시청자">
          <Row label="환영 메시지"><Text value={d.entry.welcome} onChange={(v) => setE('welcome', v)} /></Row>
          <Row label="표시 시간(초)"><Num value={d.entry.seconds} min={1} max={20} onChange={(v) => setE('seconds', v)} /></Row>
          <Row label="묶어서 표시(ms)" hint="이 시간 안의 여러 입장을 한 번에"><Num value={d.entry.groupWindowMs} min={0} max={5000} step={100} onChange={(v) => setE('groupWindowMs', v)} /></Row>
          <Row label="효과음"><AssetPick kind="sound" value={d.entry.sound} onChange={(v) => setE('sound', v)} /></Row>
        </Card>
        <Card title="미리보기">
          <Preview path="entry" height={240} />
          <div className="btn-grid">{['join', 'vipJoin', 'managerJoin', 'bothJoin'].map((k, i) => <button key={k} onClick={() => safe(call('test:run', k))}>{['일반', 'VIP', '매니저', 'VIP+매니저'][i]} 입장</button>)}</div>
        </Card>
        {(['vip', 'manager'] as const).map((r) => (
          <Card key={r} title={`${ROLE_LABEL[r]} 입장 연출`}>
            <Row label="환영 메시지"><Text value={d.roles[r].welcome} onChange={(v) => setR(r, 'welcome', v)} /></Row>
            <Row label="테두리/강조 색상"><Color value={d.roles[r].border} onChange={(v) => setR(r, 'border', v)} /></Row>
            <Row label="효과"><Select value={d.roles[r].effect} onChange={(v) => setR(r, 'effect', v)} options={[['none', '없음'], ['sparkle', '반짝임'], ['stars', '별'], ['hearts', '하트']]} /></Row>
            <Row label="효과음"><AssetPick kind="sound" value={d.roles[r].sound} onChange={(v) => setR(r, 'sound', v)} /></Row>
          </Card>
        ))}
        <Card title="VIP + 매니저 동시 보유 시">
          <Row label="우선 적용할 입장 연출"><Select value={d.roles.both.entryPriority} onChange={(v) => setDesign({ roles: { both: { entryPriority: v } } })} options={[['vip', 'VIP 연출'], ['manager', '매니저 연출']]} /></Row>
          <p className="muted small">두 역할의 효과가 겹치지 않도록 선택한 역할의 연출 하나만 실행합니다. 배지는 두 개 모두 표시됩니다.</p>
        </Card>
      </div>
    </div>
  );
}

export function BoostPage() {
  const d = useStore((s) => s.settings.design);
  return (
    <div className="col">
      <ModuleHeader id="boost" path="boost" title="부스트" desc="실제로 수집된 부스트 이벤트를 알림으로 표시합니다." />
      <CollectNote k="boost" />
      <div className="grid2">
        <Card title="부스트 연출">
          <Row label="표시 시간(초)"><Num value={d.boost.seconds} min={2} max={30} onChange={(v) => setDesign({ boost: { seconds: v } })} /></Row>
          <Row label="효과음"><AssetPick kind="sound" value={d.boost.sound} onChange={(v) => setDesign({ boost: { sound: v } })} /></Row>
        </Card>
        <Card title="미리보기"><Preview path="boost" height={220} /><button onClick={() => safe(call('test:run', 'boost'))}>테스트 부스트</button></Card>
      </div>
    </div>
  );
}

export function RankingPage() {
  const s = useStore((x) => x.settings);
  return (
    <div className="col">
      <ModuleHeader id="ranking" path="ranking" title="참여 순위" desc="현재 방송에서 실제로 수집된 활동을 집계합니다. 방송이 끝나면 방송 통계에 기록됩니다." />
      <div className="grid2">
        <Card title="순위 설정">
          <Row label="순위 기준"><Select value={s.ranking.criterion} onChange={(v) => patch({ ranking: { criterion: v } })} options={[['chat', '채팅 참여 횟수'], ['uniqueChat', '고유 메시지 수'], ['donationCount', '후원 횟수'], ['donationAmount', '확인된 후원 젬'], ['visits', '방송 참여(입장) 횟수']]} /></Row>
          <Row label="제목"><Text value={s.design.ranking.title} onChange={(v) => setDesign({ ranking: { title: v } })} /></Row>
          <Row label="표시 인원"><Num value={s.design.ranking.size} min={1} max={10} onChange={(v) => setDesign({ ranking: { size: v } })} /></Row>
          <p className="muted small">1~3위는 특별 배경으로 표시되고, VIP·매니저는 순위표에 배지가 표시됩니다.</p>
        </Card>
        <Card title="미리보기"><Preview path="ranking" height={360} /><button onClick={() => safe(call('test:run', 'ranking'))}>테스트 순위 변경</button></Card>
      </div>
    </div>
  );
}

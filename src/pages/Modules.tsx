import React, { useState } from 'react';
import { useStore, patch, call, safe, ROLE_LABEL } from '../api';
import { Card, Row, Color, Num, Select, Toggle, Text, ModuleHeader, Preview, AssetPick, ModuleColors, ModuleFontWeight, SideRow } from '../ui';
import { setDesign } from './Chat';

const CollectNote = ({ k }: { k: 'donation' | 'join' | 'boost' | 'follow' }) => {
  const v = useStore((s) => s.status.eventsCollecting?.[k]);
  if (v === true) return <div className="okbox">이번 방송에서 실제로 수집되고 있습니다.</div>;
  return <div className="muted small">이번 방송에서 아직 이 알림이 나오지 않았습니다. 실제로 수집된 경우에만 자동으로 표시됩니다.</div>;
};

function GiftValues() {
  const s = useStore((x) => x.settings);
  const [name, setName] = useState('');
  const known: any[] = s.knownGifts || [];
  const values = s.giftValues || {};
  return (
    <Card title="아이템별 젬 값">
      <p className="muted small">제페토의 선물 목록에서 사진과 젬 값을 자동으로 가져옵니다. 회색 "자동" 값이 그대로 젬 목표, 순위, 통계에 쓰이며, 다르게 계산하고 싶은 아이템만 숫자를 적으면 그 값을 씁니다(지우면 다시 자동). 제페토 목록에 없는 아이템은 "미설정"으로 표시하고 0젬으로 계산합니다.</p>
      <table>
        <thead><tr><th></th><th>아이템</th><th>젬 값</th></tr></thead>
        <tbody>
          {known.length === 0 && <tr><td colSpan={3} className="muted center">아직 받은 선물이 없습니다. 실제 방송에서 선물이 들어오면 여기에 추가됩니다.</td></tr>}
          {known.map((g) => (
            <tr key={g.name}>
              <td>{g.image ? <img src={g.image} alt="" referrerPolicy="no-referrer" style={{ width: 32, height: 32, objectFit: 'contain' }} /> : null}</td>
              <td>{g.name}</td>
              <td><input type="number" min={0} style={{ width: 110 }} placeholder={Number.isFinite(g.price) ? `자동 ${g.price.toLocaleString()}` : '미설정'} defaultValue={values[g.name] ?? ''} onBlur={(e) => safe(call('gifts:setValue', g.name, e.target.value === '' ? null : Number(e.target.value)))} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="inline" style={{ marginTop: 8 }}><input placeholder="아이템 이름 직접 추가 (예: ZOY 마이크)" value={name} onChange={(e) => setName(e.target.value)} /><button onClick={async () => { await safe(call('gifts:add', name)); setName(''); }}>추가</button></div>
    </Card>
  );
}

// 후원·부스트 알림 모양: 카드형 / 그림만(배경·테두리 없이) + 빛나는 테두리
function AlertLook({ mod }: { mod: 'donation' | 'boost' }) {
  const c = useStore((s) => s.settings.design[mod]);
  const set = (k: string, v: any) => setDesign({ [mod]: { [k]: v } });
  const img = (c.alertStyle || 'card') === 'image';
  return (
    <Card title="알림 모양">
      <Row label="모양"><span className="inline">{([['card', '카드형'], ['image', '그림만']] as [string, string][]).map(([v, l]) => (
        <button key={v} type="button" className={(c.alertStyle || 'card') === v ? 'active' : ''} onClick={() => set('alertStyle', v)}>{l}</button>
      ))}</span></Row>
      {img && <>
        <Row label="이름·아이템 글자" hint="끄면 그림만 표시"><Toggle value={c.showText !== false} onChange={(v) => set('showText', v)} /></Row>
        <Row label="빛나는 테두리" hint="그림 둘레가 은은하게 빛남"><Toggle value={Boolean(c.glow)} onChange={(v) => set('glow', v)} /></Row>
        {c.glow && <>
          <Row label="빛 색상"><Color value={c.glowColor || '#A9C7FF'} onChange={(v) => set('glowColor', v)} /></Row>
          <Row label="빛 세기"><Num value={c.glowSize ?? 14} min={4} max={40} onChange={(v) => set('glowSize', v)} /></Row>
        </>}
      </>}
      <p className="muted small">{img ? '배경과 테두리 없이 아이템 그림(그림이 없으면 프로필)만 크게 표시합니다.' : '배경과 테두리가 있는 카드로 표시합니다. 색은 아래 [색상]에서 바꿉니다.'}</p>
    </Card>
  );
}

export function DonationPage() {
  const d = useStore((s) => s.settings.design);
  const set = (k: string, v: any) => setDesign({ donation: { [k]: v } });
  return (
    <div className="col">
      <ModuleHeader id="donation" path="donation" title="후원 관리" desc="실제로 수집된 후원 이벤트를 알림으로 표시합니다. 후원이 들어오면 2초 뒤에 나옵니다. 여러 후원은 대기열로 차례대로 표시되고, 같은 후원자의 같은 아이템은 묶어서 표시됩니다." />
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
        <AlertLook mod="donation" />
        <ModuleFontWeight id="donation" />
        <ModuleColors id="donation" fields={[['panel', '배경'], ['accent', '테두리'], ['nick', '이름 글자'], ['text', '내용 글자']]} />
        <Card title="미리보기"><Preview path="donation" height={320} /><div className="inline"><button onClick={() => safe(call('test:run', 'donation'))}>테스트 후원</button><button onClick={() => safe(call('test:run', 'specialDonation'))}>특별 후원</button><button onClick={() => safe(call('test:run', 'vipDonation'))}>VIP 후원</button></div><p className="muted small">후원 알림에는 받은 상품의 사진이 나옵니다. 제페토 방송 화면을 한 번 열면 상품 사진 목록을 읽어 옵니다. 사진을 찾지 못한 상품만 선물상자(🎁)로 표시합니다.</p></Card>
      </div>
      <GiftValues />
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
          <Row label="달성 문구"><Text value={d.reachedText} onChange={(v) => setDesign({ gemGoal: { reachedText: v } })} /></Row>
          <Row label="달성 효과음"><AssetPick kind="sound" value={s.design.donation.specialSound} onChange={(v) => setDesign({ donation: { specialSound: v } })} /></Row>
          <Preview path="gem-goal" height={130} />
          <button onClick={() => safe(call('test:run', 'gemReached'))}>달성 연출 테스트</button>
        </Card>
        <ModuleFontWeight id="gemGoal" />
        <ModuleColors id="gemGoal" fields={[['panel', '배경'], ['border', '테두리'], ['text', '제목·남은 젬 글자'], ['track', '진행률 바 배경'], ['pct', '진행률 숫자']]}>
          <Row label="진행률 바"><Color value={s.design.moduleThemes?.gemGoal?.colors?.bar ?? d.barColor} onChange={(v) => setDesign({ moduleThemes: { gemGoal: { colors: { bar: v } } } })} /></Row>
        </ModuleColors>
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
      <ModuleHeader id="entry" path="entry" title="입장 · 팔로우 알림" desc="실제로 수집된 경우에만 자동으로 표시됩니다. {nick}은 닉네임으로 바뀝니다." />
      <CollectNote k="join" />
      <div className="grid2">
        <Card title="나오는 방향">
          <SideRow value={d.entry.side === 'right' ? 'right' : 'left'} onChange={(v) => setE('side', v)} box="entry" />
          <p className="muted small">입장·팔로우 알림과 VIP·매니저 전용 화면에 적용됩니다. 부스트 알림은 부스트 메뉴에서 따로 정할 수 있습니다.</p>
        </Card>
        <Card title="팔로우 알림">
          <Row label="팔로우 알림 표시"><Toggle value={d.entry.followEnabled !== false} onChange={(v) => setE('followEnabled', v)} /></Row>
          <Row label="팔로우 문구"><Text value={d.entry.followText || ''} onChange={(v) => setE('followText', v)} /></Row>
          <Row label="효과음"><AssetPick kind="sound" value={d.entry.followSound || ''} onChange={(v) => setE('followSound', v)} /></Row>
          <CollectNote k="follow" />
          <button onClick={() => safe(call('test:run', 'follow'))}>테스트 팔로우</button>
        </Card>
        <Card title="일반 시청자">
          <Row label="환영 메시지"><Text value={d.entry.welcome} onChange={(v) => setE('welcome', v)} /></Row>
          <Row label="표시 시간(초)"><Num value={d.entry.seconds} min={1} max={20} onChange={(v) => setE('seconds', v)} /></Row>
          <Row label="묶어서 표시(ms)" hint="이 시간 안의 여러 입장을 한 번에"><Num value={d.entry.groupWindowMs} min={0} max={5000} step={100} onChange={(v) => setE('groupWindowMs', v)} /></Row>
          <Row label="효과음"><AssetPick kind="sound" value={d.entry.sound} onChange={(v) => setE('sound', v)} /></Row>
        </Card>
        <ModuleFontWeight id="entry" note="VIP·매니저 전용 화면과, 입장 알림 줄에 함께 나오는 부스트·팔로우 글씨에도 적용됩니다." />
        <ModuleColors id="entry" fields={[['panel', '배경'], ['border', '테두리', '일반 시청자'], ['text', '글자']]} />
        <Card title="미리보기">
          <Preview path="entry" height={210} />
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
        <Card title="VIP·매니저 입장 효과">
          <Row label="효과 속도" hint="별·하트·반짝임이 떠오르는 속도"><Select value={d.entry.fxSpeed || 'slow'} onChange={(v) => setE('fxSpeed', v)} options={[['slow', '천천히'], ['normal', '보통'], ['fast', '빠르게']]} /></Row>
          <Row label="효과 유지 시간(초)" hint="입장 알림이 떠 있는 동안 계속"><Num value={d.entry.seconds} min={1} max={20} onChange={(v) => setE('seconds', v)} /></Row>
          <p className="muted small">효과 모양(별·하트·반짝임)은 위의 VIP·매니저 입장 연출에서 고릅니다.</p>
        </Card>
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
        <Card title="표시 위치">
          <Row label="부스트 알림"><span className="inline">{([['entry', '입장 알림과 같은 곳'], ['own', '부스트 전용 영역']] as [string, string][]).map(([v, l]) => (
            <button key={v} type="button" className={(d.boost.showIn || 'entry') === v ? 'active' : ''} onClick={() => setDesign({ boost: { showIn: v } })}>{l}</button>
          ))}</span></Row>
          {(d.boost.showIn || 'entry') === 'entry' && <Row label="알림 문구" hint="{nick}은 닉네임, {boost}는 &quot;부스트&quot; 또는 &quot;2번째 부스트&quot;로 바뀝니다"><Text value={d.boost.entryText ?? ''} onChange={(v) => setDesign({ boost: { entryText: v } })} /></Row>}
          <SideRow value={d.boost.side || ''} onChange={(v) => setDesign({ boost: { side: v } })} box={d.boost.showIn === 'own' ? 'boost' : 'entry'} first={d.boost.showIn === 'own' ? '가운데' : '입장 알림과 같게'} />
          <p className="muted small">{(d.boost.showIn || 'entry') === 'entry' ? '입장·팔로우 알림 줄에 함께 표시됩니다. 색과 모양은 입장 알림 설정을 따릅니다. (입장 알림 모듈을 끄면 부스트 전용 영역에 표시)' : '오버레이 편집기의 "부스트 알림" 상자 위치에 따로 표시됩니다.'}</p>
        </Card>
        <Card title="부스트 연출">
          <Row label="표시 시간(초)"><Num value={d.boost.seconds} min={2} max={30} onChange={(v) => setDesign({ boost: { seconds: v } })} /></Row>
          <Row label="효과음"><AssetPick kind="sound" value={d.boost.sound} onChange={(v) => setDesign({ boost: { sound: v } })} /></Row>
        </Card>
        {d.boost.showIn === 'own' && <AlertLook mod="boost" />}
        {d.boost.showIn === 'own' && <ModuleColors id="boost" fields={[['panel', '배경'], ['accent', '테두리'], ['nick', '이름 글자'], ['text', '내용 글자']]} />}
        {d.boost.showIn === 'own' ? <ModuleFontWeight id="boost" /> : <ModuleFontWeight id="entry" note="부스트가 입장 알림 줄에 함께 나오므로 입장 알림의 글씨 두께를 같이 씁니다." />}
        <Card title="미리보기"><Preview path={d.boost.showIn === 'own' ? 'boost' : 'entry'} height={220} /><div className="inline"><button onClick={() => safe(call('test:run', 'boost'))}>테스트 부스트</button><button onClick={() => safe(call('test:run', 'boostNth'))}>테스트 3번째 부스트</button></div></Card>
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
        <ModuleFontWeight id="ranking" />
        <ModuleColors id="ranking" fields={[['panel', '배경'], ['border', '테두리'], ['accent', '제목·점수'], ['text', '이름 글자']]} />
        <Card title="미리보기"><Preview path="ranking" height={360} /><button onClick={() => safe(call('test:run', 'ranking'))}>테스트 순위 변경</button></Card>
      </div>
    </div>
  );
}

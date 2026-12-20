import React, { useEffect, useState } from 'react';
import { useStore, call, safe, patch, toast } from '../api';
import { Card, Row, Text } from '../ui';

const FIELDS: Record<string, [string, string][]> = {
  chat: [['container', '채팅 목록 영역'], ['item', '채팅 한 줄'], ['nickname', '닉네임'], ['message', '채팅 내용'], ['profile', '프로필 이미지'], ['userIdAttr', '사용자 ID 속성명 (선택)']],
  join: [['container', '입장 알림 영역'], ['item', '입장 알림 한 줄'], ['nickname', '닉네임'], ['textPattern', '입장 문구 정규식 (예: (.+)님이 입장)']],
  donation: [['container', '후원 알림 영역'], ['item', '후원 알림 한 건'], ['nickname', '후원자 닉네임'], ['itemName', '아이템 이름'], ['amount', '수량'], ['gems', '젬 수량'], ['profile', '프로필 이미지']],
  boost: [['container', '부스트 알림 영역'], ['item', '부스트 알림 한 건'], ['nickname', '닉네임'], ['kind', '부스트 종류'], ['count', '수량']],
};
const FEATURE_LABEL: Record<string, string> = { chat: '채팅 (필수)', join: '시청자 입장', donation: '후원', boost: '부스트' };
const PICKABLE = (k: string) => !['userIdAttr', 'textPattern'].includes(k);
const COLLECT = (v: boolean | null | undefined) => (v === true ? '수집 중' : v === false ? '웹에서 제공 안 됨' : '아직 없음');

// 예비: Chrome 확장 프로그램 방식 (0.1.x 방식)
function LegacyExtension() {
  const st = useStore((s) => s.status);
  const settings = useStore((s) => s.settings);
  const init = useStore((s) => s.init);
  const [rules, setRules] = useState<any>(settings.collectorRules || {});
  const [tab, setTab] = useState('chat');
  useEffect(() => window.zls.on('pickResult', (r) => {
    const [f, k] = r.field.split('.');
    setRules((x: any) => ({ ...x, [f]: { ...(x[f] || {}), [k]: r.selector } }));
    toast(`선택됨: ${r.selector}`, 'ok');
  }), []);
  const set = (f: string, k: string, v: string) => setRules((x: any) => ({ ...x, [f]: { ...(x[f] || {}), [k]: v } }));
  return (
    <>
      <p className="muted small">프로그램 안의 창 대신 내 Chrome에서 수집하고 싶을 때만 사용합니다. Chrome 연결: <b>{st.chrome ? `연결됨 (v${st.extensionVersion || '?'})` : '연결 안 됨'}</b></p>
      <ol className="howto small">
        <li>Chrome 주소창에 <code>chrome://extensions</code> → 오른쪽 위 <b>개발자 모드</b> 켜기</li>
        <li><b>압축해제된 확장 프로그램을 로드합니다</b> → 아래 버튼으로 열리는 폴더 선택</li>
        <li>Chrome에서 제페토 방송을 열고 <b>현재 방송 연결</b>, 수집 규칙은 직접 지정</li>
      </ol>
      <div className="inline">
        <button onClick={() => safe(call('open:extensionDir'))}>확장 프로그램 폴더 열기</button>
        <button onClick={() => safe(call('connect:chrome'))}>Chrome 실행</button>
        <button onClick={() => safe(call('connect:attach'))}>현재 방송 연결</button>
        <button onClick={() => safe(call('connect:detach'))}>연결 해제</button>
      </div>
      <div className="tabs">{Object.keys(FIELDS).map((f) => <button key={f} className={tab === f ? 'active' : ''} onClick={() => setTab(f)}>{FEATURE_LABEL[f]}</button>)}</div>
      {FIELDS[tab].map(([k, l]) => (
        <Row key={k} label={l}>
          <span className="inline grow">
            <Text value={rules[tab]?.[k] || ''} placeholder={init.rules?.[tab]?.[k] || ''} onChange={(v) => set(tab, k, v)} />
            {PICKABLE(k) && <button onClick={() => safe(call('connect:pick', `${tab}.${k}`))}>페이지에서 선택</button>}
          </span>
        </Row>
      ))}
      <button onClick={() => safe(call('rules:save', rules), '저장했습니다')}>규칙 저장</button>
    </>
  );
}

export default function Connect() {
  const st = useStore((s) => s.status);
  const settings = useStore((s) => s.settings);
  const [legacy, setLegacy] = useState(false);
  const [cast, setCast] = useState('');
  // 복사해 둔 방송 공유 링크 (프로그램 창으로 돌아올 때마다 확인)
  const [copied, setCopied] = useState('');
  useEffect(() => {
    const check = () => call('zepeto:clipboardLink').then((l) => setCopied(l || '')).catch(() => {});
    check();
    window.addEventListener('focus', check);
    return () => window.removeEventListener('focus', check);
  }, []);
  const c = settings.collector;
  const ev = st.eventsCollecting || {};

  const steps: [string, boolean][] = [
    ['[방송 시작]을 눌러 제페토 라이브 창 열기', Boolean(st.zepetoWindow)],
    ['창에서 내 방송 클릭 (로그인 필요 없음)', Boolean(st.liveDetected)],
    ['방송 연결 — 새 채팅·이벤트를 기다림', st.broadcast === 'verifying' || st.broadcast === 'connected'],
    ['실제 데이터 수집 확인', st.broadcast === 'connected'],
  ];

  return (
    <div className="col">
      <div className="page-head"><div><h2>방송 연결</h2><p className="muted">휴대폰 제페토 앱으로 방송을 시작한 뒤, 여기서 [방송 시작]을 누르세요. 프로그램 안에 제페토 라이브 창이 열리고, 내 방송에 들어가면 자동으로 연결됩니다.</p></div></div>
      <div className="grid2">
        <Card title="방송 시작">
          <div className="start-box">
            {!st.zepetoWindow
              ? <button className="primary big" onClick={() => safe(call('zepeto:open'))}>▶ 방송 시작</button>
              : <button className="primary big" onClick={() => safe(call('zepeto:open'))}>제페토 창 보기</button>}
            {c.lastCastId && <button onClick={() => safe(call('zepeto:openLast'))}>지난 방송 바로 열기{c.lastStreamer ? ` (${c.lastStreamer})` : ''}</button>}
            {st.zepetoWindow && <button onClick={() => safe(call('zepeto:close'), '방송 연결을 종료했습니다')}>방송 종료 (창 닫기)</button>}
          </div>
          <ol className="steps">{steps.map(([l, ok]) => <li key={l} className={ok ? 'done' : ''}>{l}</li>)}</ol>
          {st.liveDetected && <p className="okbox small">연결된 방송: <b>{st.pageTitle || st.castId}</b></p>}
          <p className="muted small">창을 최소화하거나 다른 창을 봐도 수집은 계속됩니다. 창을 닫으면 연결이 끝나고 방송 기록이 저장됩니다.</p>
          <div className="small" style={{ marginTop: 8 }}>
            <b>방송 링크로 열기</b>
            <p className="muted">제페토 창에서 로그인한 상태(자동 채팅 사용)에서는 제페토 목록에 내 방송이 나오지 않습니다. 제페토 앱에서 방송 <b>공유 → 링크 복사</b>를 한 뒤 붙여넣으세요.</p>
            {copied && <p className="okbox small inline grow">복사한 방송 링크: <code>{copied}</code><button className="primary" onClick={() => safe(call('zepeto:openCast', copied))}>이 링크로 열기</button></p>}
            <span className="inline grow"><input value={cast} placeholder="https://z3p.me/... 또는 https://web.zepeto.me/ko/live/12345678" onChange={(e) => setCast(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && cast.trim()) safe(call('zepeto:openCast', cast)); }} /><button onClick={() => safe(call('zepeto:openCast', cast))} disabled={!cast.trim()}>열기</button></span>
          </div>
        </Card>
        <Card title="수집 상태">
          <ul className="status-list">
            <li><span className={`dot ${st.broadcast === 'connected' ? 'ok' : st.broadcast === 'verifying' ? 'unk' : 'no'}`}><i /></span><b>방송 연결</b><span className="muted">{{ idle: '연결 안 됨', verifying: '새 채팅을 기다리는 중', connected: '연결됨', error: '오류' }[st.broadcast as string]}</span></li>
            <li><span className={`dot ${st.chatCollecting ? 'ok' : 'unk'}`}><i /></span><b>채팅</b><span className="muted">{st.chatCollecting ? '수집 중' : '아직 없음'}</span></li>
            <li><span className={`dot ${ev.donation ? 'ok' : 'unk'}`}><i /></span><b>후원(선물)</b><span className="muted">{COLLECT(ev.donation)}</span></li>
            <li><span className={`dot ${ev.boost ? 'ok' : 'unk'}`}><i /></span><b>부스트</b><span className="muted">{COLLECT(ev.boost)}</span></li>
            <li><span className={`dot ${ev.follow ? 'ok' : 'unk'}`}><i /></span><b>팔로우</b><span className="muted">{COLLECT(ev.follow)}</span></li>
            <li><span className="dot no"><i /></span><b>시청자 입장</b><span className="muted">제페토 웹 화면에 표시되지 않아 수집할 수 없음</span></li>
          </ul>
          <p className="muted small">"아직 없음"은 이번 방송에서 해당 알림이 아직 나오지 않았다는 뜻입니다. 선물의 젬 수량은 화면에 나오지 않으므로 [후원 관리]에서 아이템별 젬 값을 정해 주세요.</p>
        </Card>
      </div>
      <Card title="수집 규칙 업데이트">
        <p className="muted small">제페토 화면 구조가 바뀌어 수집이 멈추면, 프로그램 업데이트 없이 수집 규칙만 자동으로 받아 복구합니다 (3시간마다 확인). 현재 규칙: {{ default: '프로그램 기본 규칙', cached: '받아 둔 원격 규칙', remote: '원격 규칙' }[st.rulesSource as string] || st.rulesSource}{st.rulesError ? ` · 원격 규칙 확인 실패: ${st.rulesError}` : ''}</p>
        <Row label="규칙 파일 주소"><Text value={c.rulesUrl} onChange={(v) => patch({ collector: { rulesUrl: v } })} /></Row>
        <button onClick={async () => { const r: any = await safe(call('rules:refresh')); if (r) toast(r.ok ? (r.updated ? `규칙 ${r.version}을(를) 받았습니다` : '이미 최신 규칙입니다') : r.reason, r.ok ? 'ok' : 'error'); }}>지금 확인</button>
      </Card>
      <Card title="예비 연결 방식: Chrome 확장 프로그램" right={<button onClick={() => setLegacy(!legacy)}>{legacy ? '접기' : '펼치기'}</button>}>
        {legacy ? <LegacyExtension /> : <p className="muted small">보통은 필요 없습니다.</p>}
      </Card>
    </div>
  );
}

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

export default function Connect() {
  const st = useStore((s) => s.status);
  const settings = useStore((s) => s.settings);
  const init = useStore((s) => s.init);
  const [rules, setRules] = useState<any>(settings.collectorRules || {});
  const [eff, setEff] = useState<any>(init.rules);
  const [tab, setTab] = useState('chat');

  useEffect(() => window.zls.on('pickResult', (r) => {
    const [f, k] = r.field.split('.');
    setRules((x: any) => ({ ...x, [f]: { ...(x[f] || {}), [k]: r.selector } }));
    toast(`선택됨: ${r.selector}${r.sample ? ` ("${r.sample.slice(0, 30)}")` : ''}`, 'ok');
  }), []);

  const save = async () => { const r = await safe(call('rules:save', rules), '수집 규칙을 저장했습니다'); if (r) setEff(r); };
  const set = (f: string, k: string, v: string) => setRules((x: any) => ({ ...x, [f]: { ...(x[f] || {}), [k]: v } }));

  const steps = [
    ['Chrome 확장 프로그램 설치', st.chrome],
    ['Chrome 실행 후 제페토 로그인', st.chrome && st.loggedIn !== false],
    ['내 라이브 방송에 입장', st.liveDetected],
    ['현재 방송 연결', st.broadcast === 'connected' || st.broadcast === 'verifying'],
    ['실제 채팅 수집 확인', st.chatCollecting],
  ];

  return (
    <div className="col">
      <div className="page-head"><div><h2>방송 연결</h2><p className="muted">내가 이미 시작한 제페토 라이브 방송을 Chrome에서 열고, 화면에 보이는 채팅과 이벤트를 가져옵니다.</p></div></div>
      <div className="warnbox">
        <b>수집 검증 안내</b> — 제페토 공식 안내에 따르면 라이브 방송과 시청은 모바일 앱 중심으로 운영됩니다. 웹(Chrome)에서 방송 채팅을 볼 수 있는지, 그리고 페이지 구조가 어떤지는 아직 실제로 확인되지 않았습니다.
        그래서 기본 수집 규칙은 비어 있고, 아래 "수집 규칙"에서 실제 페이지의 요소를 직접 지정하거나 검증된 원격 규칙을 받아야 수집이 시작됩니다. 수집이 확인되지 않은 기능은 '미확인'으로 표시됩니다.
      </div>
      <div className="grid2">
        <Card title="연결 단계">
          <ol className="steps">{steps.map(([l, ok]) => <li key={l as string} className={ok ? 'done' : ''}>{l}</li>)}</ol>
          <div className="inline">
            <button onClick={() => safe(call('connect:chrome'))}>Chrome 실행</button>
            <button className="primary" onClick={() => safe(call('connect:attach'))}>현재 방송 연결</button>
            <button onClick={() => safe(call('connect:detach'), '방송 연결을 해제했습니다')}>연결 해제</button>
          </div>
          <p className="muted small">현재 페이지: {st.pageTitle || '-'} <br />{st.pageUrl}</p>
          <Row label="Chrome 시작 주소"><Text value={settings.collector.liveUrl} onChange={(v) => patch({ collector: { liveUrl: v } })} /></Row>
        </Card>
        <Card title="Chrome 확장 프로그램 설치">
          <ol className="howto">
            <li>Chrome 주소창에 <code>chrome://extensions</code> 입력</li>
            <li>오른쪽 위 <b>개발자 모드</b> 켜기</li>
            <li><b>압축해제된 확장 프로그램을 로드합니다</b> 클릭</li>
            <li>아래 버튼으로 열리는 <b>chrome-extension</b> 폴더 선택</li>
          </ol>
          <div className="inline">
            <button onClick={() => safe(call('open:extensionDir'))}>확장 프로그램 폴더 열기</button>
            <button onClick={() => safe(call('clipboard', 'chrome://extensions'), '주소를 복사했습니다')}>chrome://extensions 복사</button>
          </div>
          <p className="muted small">이 방식으로 설치한 확장 프로그램은 자동 업데이트되지 않습니다. 프로그램이 업데이트된 뒤 호환되지 않으면 화면에 안내가 표시되며, 같은 폴더에서 다시 로드하면 됩니다. 확장 프로그램은 수집한 데이터를 이 PC의 프로그램(127.0.0.1)으로만 보내고, 로그인 정보나 쿠키는 읽지 않습니다.</p>
        </Card>
      </div>
      <Card title="수집 규칙" right={<span className="muted">현재 규칙 출처: {{ default: '기본(미검증)', cached: '저장된 원격 규칙', remote: '원격 규칙' }[st.rulesSource] || st.rulesSource}{st.rulesError ? ` · 원격 규칙 오류: ${st.rulesError}` : ''}</span>}>
        <p className="muted">"페이지에서 선택"을 누르고 Chrome의 제페토 방송 화면에서 해당 요소를 클릭하세요. 채팅은 <b>채팅 목록 영역 → 채팅 한 줄 → 닉네임 → 채팅 내용</b> 순서로 지정합니다. 항목이 비어 있는 기능은 수집하지 않습니다.</p>
        <div className="tabs">{Object.keys(FIELDS).map((f) => <button key={f} className={tab === f ? 'active' : ''} onClick={() => setTab(f)}>{FEATURE_LABEL[f]}</button>)}</div>
        {FIELDS[tab].map(([k, l]) => (
          <Row key={k} label={l}>
            <span className="inline grow">
              <Text value={rules[tab]?.[k] || ''} placeholder={eff?.[tab]?.[k] || ''} onChange={(v) => set(tab, k, v)} />
              {PICKABLE(k) && <button onClick={() => safe(call('connect:pick', `${tab}.${k}`))}>페이지에서 선택</button>}
            </span>
          </Row>
        ))}
        <Row label="라이브 페이지 주소 패턴" hint="정규식"><Text value={rules.livePageUrlPattern || ''} placeholder={eff?.livePageUrlPattern} onChange={(v) => setRules({ ...rules, livePageUrlPattern: v })} /></Row>
        <div className="inline"><button className="primary" onClick={save}>규칙 저장</button><button onClick={() => { setRules({}); }}>입력 초기화</button></div>
      </Card>
      <Card title="원격 수집 규칙 (프로그램 업데이트 없이 수집 복구)">
        <Row label="규칙 파일 주소 (https)"><Text value={settings.collector.rulesUrl} placeholder="https://.../collector-rules.json" onChange={(v) => patch({ collector: { rulesUrl: v } })} /></Row>
        <button onClick={async () => { const r: any = await safe(call('rules:refresh')); if (r) { setEff(r.rules); toast(r.ok ? (r.updated ? `규칙 ${r.version}을(를) 받았습니다` : '이미 최신 규칙입니다') : r.reason, r.ok ? 'ok' : 'error'); } }}>지금 확인</button>
        <p className="muted small">6시간마다 자동으로 확인합니다. 받은 규칙의 형식이 잘못되었으면 마지막으로 정상 작동한 규칙을 계속 사용합니다. 직접 지정한 항목이 원격 규칙보다 우선합니다.</p>
      </Card>
    </div>
  );
}

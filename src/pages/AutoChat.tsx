import React, { useEffect, useState } from 'react';
import { useStore, patch, call, safe, fmtTime } from '../api';
import { Card, Row, Toggle, Num, Select, Text } from '../ui';

const STATUS_LABEL: Record<string, string> = { sent: '보냄', failed: '실패', skipped: '건너뜀', dropped: '건너뜀', preview: '테스트' };
const TYPE_LABEL: Record<string, string> = { VIEWER_JOIN: '입장', BOOST: '부스트', DONATION: '후원', FOLLOW: '팔로우', GREETING: '정기 인삿말', MANUAL: '직접 전송', REPLY: '댓글 답변' };

function useAutoChatLog() {
  const [log, setLog] = useState<any[]>([]);
  useEffect(() => {
    call('autochat:log').then(setLog).catch(() => {});
    return window.zls.on('autoChat', (item) => setLog((l) => [item, ...l].slice(0, 50)));
  }, []);
  return log;
}

export default function AutoChatPage() {
  const s = useStore((x) => x.settings);
  const st = useStore((x) => x.status);
  const a = s.autoChat;
  const ac = st.autoChat || {};
  const log = useAutoChatLog();
  const [manual, setManual] = useState('');
  const set = (p: any) => patch({ autoChat: p });
  const ev = (k: string, p: any) => set({ [k]: p });
  const auto = s.collector?.streamerNick || s.collector?.lastStreamer || '';
  const me = a.myNickname || auto;
  const resting = st.luckyDrop && !st.luckyDrop.ended && s.luckyDrop.pauseAutoChat;
  const timer = a.mode === 'timer';
  const ready = ac.checked && ac.inputFound && !ac.reason;

  return (
    <div className="col">
      <div className="page-head">
        <div>
          <h2>자동 채팅</h2>
          <p className="muted">목소리를 내지 않는 방송이나 방송에 집중하느라 채팅을 못 칠 때, 입장 인사·감사 메시지나 정기 인삿말을 스트리머 계정으로 제페토 채팅에 자동으로 보냅니다.</p>
        </div>
        <div className="head-right">
          <span className="muted">자동 채팅 사용</span>
          <Toggle value={a.enabled} onChange={(v) => set({ enabled: v })} />
        </div>
      </div>

      {resting && a.enabled && <div className="okbox">럭키드롭 진행 중이라 자동 채팅을 쉬고 있습니다. 끝나면 다시 보냅니다.</div>}
      {ac.paused && a.enabled && <div className="warnbox">자동 채팅이 멈췄습니다: {ac.paused} 문제를 해결한 뒤 [상태 확인]을 누르면 다시 보냅니다.</div>}

      <div className="grid2">
        <Card title="1. 제페토 로그인 확인">
          <ol className="howto small">
            <li><b>방송 연결</b> 화면에서 제페토 창을 엽니다.</li>
            <li>제페토 창 오른쪽 위의 <b>로그인</b>을 눌러 <b>스트리머 본인 계정</b>으로 로그인합니다. 로그인은 다음에도 유지됩니다.</li>
            <li>로그인하면 제페토 목록에 내 방송이 나오지 않습니다. 제페토 앱에서 방송 <b>공유 → 링크 복사</b>를 한 뒤, <b>방송 연결</b> 화면의 <b>방송 링크로 열기</b>로 내 방송을 엽니다.</li>
            <li>아래 <b>상태 확인</b>을 누릅니다.</li>
          </ol>
          <Row label="제페토 로그인"><b>{ac.loggedIn === true ? '로그인됨' : ac.loggedIn === false ? '로그인 필요' : '확인 전'}</b></Row>
          <Row label="채팅 입력창"><b>{ac.inputFound === true ? `찾음${ac.placeholder ? ` ("${ac.placeholder}")` : ''}` : ac.inputFound === false ? '찾지 못함' : '확인 전'}</b></Row>
          {ac.reason && <div className="warnbox small">{ac.reason}</div>}
          {ready && <div className="okbox">자동 채팅을 보낼 수 있습니다.</div>}
          <div className="inline" style={{ marginTop: 8 }}>
            <button onClick={() => safe(call('zepeto:open'))}>제페토 창 열기</button>
            <button className="primary" onClick={() => safe(call('autochat:check'))}>상태 확인</button>
            <button onClick={() => { if (confirm('제페토 창에서 로그아웃할까요? 자동 채팅을 다시 쓰려면 다시 로그인해야 합니다.')) safe(call('autochat:logout'), '로그아웃했습니다'); }}>로그아웃</button>
          </div>
          <p className="muted small">로그인 정보는 프로그램 안의 제페토 창에만 저장되며, 프로그램은 비밀번호를 읽거나 저장하지 않습니다.</p>
        </Card>

        <Card title="2. 직접 보내 보기">
          <p className="muted small">자동 채팅을 켜기 전에 실제 방송 채팅에 한 줄을 보내 정말 올라가는지 확인하세요. 이 문구는 <b>내 방송 채팅에 실제로 올라갑니다.</b></p>
          <div className="inline">
            <input style={{ flex: 1 }} maxLength={100} placeholder="예: 오늘은 무음 방송이에요! 채팅으로 소통할게요 😊" value={manual} onChange={(e) => setManual(e.target.value)} />
            <button onClick={async () => { if (await safe(call('autochat:send', manual), '채팅을 보냈습니다')) setManual(''); }} disabled={!manual.trim()}>보내기</button>
          </div>
        </Card>

        <Card title="3. 자동 채팅 방식">
          <Row label="방식" hint="둘 중 하나만 동작합니다"><Select value={a.mode} onChange={(v) => set({ mode: v })} options={[['event', '시청자 반응 (입장 인사·감사 메시지)'], ['timer', '정기 인삿말 (정한 시간마다 한 번)']]} /></Row>
          <p className="muted small">두 방식 모두 제페토가 공식으로 제공하는 기능이 아닙니다. 제페토 이용약관의 자동화 수단 금지 항목에 해당할 수 있고, 불이익은 메시지를 보내는 스트리머 계정이 받을 수 있으니 확인하고 사용하세요.</p>
          {timer && <>
            <Row label="보내는 간격(분)" hint="켜거나 간격을 바꾸면 이 시간이 지난 뒤 처음 보냄"><Num value={a.timer.intervalMin} min={1} max={120} onChange={(v) => ev('timer', { intervalMin: v })} /></Row>
            <Row label="인삿말" hint="한 줄, 100자까지"><Text value={a.timer.text} onChange={(v) => ev('timer', { text: v })} /></Row>
            {!a.timer.text.trim() && <div className="warnbox small">인삿말이 비어 있어 보내지 않습니다.</div>}
            <p className="muted small">시청자 이름 없이 이 문구만 보냅니다. 입장 인사와 부스트·후원·팔로우 감사 메시지는 보내지 않습니다. 방송에 연결되어 있을 때만 보내고, 제페토 창 입력창에 쓰던 글이 있으면 그 차례는 건너뜁니다.</p>
          </>}
        </Card>

        {!timer && <>
        <Card title="기본 설정">
          <Row label="메시지 사이 최소 간격(초)" hint="너무 짧으면 도배로 보일 수 있어요"><Num value={a.minIntervalSec} min={1} max={30} onChange={(v) => set({ minIntervalSec: v })} /></Row>
          <Row label="대기 메시지 최대 개수" hint="넘치면 입장 인사부터 건너뜀"><Num value={a.maxQueue} min={1} max={20} onChange={(v) => set({ maxQueue: v })} /></Row>
          <Row label="내 닉네임" hint={`비워 두면 방송 채팅에서 "스트리머" 배지가 붙은 닉네임을 자동으로 사용${me ? ` (현재: ${me})` : ' (방송에서 채팅을 한 번 치면 알아냅니다)'}`}><Text value={a.myNickname} placeholder={auto} onChange={(v) => set({ myNickname: v })} /></Row>
          <p className="muted small">내 닉네임과 같은 시청자의 입장·팔로우에는 반응하지 않습니다. 문구에서 <code>{'{nick}'}</code>은 시청자 닉네임, <code>{'{item}'}</code>은 선물 이름(여러 개면 "ZOY 마이크 3개"), <code>{'{boost}'}</code>는 "부스트" 또는 "2번째 부스트"로 바뀝니다. 한 줄은 100자까지 보냅니다.</p>
        </Card>

        <Card title="입장 인사" right={<Toggle value={a.join.enabled} onChange={(v) => ev('join', { enabled: v })} />}>
          <Row label="문구"><Text value={a.join.text} onChange={(v) => ev('join', { text: v })} /></Row>
          <Row label="대상"><Select value={a.join.target} onChange={(v) => ev('join', { target: v })} options={[['all', '모든 시청자'], ['roles', 'VIP·매니저만']]} /></Row>
          <Row label="같은 시청자 다시 인사(분)" hint="나갔다 다시 들어와도 이 시간 안에는 인사하지 않음"><Num value={a.join.cooldownMin} min={0} max={720} onChange={(v) => ev('join', { cooldownMin: v })} /></Row>
        </Card>

        <Card title="부스트 감사" right={<Toggle value={a.boost.enabled} onChange={(v) => ev('boost', { enabled: v })} />}>
          <Row label="문구"><Text value={a.boost.text} onChange={(v) => ev('boost', { text: v })} /></Row>
          <Row label="묶어서 감사하는 시간(초)" hint="연속 부스트는 한 번만 감사"><Num value={a.boost.mergeSec} min={0} max={60} onChange={(v) => ev('boost', { mergeSec: v })} /></Row>
        </Card>

        <Card title="후원 감사" right={<Toggle value={a.donation.enabled} onChange={(v) => ev('donation', { enabled: v })} />}>
          <Row label="문구"><Text value={a.donation.text} onChange={(v) => ev('donation', { text: v })} /></Row>
          <Row label="묶어서 감사하는 시간(초)" hint="같은 선물을 연속으로 보내면 한 번만"><Num value={a.donation.mergeSec} min={0} max={60} onChange={(v) => ev('donation', { mergeSec: v })} /></Row>
          <Row label="최소 젬" hint="0이면 모든 선물. 젬 값을 정하지 않은 선물은 항상 감사"><Num value={a.donation.minGems} min={0} max={100000} onChange={(v) => ev('donation', { minGems: v })} /></Row>
        </Card>

        <Card title="팔로우 감사" right={<Toggle value={a.follow.enabled} onChange={(v) => ev('follow', { enabled: v })} />}>
          <Row label="문구"><Text value={a.follow.text} onChange={(v) => ev('follow', { text: v })} /></Row>
          <Row label="같은 시청자 다시 감사(분)"><Num value={a.follow.cooldownMin} min={0} max={720} onChange={(v) => ev('follow', { cooldownMin: v })} /></Row>
        </Card>

        <Card title="테스트 (채팅으로 보내지 않음)">
          <p className="muted small">가상의 이벤트로 어떤 문구가 나가는지 아래 기록에서 확인합니다. 테스트는 제페토 채팅으로 보내지 않습니다. 선물·부스트는 묶는 시간이 지난 뒤에 나타납니다.</p>
          <div className="inline">
            <button onClick={() => safe(call('test:run', 'join'))}>입장</button>
            <button onClick={() => safe(call('test:run', 'boost'))}>부스트</button>
            <button onClick={() => safe(call('test:run', 'boostNth'))}>3번째 부스트</button>
            <button onClick={() => safe(call('test:run', 'donation'))}>후원</button>
            <button onClick={() => safe(call('test:run', 'follow'))}>팔로우</button>
          </div>
        </Card>
        </>}
      </div>

      <Card title="최근 자동 채팅">
        <div className="log">
          <table>
            <thead><tr><th>시간</th><th>종류</th><th>문구</th><th>결과</th></tr></thead>
            <tbody>
              {log.length === 0 && <tr><td colSpan={4} className="muted center">아직 보낸 메시지가 없습니다.</td></tr>}
              {log.map((l, i) => (
                <tr key={i}>
                  <td className="small">{fmtTime(l.ts)}</td>
                  <td>{TYPE_LABEL[l.type] || l.type}</td>
                  <td>{l.text}</td>
                  <td title={l.reason}>{STATUS_LABEL[l.status] || l.status}{l.reason ? <div className="muted small">{l.reason}</div> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

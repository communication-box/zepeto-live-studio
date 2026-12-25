import React, { useEffect, useState } from 'react';
import { useStore, call, safe, patch, fmtTime } from '../api';
import { Card, Toggle, Preview } from '../ui';
import { useTranslate } from '../translate';
import { CommentList } from './Comments';

const TYPE_LABEL: Record<string, string> = {
  CHAT_MESSAGE: '채팅', DONATION: '후원', VIEWER_JOIN: '입장', BOOST: '부스트', FOLLOW: '팔로우', GEM_PROGRESS: '젬 목표', RANKING_UPDATE: '순위',
  VIEWER_ROLE_CHANGED: '역할 변경', VIP_ASSIGNED: 'VIP 지정', VIP_REMOVED: 'VIP 해제', MANAGER_ASSIGNED: '매니저 지정', MANAGER_REMOVED: '매니저 해제',
};

export const TESTS: [string, string][] = [
  ['chat', '일반 채팅'], ['vipChat', 'VIP 채팅'], ['managerChat', '매니저 채팅'], ['bothChat', 'VIP+매니저 채팅'],
  ['join', '일반 입장'], ['vipJoin', 'VIP 입장'], ['managerJoin', '매니저 입장'], ['bothJoin', 'VIP+매니저 입장'],
  ['donation', '후원'], ['specialDonation', '특별 후원'], ['vipDonation', 'VIP 후원'], ['boost', '부스트'], ['boostNth', 'N번째 부스트'], ['follow', '팔로우'], ['gemReached', '젬 목표 달성'], ['ranking', '순위 변경'],
];

export function TestPanel() {
  const testMode = useStore((s) => s.settings.testMode);
  return (
    <Card title="테스트 모드" right={<span className="inline">OBS에도 출력 <Toggle value={testMode} onChange={(v) => patch({ testMode: v })} /></span>}>
      <p className="muted">테스트 데이터는 방송 통계와 시청자 기록에 포함되지 않습니다. 아래 미리보기에는 항상 표시되고, OBS에는 "OBS에도 출력"을 켠 경우에만 표시됩니다.</p>
      <div className="btn-grid">
        {TESTS.map(([k, l]) => <button key={k} onClick={() => safe(call('test:run', k))}>{l}</button>)}
        <button className="ghost" onClick={() => safe(call('test:clear'), '테스트 순위를 초기화했습니다')}>테스트 순위 초기화</button>
      </div>
    </Card>
  );
}

export default function Dashboard({ go }: { go: (p: string) => void }) {
  const st = useStore((s) => s.status);
  const settings = useStore((s) => s.settings);
  const init = useStore((s) => s.init);
  const log = useStore((s) => s.log);
  const errors = useStore((s) => s.errors);
  const tr = useTranslate();
  const [recent, setRecent] = useState<any[]>([]);
  useEffect(() => { call('stats:list').then((r) => setRecent(r.slice(0, 5))); }, [st.sessionId]);

  const items: [string, boolean | null, string][] = [
    ['제페토 라이브 창', st.zepetoWindow || st.chrome, st.zepetoWindow ? '열림 (로그인 필요 없음)' : st.chrome ? 'Chrome 확장 연결됨' : '닫힘'],
    ['내 방송 감지', st.liveDetected, st.liveDetected ? (st.pageTitle || st.castId) : '창에서 내 방송을 클릭하세요'],
    ['현재 방송 연결', st.broadcast === 'connected' ? true : st.broadcast === 'verifying' ? null : false, { idle: '연결 안 됨', verifying: '데이터 수집 검증 중', connected: '연결됨', error: '오류' }[st.broadcast] || ''],
    ['채팅 수집', st.chatCollecting, st.chatCollecting ? `마지막 ${fmtTime(st.lastChatAt)}` : '수집 확인 안 됨'],
    ['이벤트 수집', Object.values(st.eventsCollecting || {}).some((v) => v === true) ? true : null,
      Object.entries(st.eventsCollecting || {}).map(([k, v]) => `${{ donation: '후원', join: '입장', boost: '부스트', follow: '팔로우' }[k]}:${v === true ? '수집 중' : v === false ? '불가' : '대기'}`).join(' · ')],
    ['OBS 연결', st.obsClients > 0 ? true : st.overlayClients > 0 ? null : false, st.obsClients > 0 ? `브라우저 소스 ${st.obsClients}개` : st.overlayClients > 0 ? `오버레이 ${st.overlayClients}개 (OBS 확인 안 됨)` : '연결된 브라우저 소스 없음'],
  ];

  return (
    <>
    <div className="page-head"><div><h2>대시보드</h2><p className="muted">방송 연결 상태와 실시간 이벤트를 한눈에 확인합니다.</p></div></div>
    <div className="grid2">
      <div className="col">
        <Card title="연결 상태" right={<div className="inline"><button onClick={() => go('connect')}>연결 화면</button><button className="primary" onClick={() => safe(call('zepeto:open'))}>{st.zepetoWindow ? '제페토 창 보기' : '▶ 방송 시작'}</button></div>}>
          <ul className="status-list">
            {items.map(([l, ok, d]) => <li key={l}><span className={`dot ${ok === null ? 'unk' : ok ? 'ok' : 'no'}`}><i /></span><b>{l}</b><span className="muted">{d}</span></li>)}
          </ul>
        </Card>
        <Card title="활성 모듈">
          <div className="chips">
            {init.modules.map((m: any) => <span key={m.id} className={`chip ${settings.modules[m.id]?.enabled !== false ? 'on' : ''}`}>{m.name}</span>)}
          </div>
          {errors.length > 0 && <div className="warnbox">모듈 오류: {errors.slice(0, 3).map((e) => `${e.module} (${e.error})`).join(', ')} — 다른 모듈은 계속 동작합니다.</div>}
        </Card>
        <TestPanel />
      </div>
      <div className="col">
        {tr?.config?.comments.on && <Card title="외국어 댓글" right={<button onClick={() => go('comments')}>모두 보기</button>}><CommentList t={tr} limit={3} /></Card>}
        <Card title="통합 오버레이 미리보기"><Preview path="all" height={480} /></Card>
        <Card title="실시간 이벤트 로그">
          <div className="log">
            {log.length === 0 && <p className="muted">아직 이벤트가 없습니다.</p>}
            {log.slice(0, 60).map((e) => (
              <div key={e.eventId} className={`logline ${e.source === 'test' ? 'test' : ''}`}>
                <time>{new Date(e.timestamp).toLocaleTimeString('ko-KR')}</time>
                <span className="tag">{TYPE_LABEL[e.eventType] || e.eventType}</span>
                {e.source === 'test' && <span className="tag t">TEST</span>}
                <b>{e.payload.nickname}</b> <span>{e.payload.message || e.payload.item || e.payload.kind || ''}</span>
              </div>
            ))}
          </div>
        </Card>
        <Card title="최근 방송 기록">
          {recent.length === 0 ? <p className="muted">저장된 방송 기록이 없습니다. 실제 방송을 연결하면 자동으로 기록됩니다.</p> : (
            <table><tbody>{recent.map((s) => <tr key={s.id}><td>{fmtTime(s.started_at)}</td><td>채팅 {s.chats || 0}</td><td>후원 {s.donations || 0}</td><td>참여자 {s.uniqueViewers || 0}</td></tr>)}</tbody></table>
          )}
        </Card>
      </div>
    </div>
    </>
  );
}

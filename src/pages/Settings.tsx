import React from 'react';
import { useStore, call, safe, patch } from '../api';
import { Card, Row, Toggle, Select } from '../ui';

const PRIORITY_LABEL: Record<string, string> = { individual: '개별 시청자 커스터마이징', role: 'VIP / 매니저 역할 디자인', default: '일반 시청자 기본 디자인' };
const UPDATE_TEXT: Record<string, string> = { idle: '대기', checking: '확인 중…', latest: '최신 버전입니다', downloading: '다운로드 중', ready: '설치 준비 완료', error: '오류', dev: '개발 모드' };

export default function Settings() {
  const s = useStore((x) => x.settings);
  const init = useStore((x) => x.init);
  const u = useStore((x) => x.update) || {};
  const pr: string[] = s.priority;
  const move = (i: number, d: number) => { const a = [...pr]; const j = i + d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; patch({ priority: a }); };

  return (
    <div className="col">
      <div className="page-head"><div><h2>설정</h2></div></div>
      <div className="grid2">
        <Card title="업데이트">
          <Row label="현재 버전"><b>v{init.version}</b></Row>
          <Row label="만든 사람"><b className="credit-text">made by. Ctrl+S crew</b></Row>
          <Row label="상태"><span>{UPDATE_TEXT[u.status] || u.status}{u.status === 'downloading' ? ` ${u.progress}%` : ''}{u.available ? ` (새 버전 ${u.available})` : ''}</span></Row>
          {u.error && <div className="warnbox small">{u.error}</div>}
          <Row label="자동 업데이트"><Toggle value={s.updates.auto} onChange={(v) => patch({ updates: { auto: v } })} /></Row>
          <Row label="업데이트 채널"><Select value={s.updates.channel} onChange={(v) => patch({ updates: { channel: v } })} options={[['latest', '안정판'], ['beta', '베타']]} /></Row>
          <div className="inline">
            <button onClick={() => safe(call('update:check'))}>지금 업데이트 확인</button>
            {u.status === 'ready' && <button className="primary" onClick={() => safe(call('update:install'))}>재시작하여 업데이트</button>}
          </div>
          <p className="muted small">새 버전은 백그라운드에서 받아지고, 다음에 프로그램을 종료할 때 자동으로 설치됩니다. 방송 연결 중에는 재시작하지 않습니다. 업데이트해도 VIP·매니저 목록, 테마, 방송 기록은 그대로 유지됩니다.</p>
        </Card>
        <Card title="디자인 적용 우선순위">
          <p className="muted small">위에 있을수록 우선 적용됩니다.</p>
          <ol className="prio">{pr.map((p, i) => <li key={p}><span>{i + 1}. {PRIORITY_LABEL[p]}</span><span><button onClick={() => move(i, -1)} disabled={i === 0}>▲</button><button onClick={() => move(i, 1)} disabled={i === pr.length - 1}>▼</button></span></li>)}</ol>
        </Card>
        <Card title="모듈 사용">
          {init.modules.map((m: any) => <Row key={m.id} label={m.name}><Toggle value={s.modules[m.id]?.enabled !== false} onChange={(v) => patch({ modules: { [m.id]: { enabled: v } } })} /></Row>)}
        </Card>
        <Card title="OBS 연동">
          <Row label="로컬 서버 포트" hint="변경 후 프로그램 재시작 필요"><input type="number" min={1024} max={65535} value={s.port} onChange={(e) => patch({ port: Number(e.target.value) })} /></Row>
          <ol className="howto small">
            <li>OBS의 소스 목록에서 <b>+ → 브라우저</b> 추가</li>
            <li>각 모듈 화면 위쪽의 URL을 복사해 붙여넣기 (통합 오버레이: /overlay/all)</li>
            <li>너비·높이를 방송 해상도와 같게 설정 (제페토 라이브 세로: 1080×1920)</li>
            <li>배경은 자동으로 투명하게 표시됩니다. 효과음을 쓰려면 "OBS를 통해 오디오 제어"를 켜세요.</li>
          </ol>
          <p className="muted small">포트를 바꾸면 Chrome 확장 프로그램 팝업에서도 같은 포트로 바꿔야 합니다.</p>
        </Card>
        <Card title="백업 및 복원">
          <p className="muted small">시청자, VIP·매니저 목록, 닉네임별 디자인, 모듈·오버레이 설정, 방송 기록을 하나의 파일로 저장합니다.</p>
          <div className="inline">
            <button onClick={() => safe(call('backup:create'), '백업 파일을 저장했습니다')}>백업 만들기</button>
            <button onClick={() => { if (confirm('백업에서 복원하면 현재 데이터가 백업 시점으로 바뀌고 프로그램이 다시 시작됩니다. 계속할까요?')) safe(call('backup:restore')); }}>백업에서 복원</button>
          </div>
          <p className="muted small">데이터 위치: {init.userData}</p>
        </Card>
      </div>
    </div>
  );
}

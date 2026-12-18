import React, { useEffect, useState } from 'react';
import { call, safe, fmtTime } from '../api';
import { Card } from '../ui';

const dur = (s: any) => (s.ended_at ? `${Math.round((s.ended_at - s.started_at) / 60000)}분` : '진행 중');

export default function Stats() {
  const [list, setList] = useState<any[]>([]);
  const [cur, setCur] = useState<any>(null);
  const [detail, setDetail] = useState<any>(null);
  useEffect(() => { call('stats:list').then(setList); }, []);
  useEffect(() => { if (cur) call('stats:detail', cur.id).then(setDetail); }, [cur]);

  // 날짜별 비교 (같은 날 여러 방송은 합산)
  const byDate = Object.values(list.reduce((acc: any, s) => {
    const k = new Date(s.started_at).toLocaleDateString('ko-KR');
    acc[k] = acc[k] || { date: k, chats: 0, donations: 0, gems: 0, joins: 0 };
    acc[k].chats += s.chats || 0; acc[k].donations += s.donations || 0; acc[k].gems += s.gems || 0; acc[k].joins += s.joins || 0;
    return acc;
  }, {})).slice(0, 14).reverse() as any[];
  const maxChats = Math.max(1, ...byDate.map((d) => d.chats));
  const maxHour = Math.max(1, ...(detail?.hourly || []).map((h: any) => h.n));

  return (
    <div className="col">
      <div className="page-head"><div><h2>방송 통계</h2><p className="muted">실제 방송에 연결되어 수집된 데이터만 기록됩니다. 테스트 모드 데이터는 포함되지 않습니다.</p></div></div>
      {list.length === 0 ? <Card><p className="muted">아직 기록된 방송이 없습니다. [방송 연결]에서 실제 방송을 연결하고 채팅 수집이 확인되면 자동으로 기록이 시작됩니다.</p></Card> : <>
        <Card title="날짜별 채팅 수">
          <div className="bars">{byDate.map((d) => <div key={d.date} className="bar" title={`채팅 ${d.chats} · 후원 ${d.donations} · 젬 ${d.gems}`}><i style={{ height: `${(d.chats / maxChats) * 100}%` }} /><span>{d.date.slice(5)}</span><b>{d.chats}</b></div>)}</div>
        </Card>
        <div className="grid2">
          <Card title="방송 목록">
            <table><thead><tr><th>시작</th><th>길이</th><th>채팅</th><th>참여자</th><th>후원</th><th>확인된 젬</th><th>입장</th><th>부스트</th></tr></thead>
              <tbody>{list.map((s) => (
                <tr key={s.id} className={cur?.id === s.id ? 'sel' : ''} onClick={() => setCur(s)} style={{ cursor: 'pointer' }}>
                  <td>{fmtTime(s.started_at)}</td><td>{dur(s)}</td><td>{s.chats || 0}</td><td>{s.uniqueViewers || 0}</td><td>{s.donations || 0}</td><td>{s.gems || 0}</td><td>{s.joins || 0}</td><td>{s.boosts || 0}</td>
                </tr>))}</tbody></table>
          </Card>
          <Card title={cur ? `${fmtTime(cur.started_at)} 방송 상세` : '방송을 선택하세요'} right={cur && <button onClick={() => safe(call('stats:csv', cur.id), 'CSV 파일로 저장했습니다')}>CSV 내보내기</button>}>
            {detail && <>
              <h4>시간대별 활동량</h4>
              <div className="bars small">{detail.hourly.map((h: any) => <div key={h.hour} className="bar"><i style={{ height: `${(h.n / maxHour) * 100}%` }} /><span>{h.hour}시</span><b>{h.n}</b></div>)}</div>
              <h4>참여 순위 / VIP·매니저 활동</h4>
              <table><thead><tr><th>#</th><th>닉네임</th><th>역할</th><th>채팅</th><th>후원</th></tr></thead>
                <tbody>{detail.top.map((t: any, i: number) => <tr key={t.viewer_key}><td>{i + 1}</td><td>{t.nickname}</td><td>{[t.is_vip && 'VIP', t.is_manager && '매니저'].filter(Boolean).join(' + ') || '-'}</td><td>{t.chats}</td><td>{t.donations}</td></tr>)}</tbody></table>
              <p className="muted small">역할은 현재 지정 상태 기준입니다.</p>
            </>}
          </Card>
        </div>
      </>}
    </div>
  );
}

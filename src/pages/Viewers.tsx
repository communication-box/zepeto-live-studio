import React, { useEffect, useState } from 'react';
import { useStore, call, safe, patch, fmtTime, ROLE_LABEL, toast } from '../api';
import { Card, Row, Color, Select, Text, AssetPick, Toggle, badgeInk } from '../ui';
import { setDesign } from './Chat';

const roleOf = (v: any) => (v.is_vip && v.is_manager ? 'both' : v.is_vip ? 'vip' : v.is_manager ? 'manager' : 'normal');

function RoleDesign({ role }: { role: 'vip' | 'manager' }) {
  const d = useStore((s) => s.settings.design);
  const r = d.roles[role];
  const set = (k: string, v: any) => setDesign({ roles: { [role]: { [k]: v } } });
  return (
    <Card title={`${ROLE_LABEL[role]} 표시 디자인`}>
      <div className="grid2 tight">
        <div>
          <Row label="배지 문구"><Text value={r.badge} onChange={(v) => set('badge', v)} /></Row>
          <Row label="배지 색상"><Color value={r.color} onChange={(v) => set('color', v)} /></Row>
          <Row label="닉네임 색상"><Color value={r.nickColor} onChange={(v) => set('nickColor', v)} /></Row>
        </div>
        <div>
          <Row label="채팅 테두리 / 프레임"><Color value={r.border} onChange={(v) => set('border', v)} /></Row>
          <Row label="채팅 효과"><Select value={r.effect} onChange={(v) => set('effect', v)} options={[['none', '없음'], ['sparkle', '반짝임'], ['stars', '별'], ['hearts', '하트']]} /></Row>
          <Row label="입장 효과음"><AssetPick kind="sound" value={r.sound} onChange={(v) => set('sound', v)} /></Row>
        </div>
      </div>
      <Row label="배지 표시 순서" hint="두 역할을 모두 가진 경우">
        <Select value={d.roles.badgeOrder.join(',')} onChange={(v) => setDesign({ roles: { badgeOrder: v.split(',') } })} options={[['manager,vip', '매니저 → VIP'], ['vip,manager', 'VIP → 매니저']]} />
      </Row>
      <div className="badge-demo"><span className="badge" style={{ background: r.color, color: badgeInk(r.color) }}>{r.badge}</span><b style={{ color: r.nickColor }}>예시닉네임</b> 안녕하세요!</div>
      <p className="muted small">이 역할은 Ctrl+S Live Supporter 안에서만 쓰는 분류이며, 제페토 계정의 공식 {ROLE_LABEL[role]} 권한과는 관계가 없습니다.</p>
      {role === 'manager' && <>
        <h4>제페토 공식 매니저 표시</h4>
        <p className="muted small">제페토 방송 화면에서 "매니저"로 표시되는 시청자는 자동으로 확인되어 목록에 "공식 매니저"로 표시됩니다. 위의 프로그램 내부 매니저와는 별개입니다.</p>
        <Row label="오버레이에 배지 표시"><Toggle value={d.roles.zepetoManager?.show !== false} onChange={(v) => setDesign({ roles: { zepetoManager: { show: v } } })} /></Row>
        <Row label="배지 문구"><Text value={d.roles.zepetoManager?.badge || ''} onChange={(v) => setDesign({ roles: { zepetoManager: { badge: v } } })} /></Row>
        <Row label="배지 색상"><Color value={d.roles.zepetoManager?.color || '#3458B8'} onChange={(v) => setDesign({ roles: { zepetoManager: { color: v } } })} /></Row>
      </>}
    </Card>
  );
}

function Detail({ v, onClose, reload }: { v: any; onClose: () => void; reload: () => void }) {
  const init = useStore((s) => s.init);
  const [memo, setMemo] = useState(v.memo || '');
  const [custom, setCustom] = useState<any>(() => { try { return JSON.parse(v.custom || '{}'); } catch { return {}; } });
  const [info, setInfo] = useState<any>({ sessions: [], history: [] });
  useEffect(() => { call('viewers:detail', v.key).then(setInfo); }, [v.key]);
  const save = async () => { await safe(call('viewers:update', v.key, { memo, custom }), '저장했습니다'); reload(); };
  const c = (k: string, val: any) => setCustom({ ...custom, [k]: val });
  return (
    <div className="drawer">
      <header><h3>{v.nickname}</h3><button onClick={onClose}>닫기</button></header>
      <p className="muted small">{v.user_id ? `사용자 식별 정보: ${v.user_id}` : '고유 식별 정보가 수집되지 않아 닉네임으로 관리합니다. 닉네임이 바뀌거나 같은 닉네임을 쓰는 다른 사람은 구분할 수 없습니다.'}</p>
      <div className="mini-stats">
        <span>채팅 <b>{v.chat_count}</b></span><span>후원 <b>{v.donation_count}</b></span><span>후원 젬 <b>{v.donation_amount}</b></span><span>팔로우 <b>{v.follow_count || 0}</b></span>{v.zepeto_manager ? <span>제페토 공식 매니저</span> : null}{v.fan_level ? <span>팬 레벨 <b>{v.fan_level}</b></span> : null}
      </div>
      <p className="muted small">VIP 지정: {fmtTime(v.vip_since)} · 매니저 지정: {fmtTime(v.manager_since)} · 마지막 활동: {fmtTime(v.last_seen)}</p>
      <Row label="메모"><textarea value={memo} onChange={(e) => setMemo(e.target.value)} rows={3} /></Row>
      <h4>닉네임별 개별 디자인</h4>
      <Row label="닉네임 색상"><Color value={custom.nickColor || ''} onChange={(x) => c('nickColor', x)} /></Row>
      <Row label="채팅 글자 색상"><Color value={custom.textColor || ''} onChange={(x) => c('textColor', x)} /></Row>
      <Row label="말풍선 테두리"><Color value={custom.border || ''} onChange={(x) => c('border', x)} /></Row>
      <Row label="닉네임 앞 아이콘" hint="이모지 또는 기호"><Text value={custom.icon || ''} onChange={(x) => c('icon', x)} /></Row>
      <Row label="효과"><Select value={custom.effect || ''} onChange={(x) => c('effect', x)} options={[['', '역할/기본 설정 사용'], ['none', '없음'], ['sparkle', '반짝임'], ['stars', '별'], ['hearts', '하트']]} /></Row>
      <Row label="전용 입장 메시지"><Text value={custom.welcome || ''} placeholder="{nick}님 어서오세요" onChange={(x) => c('welcome', x)} /></Row>
      <Row label="전용 효과음"><AssetPick kind="sound" value={custom.sound || ''} onChange={(x) => c('sound', x)} /></Row>
      {v.is_vip ? <Row label="VIP 후원 효과" hint="이 VIP가 후원할 때"><Select value={custom.vipFx || ''} onChange={(x) => c('vipFx', x)} options={[['', '설정 따름 (기본·랜덤)'], ...(init.vipFx || []).map((f: any) => [f.id, f.name] as [string, string])]} /></Row> : null}
      <div className="inline"><button className="primary" onClick={save}>저장</button><button onClick={() => setCustom({})}>개별 디자인 초기화</button></div>
      <h4>역할 변경 이력</h4>
      {info.history.length === 0 ? <p className="muted small">이력이 없습니다.</p> : <ul className="small">{info.history.map((h: any) => <li key={h.id}>{fmtTime(h.ts)} · {ROLE_LABEL[h.role]} {h.action === 'assigned' ? '지정' : '해제'}</li>)}</ul>}
      <h4>방송별 활동 기록</h4>
      {info.sessions.length === 0 ? <p className="muted small">실제 방송에서 수집된 기록이 없습니다.</p> : (
        <table><thead><tr><th>방송</th><th>채팅</th><th>후원</th><th>입장</th></tr></thead>
          <tbody>{info.sessions.map((s: any) => <tr key={s.id}><td>{fmtTime(s.started_at)}</td><td>{s.chats}</td><td>{s.donations}</td><td>{s.joins}</td></tr>)}</tbody></table>
      )}
    </div>
  );
}

export default function Viewers({ fixedRole }: { fixedRole?: 'vip' | 'manager' }) {
  const [list, setList] = useState<any[]>([]);
  const [q, setQ] = useState({ search: '', role: fixedRole || 'all', sort: fixedRole ? `${fixedRole}_since` : 'last_seen' });
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [detail, setDetail] = useState<any>(null);
  const [newNick, setNewNick] = useState('');
  const [showAll, setShowAll] = useState(false);
  const st = useStore((s) => s.status);
  const effectiveRole = fixedRole && !showAll ? fixedRole : q.role;
  const load = () => call('viewers:list', { ...q, role: effectiveRole }).then(setList);
  useEffect(() => { load(); }, [q, showAll, st.lastChatAt]);
  useEffect(() => { setQ({ search: '', role: fixedRole || 'all', sort: fixedRole ? `${fixedRole}_since` : 'last_seen' }); setShowAll(false); setSel(new Set()); }, [fixedRole]);

  const keys = [...sel];
  const setRole = async (role: string, on: boolean, ks = keys) => {
    if (!ks.length) return toast('시청자를 선택하세요', 'error');
    const n = await safe(call('viewers:setRole', ks, role, on));
    if (n !== undefined) toast(`${n}명의 ${ROLE_LABEL[role]} ${on ? '지정' : '해제'} 완료`, 'ok');
    setSel(new Set());
    load();
  };
  const setCombined = async (target: string) => {
    if (!keys.length) return toast('시청자를 선택하세요', 'error');
    await call('viewers:setRole', keys, 'vip', target === 'vip' || target === 'both');
    await call('viewers:setRole', keys, 'manager', target === 'manager' || target === 'both');
    toast(`${keys.length}명의 역할을 ${ROLE_LABEL[target]}(으)로 변경했습니다`, 'ok');
    setSel(new Set());
    load();
  };
  // 직접 추가 입력창 아래에 일치하는 시청자 계정 목록
  const [sugg, setSugg] = useState<any[]>([]);
  const [suggOpen, setSuggOpen] = useState(false);
  useEffect(() => {
    const t = newNick.trim();
    if (!t) { setSugg([]); return; }
    const id = setTimeout(() => call('viewers:list', { search: t, role: 'all', sort: 'last_seen' }).then((r: any[]) => setSugg(r.slice(0, 8))), 120);
    return () => clearTimeout(id);
  }, [newNick]);
  const pickSugg = async (v: any) => {
    setSuggOpen(false);
    setNewNick('');
    if (fixedRole) {
      const has = fixedRole === 'vip' ? v.is_vip : v.is_manager;
      if (has) return toast(`${v.nickname}님은 이미 ${ROLE_LABEL[fixedRole]}입니다`);
      await setRole(fixedRole, true, [v.key]);
    } else {
      setQ({ ...q, search: v.nickname });
    }
  };
  const removeViewers = async () => {
    if (!keys.length) return toast('삭제할 시청자를 선택하세요', 'error');
    const names = list.filter((v) => sel.has(v.key)).slice(0, 3).map((v) => v.nickname).join(', ');
    if (!window.confirm(`${names}${keys.length > 3 ? ` 외 ${keys.length - 3}명` : ''}을(를) 삭제할까요?\n메모, 닉네임별 디자인, VIP·매니저 지정과 역할 이력이 함께 지워지며 되돌릴 수 없습니다.\n(지난 방송 통계의 채팅·후원 수는 유지됩니다)`)) return;
    const n = await safe(call('viewers:delete', keys));
    if (n !== undefined) toast(`${n}명을 삭제했습니다`, 'ok');
    setSel(new Set());
    if (detail && keys.includes(detail.key)) setDetail(null);
    load();
  };
  const addViewer = async () => {
    const v: any = await safe(call('viewers:add', newNick));
    if (!v) return;
    setNewNick('');
    if (fixedRole) await setRole(fixedRole, true, [v.key]); else load();
  };

  // VIP별 후원 효과 (VIP만 해당, 시청자 개별 디자인 custom.vipFx에 저장)
  const init = useStore((s) => s.init);
  const fxOptions: [string, string][] = [['', '설정 따름 (기본·랜덤)'], ...(init.vipFx || []).map((f: any) => [f.id, f.name] as [string, string])];
  const customOf = (v: any) => { try { return JSON.parse(v.custom || '{}'); } catch { return {}; } };
  const vipFxOf = (v: any) => customOf(v).vipFx || '';
  const setVipFx = async (v: any, id: string) => {
    const c = customOf(v);
    if (id) c.vipFx = id; else delete c.vipFx;
    await safe(call('viewers:update', v.key, { custom: c }), id ? `${v.nickname}님의 후원 효과를 정했습니다` : `${v.nickname}님은 기본 설정을 따릅니다`);
    load();
  };
  const title = fixedRole ? `${ROLE_LABEL[fixedRole]} 관리` : '시청자 통합 관리';
  return (
    <div className="col">
      <div className="page-head"><div><h2>{title}</h2><p className="muted">{fixedRole ? `${ROLE_LABEL[fixedRole]}는 방송 진행자가 직접 지정하는 프로그램 내부 역할입니다. 한 시청자가 VIP와 매니저를 동시에 가질 수 있습니다.` : '수집된 모든 시청자와 역할을 관리합니다. 실제 방송에서 수집된 데이터만 집계됩니다.'}</p></div></div>
      {fixedRole && <RoleDesign role={fixedRole} />}
      <Card title={fixedRole && !showAll ? `${ROLE_LABEL[fixedRole]} 목록 (${list.length}명)` : `시청자 목록 (${list.length}명)`}
        right={fixedRole && <span className="inline"><button className={!showAll ? 'active' : ''} onClick={() => setShowAll(false)}>{ROLE_LABEL[fixedRole]}만</button><button className={showAll ? 'active' : ''} onClick={() => setShowAll(true)}>전체 시청자에서 선택</button></span>}>
        <div className="toolbar">
          <input placeholder="닉네임 검색" value={q.search} onChange={(e) => setQ({ ...q, search: e.target.value })} />
          {(!fixedRole || showAll) && <select value={q.role} onChange={(e) => setQ({ ...q, role: e.target.value })}>
            <option value="all">전체 역할</option><option value="normal">일반 시청자</option><option value="vip">VIP만 보기</option><option value="manager">매니저만 보기</option><option value="both">VIP + 매니저</option>
          </select>}
          <select value={q.sort} onChange={(e) => setQ({ ...q, sort: e.target.value })}>
            <option value="last_seen">최근 방문 순</option><option value="chat">채팅 많은 순</option><option value="donation">후원 젬 많은 순</option><option value="nickname">닉네임 순</option>
            <option value="vip_since">VIP 지정일 순</option><option value="manager_since">매니저 지정일 순</option>
          </select>
          <span className="spacer" />
          <span className="suggest-wrap">
            <input placeholder="닉네임으로 직접 추가" value={newNick} onChange={(e) => { setNewNick(e.target.value); setSuggOpen(true); }} onFocus={() => setSuggOpen(true)} onBlur={() => setTimeout(() => setSuggOpen(false), 150)} onKeyDown={(e) => { if (e.key === 'Enter') { setSuggOpen(false); addViewer(); } if (e.key === 'Escape') setSuggOpen(false); }} />
            {suggOpen && newNick.trim() && (
              <div className="suggest">
                {sugg.length === 0 ? <div className="suggest-empty">일치하는 시청자가 없습니다. Enter를 누르면 새로 추가합니다.</div> : sugg.map((v) => (
                  <button key={v.key} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pickSugg(v)}>
                    {v.profile ? <img className="pf" src={v.profile} alt="" /> : <span className="pf" />}
                    <span className="nm">{v.nickname}</span>
                    {roleOf(v) !== 'normal' && <span className={`role r-${roleOf(v)}`}>{ROLE_LABEL[roleOf(v)]}</span>}
                    <small className="muted">채팅 {v.chat_count} · {fmtTime(v.last_seen)}</small>
                  </button>
                ))}
              </div>
            )}
          </span>
          <button onClick={addViewer}>{fixedRole ? `${ROLE_LABEL[fixedRole]}로 추가` : '추가'}</button>
        </div>
        <div className="toolbar">
          <span className="muted">{sel.size}명 선택</span>
          {(!fixedRole || fixedRole === 'vip') && <><button onClick={() => setRole('vip', true)}>VIP 지정</button><button onClick={() => setRole('vip', false)}>VIP 해제</button></>}
          {(!fixedRole || fixedRole === 'manager') && <><button onClick={() => setRole('manager', true)}>매니저 지정</button><button onClick={() => setRole('manager', false)}>매니저 해제</button></>}
          {!fixedRole && <select value="" onChange={(e) => e.target.value && setCombined(e.target.value)}><option value="">역할 일괄 변경…</option>{Object.entries(ROLE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>}
          {!fixedRole && <><span className="spacer" /><button className="danger" onClick={removeViewers} disabled={!sel.size}>선택 삭제</button></>}
        </div>
        <table className="viewers">
          <thead><tr>
            <th><input type="checkbox" checked={list.length > 0 && sel.size === list.length} onChange={(e) => setSel(e.target.checked ? new Set(list.map((v) => v.key)) : new Set())} /></th>
            <th></th><th>닉네임</th><th>역할</th>{fixedRole === 'vip' && !showAll && <th>VIP 후원 효과</th>}<th>채팅</th><th>후원</th><th>후원 젬</th><th>팔로우</th><th>마지막 활동</th><th>메모</th>
          </tr></thead>
          <tbody>
            {list.length === 0 && <tr><td colSpan={fixedRole === 'vip' && !showAll ? 11 : 10} className="muted center">{fixedRole && !showAll ? `지정된 ${ROLE_LABEL[fixedRole]}가 없습니다. 위에서 닉네임으로 추가하거나 "전체 시청자에서 선택"을 누르세요.` : '아직 수집된 시청자가 없습니다.'}</td></tr>}
            {list.map((v) => (
              <tr key={v.key} className={sel.has(v.key) ? 'sel' : ''} onDoubleClick={() => setDetail(v)}>
                <td><input type="checkbox" checked={sel.has(v.key)} onChange={(e) => { const n = new Set(sel); e.target.checked ? n.add(v.key) : n.delete(v.key); setSel(n); }} /></td>
                <td>{v.profile ? <img className="pf" src={v.profile} alt="" /> : <span className="pf" />}</td>
                <td><a onClick={() => setDetail(v)}>{v.nickname}</a>{!v.user_id && <small className="muted" title="고유 식별 정보 없음"> (닉네임 기준)</small>}</td>
                <td><span className={`role r-${roleOf(v)}`}>{ROLE_LABEL[roleOf(v)]}</span>{v.zepeto_manager ? <span className="role" title="제페토 방송 화면에 매니저로 표시된 시청자"> 공식 매니저</span> : null}{v.fan_level ? <small className="muted"> Lv.{v.fan_level}</small> : null}</td>
                {fixedRole === 'vip' && !showAll && <td onDoubleClick={(e) => e.stopPropagation()}><Select value={vipFxOf(v)} onChange={(id) => setVipFx(v, id)} options={fxOptions} /></td>}
                <td>{v.chat_count}</td><td>{v.donation_count}</td><td>{v.donation_amount}</td><td>{v.follow_count ? '✓' : ''}</td>
                <td>{fmtTime(v.last_seen)}</td><td className="memo">{v.memo}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="muted small">행을 두 번 클릭하거나 닉네임을 누르면 메모, 닉네임별 디자인, 역할 이력, 방송별 기록을 볼 수 있습니다.</p>
      </Card>
      {detail && <Detail v={detail} onClose={() => setDetail(null)} reload={load} />}
    </div>
  );
}

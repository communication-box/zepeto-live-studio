import React, { useEffect, useState } from 'react';
import { useStore, useToastHost, call, safe } from './api';
import Dashboard from './pages/Dashboard';
import Connect from './pages/Connect';
import ChatPage from './pages/Chat';
import { DonationPage, GemGoalPage, EntryPage, BoostPage, RankingPage } from './pages/Modules';
import Viewers from './pages/Viewers';
import Editor from './pages/Editor';
import Themes from './pages/Themes';
import Stats from './pages/Stats';
import Settings from './pages/Settings';
import VipFxPage from './pages/VipFx';
import LuckyDropPage from './pages/LuckyDrop';
import AutoChatPage from './pages/AutoChat';
import TranslatePage from './pages/Translate';
import CommentsPage from './pages/Comments';
import { useTranslate, micOk } from './translate';

// 큰 카테고리 버튼을 누르면 그 안의 메뉴가 펼쳐진다. 묶음 이름이 있으면 메뉴 위에 작게 표시
type Item = [string, string, string];
const MENU: { name: string; icon: string; groups: [string, Item[]][] }[] = [
  { name: '방송', icon: '◉', groups: [['', [['dashboard', '대시보드', '◉'], ['connect', '방송 연결', '⇄'], ['autochat', '자동 채팅', '✎'], ['stats', '방송 통계', '▤']]]] },
  { name: '확장팩', icon: '✚', groups: [['', [['translate', '실시간 번역', '文'], ['comments', '외국어 댓글', '答']]]] },
  { name: '시청자', icon: '☺', groups: [['', [['vip', 'VIP 관리', '★'], ['vipfx', 'VIP 후원 효과', '✦'], ['manager', '매니저 관리', '⚑'], ['viewers', '시청자 통합 관리', '☺']]]] },
  { name: '꾸미기', icon: '▣', groups: [
    ['방송 화면 모듈', [['chat', '실시간 채팅', '✉'], ['donation', '후원 관리', '❤'], ['gem', '젬 목표', '◆'], ['entry', '입장 알림', '➜'], ['boost', '부스트', '⚡'], ['ranking', '참여 순위', '♛'], ['lucky', '럭키드롭', '♣']]],
    ['디자인', [['editor', '오버레이 편집기', '▣'], ['themes', '테마 관리', '◐']]],
  ] },
  { name: '설정', icon: '⚙', groups: [['', [['settings', '설정', '⚙']]]] },
];

function StatusDot({ ok, label }: { ok: boolean | null; label: string }) {
  return <span className={`dot ${ok === null ? 'unk' : ok ? 'ok' : 'no'}`} title={label}><i />{label}</span>;
}

function UpdateBanner() {
  const u = useStore((s) => s.update);
  const [hide, setHide] = useState(false);
  if (!u || hide) return null;
  if (u.justUpdated) {
    return (
      <div className="banner ok">
        <b>{u.justUpdated.to} 버전으로 업데이트되었습니다.</b>
        {u.justUpdated.notes && <span className="notes">{u.justUpdated.notes.replace(/<[^>]+>/g, ' ').slice(0, 300)}</span>}
        <button onClick={() => setHide(true)}>닫기</button>
      </div>
    );
  }
  if (u.status === 'downloading') return <div className="banner">새 버전 {u.available} 다운로드 중… {u.progress}%</div>;
  if (u.status === 'ready') {
    return (
      <div className="banner ok">
        새 버전 {u.available} 준비 완료. 지금 재시작하거나, 다음에 프로그램을 종료할 때 자동으로 설치됩니다.
        <button onClick={() => safe(call('update:install'))}>지금 재시작하여 업데이트</button>
        <button onClick={() => setHide(true)}>다음 종료 시 업데이트</button>
      </div>
    );
  }
  return null;
}

const categoryOf = (page: string) => MENU.find((c) => c.groups.some(([, items]) => items.some(([id]) => id === page)))?.name || '';

export default function App() {
  const [page, setPage] = useState('dashboard');
  const st = useStore((s) => s.status);
  const settings = useStore((s) => s.settings);
  const init = useStore((s) => s.init);
  const tr = useTranslate();
  // 외국어 댓글 화면을 보지 않는 동안 새로 온 댓글 수
  const [seen, setSeen] = useState(0);
  const replies = tr?.comments.items || [];
  const newest = replies.length ? replies[replies.length - 1].id : 0;
  useEffect(() => { if (page === 'comments') setSeen(newest); }, [page, newest]);
  const unread = replies.filter((i: any) => i.id > seen).length;
  const toasts = useToastHost();
  const [openCat, setOpenCat] = useState(categoryOf('dashboard')); // 펼친 카테고리 (한 번에 하나)
  const go = (p: string) => { setPage(p); setOpenCat(categoryOf(p)); };

  const body = {
    dashboard: <Dashboard go={go} />, connect: <Connect />, chat: <ChatPage />, autochat: <AutoChatPage />, translate: <TranslatePage />, comments: <CommentsPage go={go} />, lucky: <LuckyDropPage />, donation: <DonationPage />, vipfx: <VipFxPage />, gem: <GemGoalPage />,
    entry: <EntryPage />, boost: <BoostPage />, ranking: <RankingPage />, vip: <Viewers fixedRole="vip" />, manager: <Viewers fixedRole="manager" />,
    viewers: <Viewers />, editor: <Editor />, themes: <Themes />, stats: <Stats />, settings: <Settings />,
  }[page];

  return (
    <div className="app">
      <aside>
        <div className="brand"><img src="./icon.png" alt="" /><div><b>Ctrl+S</b><span>LIVE SUPPORTER</span></div></div>
        <nav>
          {MENU.map((c) => {
            const items = c.groups.flatMap(([, list]) => list);
            const single = items.length === 1; // 메뉴가 하나뿐이면 바로 연다
            const open = !single && openCat === c.name;
            const here = categoryOf(page) === c.name;
            const badge = page !== 'comments' && unread > 0 && <span className="unread">{unread}</span>;
            return (
              <section key={c.name} className="navcat">
                <button className={`cat ${here ? 'here' : ''}`} aria-expanded={single ? undefined : open} onClick={() => (single ? go(items[0][0]) : setOpenCat(open ? '' : c.name))}>
                  <i>{c.icon}</i>{c.name}{!open && items.some(([id]) => id === 'comments') && badge}{!single && <span className="arrow" aria-hidden="true">›</span>}
                </button>
                {open && c.groups.map(([sub, list]) => (
                  <div key={sub} className="navsub">
                    {sub && <div className="navlabel">{sub}</div>}
                    {list.map(([id, label, ic]) => (
                      <button key={id} className={page === id ? 'active' : ''} onClick={() => go(id)}><i>{ic}</i>{label}{id === 'comments' && badge}</button>
                    ))}
                  </div>
                ))}
              </section>
            );
          })}
        </nav>
        <div className="ver">v{init.version}<span className="credit">made by. Ctrl+S crew</span></div>
      </aside>
      <main>
        <header className="topbar">
          <StatusDot ok={st.zepetoWindow || st.chrome} label="제페토 창" />
          <StatusDot ok={st.liveDetected} label="내 방송" />
          <StatusDot ok={st.broadcast === 'connected' ? true : st.broadcast === 'verifying' ? null : false} label={st.broadcast === 'verifying' ? '검증 중' : '방송 연결'} />
          <StatusDot ok={st.chatCollecting} label="채팅 수집" />
          {settings.autoChat?.enabled && <StatusDot ok={st.autoChat?.paused ? false : st.autoChat?.checked && !st.autoChat?.reason ? true : null} label="자동 채팅" />}
          {tr?.config.enabled && <StatusDot ok={micOk(tr)} label="실시간 번역" />}
          <StatusDot ok={st.obsClients > 0 ? true : st.overlayClients > 0 ? null : false} label={`OBS ${st.obsClients || 0}`} />
          <span className="spacer" />
          {settings.testMode && <span className="pill warn">테스트 모드: OBS에 테스트 이벤트 출력 중</span>}
        </header>
        <UpdateBanner />
        {st.lastError && <div className="banner err">{st.lastError}<span className="spacer" /><button onClick={() => safe(call('status:dismiss'))}>닫기</button></div>}
        <div className="content">{body}</div>
      </main>
      <div className="toasts">{toasts.map((t) => <div key={t.id} className={`toast ${t.kind}`}>{t.m}</div>)}</div>
    </div>
  );
}

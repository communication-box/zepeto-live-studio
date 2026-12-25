import React, { useState } from 'react';
import { useStore, call, safe, toast } from '../api';
import { useTranslate, patchTranslate } from '../translate';
import { Card, Row, Toggle } from '../ui';
import { StartCard } from './Translate';

const MAX = 100;

function Comment({ i, t }: { i: any; t: any }) {
  const [mine, setMine] = useState('');
  const [draft, setDraft] = useState<{ text: string; meaning: string; sound: string } | null>(null);
  const [busy, setBusy] = useState('');
  const lang = t.langs.find((l: any) => l.code === i.lang);
  const send = async (text: string) => {
    setBusy('send');
    if (await safe(call('comments:send', i.id, text), '제페토 채팅에 보냈습니다')) { setDraft(null); setMine(''); }
    setBusy('');
  };
  const translate = async () => {
    setBusy('tr');
    const r = await safe(call('comments:translate', i.id, mine));
    if (r) setDraft(r);
    setBusy('');
  };
  return (
    <div className="fc">
      <div className="fc-head">
        <span className="tag">{lang?.name || '확인 중'}</span><b>{i.nickname}</b>{i.test && <span className="tag t">시험</span>}
        <time className="muted small">{new Date(i.at).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}</time>
        <button className="ghost" aria-label="댓글 숨기기" onClick={() => safe(call('comments:dismiss', i.id))}>✕</button>
      </div>
      {i.meaning && <p className="fc-ko">{i.meaning}</p>}
      <p className="fc-src muted" lang={i.lang}>{i.text}</p>
      {i.sound && <p className="fc-sound">{i.sound}</p>}
      {i.status === 'failed' && <div className="warnbox small">{i.error} <button onClick={() => safe(call('comments:retry', i.id))}>다시 해석</button></div>}
      {i.status === 'waiting' && <p className="muted small">해석하는 중…</p>}
      {i.sent && <div className="okbox small">보낸 답변: <span lang={i.lang}>{i.sent}</span></div>}
      {i.status === 'done' && !i.sent && !draft && i.replies.map((r: any, k: number) => (
        <div key={k} className="fc-reply">
          <div><span lang={i.lang}>{r.text}</span>{r.sound && <span className="fc-sound">{r.sound}</span>}<span className="muted small">{r.meaning}</span></div>
          <button onClick={() => setDraft(r)}>고치기</button>
          <button disabled={Boolean(busy) || i.test} onClick={() => send(r.text)}>보내기</button>
        </div>
      ))}
      {i.status === 'done' && !draft && (
        <form className="inline grow" onSubmit={(e) => { e.preventDefault(); if (mine.trim() && !busy) translate(); }}>
          <input placeholder={i.sent ? '한 번 더 답변하기' : '직접 답변 쓰기'} maxLength={200} value={mine} onChange={(e) => setMine(e.target.value)} />
          <button type="submit" disabled={!mine.trim() || Boolean(busy)}>{busy === 'tr' ? '번역 중…' : `${lang?.name || ''}로 번역`}</button>
        </form>
      )}
      {draft && (
        <div className="fc-draft">
          <input lang={i.lang} aria-label="보낼 답변" value={draft.text} onChange={(e) => setDraft({ text: e.target.value, meaning: '', sound: '' })} />
          {draft.sound && <p className="fc-sound">{draft.sound}</p>}
          <p className="muted small">{draft.meaning ? `뜻: ${draft.meaning}` : '직접 고친 문장입니다.'} <span className={draft.text.length > MAX ? 'over' : ''}>{draft.text.length}/{MAX}자</span></p>
          <div className="inline">
            <button className="primary" disabled={Boolean(busy) || i.test || !draft.text.trim() || draft.text.length > MAX} onClick={() => send(draft.text)}>{busy === 'send' ? '보내는 중…' : '채팅에 보내기'}</button>
            <button onClick={() => setDraft(null)}>취소</button>
          </div>
        </div>
      )}
    </div>
  );
}

export function CommentList({ t, limit = 40 }: { t: any; limit?: number }) {
  const items = [...t.comments.items].reverse().slice(0, limit);
  return (
    <>
      {t.comments.problem && <div className="warnbox small">{t.comments.problem}</div>}
      {items.map((i) => <Comment key={i.id} i={i} t={t} />)}
      {!items.length && <p className="muted">{t.comments.waiting ? '댓글을 해석하는 중…' : '아직 외국어 댓글이 없습니다.'}</p>}
    </>
  );
}

export default function CommentsPage({ go }: { go: (p: string) => void }) {
  const t = useTranslate();
  const st = useStore((s) => s.status);
  const [sample, setSample] = useState('');
  if (!t) return <div className="col"><div className="page-head"><div><h2>외국어 댓글</h2><p className="muted">번역 모듈을 불러오지 못했습니다. 프로그램의 다른 기능은 그대로 쓸 수 있습니다.</p></div></div></div>;
  const c = t.config.comments;
  const set = (p: any) => safe(patchTranslate({ comments: p }));
  const names = t.comments.langs.map((l: string) => t.langs.find((x: any) => x.code === l).name);
  const ac = st.autoChat || {};
  return (
    <div className="col">
      <div className="page-head">
        <div><h2>외국어 댓글</h2><p className="muted">켜 둔 번역 언어로 올라온 댓글을 해석하고, 그 언어로 답변할 수 있게 돕습니다. 보내기를 눌러야만 채팅에 올라갑니다.</p></div>
        <div className="head-right"><span className="muted">댓글 해석 사용</span><Toggle value={c.on} onChange={(v) => (v && !t.hasKey ? toast('먼저 아래의 [무료로 시작하기]를 눌러 주세요') : set({ on: v }))} /></div>
      </div>
      {!t.hasKey && <StartCard t={t} use="comments" />}
      {t.hasKey && !names.length && <div className="warnbox">켜 둔 번역 언어가 없어 해석할 댓글이 없습니다. <button onClick={() => go('translate')}>언어 고르기</button></div>}
      <div className="grid2 fc-grid">
        <Card title="댓글" right={t.comments.items.length > 0 && <button className="ghost" onClick={() => safe(call('comments:clear'))}>모두 지우기</button>}><CommentList t={t} /></Card>
        <div className="col">
          <Card title="설정">
            <Row label="해석하는 언어" hint="실시간 번역에서 켠 언어"><span>{names.join(', ') || '없음'}</span></Row>
            <Row label="추천 답변" hint="댓글마다 두 가지"><Toggle value={c.suggest} onChange={(v) => set({ suggest: v })} /></Row>
            <Row label="한글 발음" hint="일본어와 영어만. 채팅에는 보내지 않음"><Toggle value={c.sound} onChange={(v) => set({ sound: v })} /></Row>
            <p className="muted small">마이크 번역을 켜지 않아도 쓸 수 있습니다. 해석할 댓글의 내용만 Google로 보내고 닉네임은 보내지 않습니다. 무료로 쓰면 그 내용이 Google의 제품 개선에 쓰일 수 있습니다.</p>
          </Card>
          <Card title="답변 보낼 준비">
            <Row label="제페토 창"><b>{st.zepetoWindow ? '열림' : '닫힘'}</b></Row>
            <Row label="제페토 로그인"><b>{ac.loggedIn === true ? '로그인됨' : ac.loggedIn === false ? '로그인 필요' : '확인 전'}</b></Row>
            {ac.reason && <div className="warnbox small">{ac.reason}</div>}
            <div className="inline" style={{ marginTop: 8 }}>
              <button onClick={() => safe(call('zepeto:open'))}>제페토 창 열기</button>
              <button onClick={() => safe(call('autochat:check'))}>상태 확인</button>
            </div>
            <p className="muted small">답변은 제페토 창에 로그인한 스트리머 계정으로 올라갑니다. 댓글을 읽기만 할 때는 로그인하지 않아도 됩니다.</p>
          </Card>
          <Card title="시험하기">
            <form className="inline grow" onSubmit={async (e) => { e.preventDefault(); if (await safe(call('comments:test', sample))) setSample(''); }}>
              <input placeholder="예: Your outfit is so cute today!" maxLength={200} value={sample} onChange={(e) => setSample(e.target.value)} />
              <button type="submit" disabled={!sample.trim() || !t.hasKey}>해석</button>
            </form>
            <p className="muted small">외국어 댓글이 올라온 것처럼 해석과 추천 답변을 확인합니다. 시험 댓글의 답변은 채팅에 보내지 않습니다.</p>
          </Card>
        </div>
      </div>
    </div>
  );
}

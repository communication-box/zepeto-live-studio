import React, { useState } from 'react';
import { useStore, call, safe, toast } from '../api';
import { useTranslate, patchTranslate, useMic } from '../translate';
import { Card, Row, Toggle, Num, Select, Color, FontSelect } from '../ui';

const set = (p: any) => safe(patchTranslate(p));
const STT: Record<string, string> = { off: '꺼짐', connecting: '연결 중…', ready: '연결됨', reconnecting: '연결이 끊겨 다시 연결하는 중…', error: '멈춤' };
const MIC: Record<string, string> = { off: '꺼짐', starting: '준비 중…', on: '듣는 중', error: '문제 있음' };
const LINE: Record<string, string> = { waiting: '기다리는 중', working: '번역 중…', failed: '실패', skipped: '건너뜀' };
const WEIGHTS: [string, string][] = [['400', '보통'], ['600', '약간 굵게'], ['700', '굵게'], ['900', '아주 굵게']];

// 키가 없을 때: 구글에서 키를 복사해 오면 프로그램이 알아채고 등록한다
export function StartCard({ t, use }: { t: any; use: 'subtitle' | 'comments' }) {
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const f = t.keyFlow;
  const start = () => safe(call('translate:keyStart', use));
  const run = async (p: () => Promise<any>, ok: string) => { setBusy(true); await safe(p(), ok); setBusy(false); };
  const on = use === 'comments' ? '댓글 해석을' : '번역을';
  return (
    <Card title="무료로 시작하기">
      {f.status === 'found' ? (
        <div className="start-key">
          <p><b>복사한 키를 찾았습니다.</b> 이 키를 등록할까요? <code>{f.masked}</code></p>
          <p className="muted small">등록하면 {on} 바로 켭니다.{use === 'subtitle' && ' 마이크도 함께 켜집니다.'} 키는 이 PC에 암호화해 저장합니다.</p>
          <div className="inline"><button className="primary" disabled={busy} onClick={() => run(() => call('translate:keyAccept'), '등록했습니다. 이제 바로 쓸 수 있습니다')}>{busy ? '확인 중…' : '등록'}</button><button disabled={busy} onClick={start}>다른 키로 하기</button></div>
        </div>
      ) : f.status === 'waiting' ? (
        <div className="start-key">
          <p><b>열린 구글 페이지에서 키를 복사해 주세요.</b></p>
          <ol className="howto"><li>구글 계정으로 로그인합니다.</li><li><b>API 키 만들기</b>를 누릅니다. 이미 키가 있으면 그 키를 써도 됩니다.</li><li>키 옆의 <b>복사</b>를 누릅니다.</li></ol>
          <p className="muted small">복사하면 이 화면으로 돌아와 등록할지 묻습니다. 키는 비밀번호와 같으니 방송 화면에 보이지 않게 하세요.</p>
          <div className="inline"><button onClick={start}>페이지 다시 열기</button><button className="ghost" onClick={() => safe(call('translate:keyCancel'))}>취소</button></div>
        </div>
      ) : (
        <div className="start-key">
          <p>처음 한 번만 구글에서 무료 키를 복사해 오면 됩니다. 카드 등록은 필요 없습니다.</p>
          {f.status === 'timeout' && <div className="warnbox small">10분 동안 복사한 키를 찾지 못했습니다. 다시 시작하거나 아래에 직접 붙여넣으세요.</div>}
          <div><button className="primary big" onClick={start}>무료로 시작하기</button></div>
        </div>
      )}
      <details>
        <summary>키 직접 붙여넣기</summary>
        <div className="inline grow">
          <input type="password" autoComplete="off" aria-label="API 키" placeholder="API 키 붙여넣기" value={key} onChange={(e) => setKey(e.target.value)} />
          <button disabled={!key.trim() || busy} onClick={() => run(() => call('translate:setKey', key), '키를 등록했습니다')}>등록</button>
        </div>
      </details>
      <p className="muted small">시작하는 동안에만 복사한 내용이 키인지 확인하고, 다른 내용은 저장하지 않습니다. 무료로 쓰면 말한 내용과 해석할 댓글이 Google의 제품 개선에 쓰일 수 있습니다.</p>
    </Card>
  );
}

function KeyCard({ t }: { t: any }) {
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => { setBusy(true); if (await safe(call('translate:setKey', key), '키를 확인하고 저장했습니다')) setKey(''); setBusy(false); };
  return (
    <Card title="Gemini 연결">
      <Row label="API 키"><b>{t.hasKey ? (t.keyPersisted ? '등록됨' : '등록됨 (이번 실행에서만)') : '없음'}</b></Row>
      <div className="inline grow">
        <input type="password" autoComplete="off" placeholder={t.hasKey ? '다른 키로 바꾸려면 붙여넣으세요' : 'API 키 붙여넣기'} value={key} onChange={(e) => setKey(e.target.value)} />
        <button className="primary" disabled={!key.trim() || busy} onClick={save}>{busy ? '확인 중…' : '저장'}</button>
        {t.hasKey && <button className="danger" onClick={() => { if (confirm('저장한 API 키를 지울까요? 번역이 꺼집니다.')) safe(call('translate:clearKey'), '키를 지웠습니다'); }}>삭제</button>}
      </div>
      {t.hasKey && !t.keyPersisted && <div className="warnbox small">이 PC에서 키를 암호화할 수 없어 저장하지 않았습니다. 프로그램을 다시 켜면 키를 다시 입력해야 합니다.</div>}
      <Row label="요금제" hint="Google 계정의 상태에 맞게 선택"><Select value={t.config.plan} onChange={(v) => set({ plan: v })} options={[['free', '무료 (여러 언어를 묶어 한 번에 요청)'], ['paid', '유료 결제 등록함 (언어별로 동시에 요청)']]} /></Row>
      {t.config.plan === 'free' && <Row label="번역 모델" hint="무료 한도를 쓰는 방식"><Select value={t.config.modelMode} onChange={(v) => set({ modelMode: v })} options={[['quality', '품질 우선 (한도가 차면 Gemma 4로 자동 전환)'], ['volume', '한도 우선 (처음부터 Gemma 4만 사용)']]} /></Row>}
      {t.usage && <Row label="오늘 번역 요청"><span>{t.usage.count}회 <span className="muted small">({new Date(t.usage.resetAt).toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' })}에 초기화)</span></span></Row>}
      <p className="muted small">키는 이 PC에 암호화해 저장하고 백업 파일에는 넣지 않습니다. 무료로 쓰면 마이크로 말한 내용과 번역이 Google의 제품 개선에 쓰일 수 있으니 개인 정보는 말하지 마세요. 무료 한도는 Google이 정하며 바뀔 수 있습니다.</p>
    </Card>
  );
}

function MicCard({ t }: { t: any }) {
  const { devices, level } = useMic();
  const c = t.config;
  const known = devices.find((d) => d.id === c.mic.id) || devices.find((d) => d.label === c.mic.label);
  const opts: [string, string][] = [['', 'Windows 기본 마이크'], ...devices.map((d) => [d.id, d.label] as [string, string])];
  if (c.mic.id && !known) opts.push([c.mic.id, `${c.mic.label || '저장된 마이크'} (연결 안 됨)`]);
  const pct = (db: number) => Math.max(0, Math.min(100, ((db + 70) / 70) * 100));
  const on = t.mic === 'on' && level;
  return (
    <Card title="마이크와 말하는 언어">
      <Row label="마이크"><Select value={c.mic.id ? known?.id || c.mic.id : ''} onChange={(id) => set({ mic: { id, label: devices.find((d) => d.id === id)?.label || '' } })} options={opts} /></Row>
      <Row label="감도" hint="높을수록 작은 소리도 인식"><Num value={c.sensitivity} min={0} max={100} onChange={(v) => set({ sensitivity: v })} /></Row>
      <Row label="입력 크기" hint="선을 넘어야 말로 인식"><span className="meter"><i className={on && level.open ? 'open' : ''} style={{ width: `${on ? pct(level.db) : 0}%` }} /><b style={{ left: `${pct(-20 - c.sensitivity * 0.4)}%` }} /></span></Row>
      <Row label="말하는 언어"><Select value={c.inputLang} onChange={(v) => set({ inputLang: v })} options={t.inputLangs.map((l: any) => [l.code, l.name])} /></Row>
      <Row label="언어 자동 감지" hint="여러 언어를 섞어 말할 때만"><Toggle value={c.autoDetect} onChange={(v) => set({ autoDetect: v })} /></Row>
      <Row label="말투" hint="태국어처럼 성별에 따라 말이 달라지는 언어에 사용"><Select value={c.speaker} onChange={(v) => set({ speaker: v })} options={[['none', '정하지 않음'], ['female', '여성'], ['male', '남성']]} /></Row>
      {t.micError && <div className="warnbox small">{t.micError} {/Windows 설정/.test(t.micError) && <button onClick={() => safe(call('translate:micSettings'))}>Windows 마이크 설정 열기</button>}</div>}
      {!t.running && <p className="muted small">번역을 켜면 입력 크기가 움직입니다.</p>}
    </Card>
  );
}

function PreviewCard({ t }: { t: any }) {
  const [text, setText] = useState('');
  const items = [...t.items].reverse();
  const cur = items[0];
  const name = (c: string) => t.langs.find((l: any) => l.code === c)?.name || c;
  return (
    <Card title="번역 미리보기">
      <div className="tr-src"><span className="muted small">원본 음성 인식</span><p>{t.interim ? <span className="muted">{t.interim}…</span> : cur?.text || <span className="muted">아직 인식한 문장이 없습니다.</span>}</p></div>
      {t.activeLangs.map((c: string) => {
        const v = cur?.langs[c];
        return (
          <div key={c} className="tr-line">
            <span className="tag">{name(c)}</span>
            <p lang={c}>{v?.status === 'done' ? v.text : <span className="muted">{v ? LINE[v.status] : '-'}{v?.error ? ` · ${v.error}` : ''}</span>}</p>
            {['failed', 'skipped'].includes(v?.status) && <button onClick={() => safe(call('translate:retry', cur.id, c))}>다시 요청</button>}
          </div>
        );
      })}
      {!t.activeLangs.length && <div className="warnbox small">번역할 언어를 하나 이상 켜세요.</div>}
      {items.length > 1 && (
        <details>
          <summary>이전 문장 {items.length - 1}개</summary>
          {items.slice(1).map((i: any) => (
            <div key={i.id} className="tr-old"><b>{i.text}</b>{Object.entries<any>(i.langs).map(([c, v]) => <div key={c} className="small"><span className="muted">{name(c)}</span> <span lang={c}>{v.status === 'done' ? v.text : LINE[v.status]}</span> {['failed', 'skipped'].includes(v.status) && <a onClick={() => safe(call('translate:retry', i.id, c))}>다시 요청</a>}</div>)}</div>
          ))}
        </details>
      )}
      <h4>글로 시험하기</h4>
      <div className="inline grow">
        <input placeholder="예: 오늘 방송에 와주셔서 감사합니다!" maxLength={300} value={text} onChange={(e) => setText(e.target.value)} />
        <button disabled={!text.trim() || !t.hasKey} onClick={async () => { if (await safe(call('translate:test', text))) setText(''); }}>번역</button>
      </div>
      <p className="muted small">마이크 없이 번역과 OBS 자막을 확인합니다. OBS 자막에도 실제로 나오고 번역 요청을 한 번 씁니다.</p>
    </Card>
  );
}

function LangCard({ t }: { t: any }) {
  const port = useStore((s) => s.settings.port);
  const url = (p: string) => `http://127.0.0.1:${port}/subtitle/${p}`;
  const copy = (p: string) => safe(call('clipboard', url(p)), 'URL을 복사했습니다');
  const c = t.config;
  return (
    <Card title="번역할 언어와 OBS 주소">
      <table className="tr-langs">
        <thead><tr><th>번역</th><th>언어</th><th>자막 표시</th><th>OBS 브라우저 소스 주소</th></tr></thead>
        <tbody>
          {t.langs.map((l: any) => (
            <tr key={l.code}>
              <td><input type="checkbox" aria-label={`${l.name} 번역`} checked={c.targets[l.code].on} onChange={(e) => set({ targets: { [l.code]: { on: e.target.checked } } })} /></td>
              <td>{l.name} <span className="muted small">{l.native}</span>{c.targets[l.code].on && !t.activeLangs.includes(l.code) && <div className="muted small">말하는 언어와 같아 번역하지 않습니다</div>}</td>
              <td><input type="checkbox" aria-label={`${l.name} 자막 표시`} disabled={!c.targets[l.code].on} checked={c.targets[l.code].show} onChange={(e) => set({ targets: { [l.code]: { show: e.target.checked } } })} /></td>
              <td><span className="urlbox"><code>/subtitle/{l.code}</code><button onClick={() => copy(l.code)}>복사</button></span></td>
            </tr>
          ))}
          <tr><td /><td><b>통합 자막</b> <span className="muted small">켠 언어를 한 화면에</span></td><td /><td><span className="urlbox"><code>/subtitle/all</code><button onClick={() => copy('all')}>복사</button></span></td></tr>
        </tbody>
      </table>
      <Row label="텍스트 파일로도 저장" hint="OBS 텍스트 소스의 '파일에서 읽기'용"><Toggle value={c.fileOutput} onChange={(v) => set({ fileOutput: v })} /><button style={{ marginLeft: 12 }} onClick={() => safe(call('translate:openFolder'))}>폴더 열기</button></Row>
      {t.fileError && <div className="warnbox small">{t.fileError}</div>}
      <p className="muted small">OBS에서 소스 추가 → 브라우저를 고르고 주소를 붙여넣으세요. 배경은 투명합니다. 한 언어는 너비 1080, 높이 400 정도가 알맞고, 통합 자막은 켠 언어 수에 맞춰 높이를 늘리세요.</p>
    </Card>
  );
}

function GlossaryCard({ t }: { t: any }) {
  const [rows, setRows] = useState<any[]>(t.config.glossary);
  const save = (next: any[]) => { setRows(next); set({ glossary: next }); };
  const edit = (i: number, k: string, v: string) => save(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  return (
    <Card title="용어 사전" right={<button onClick={() => save([...rows, { source: '' }])}>용어 추가</button>}>
      <p className="muted small">닉네임, 캐릭터 이름, 게임 용어를 등록하면 음성 인식과 번역에 우선 적용합니다. 비워 둔 언어에는 적용하지 않고, 같은 글자가 다른 뜻으로 쓰인 문장에서는 원래 뜻으로 번역하도록 요청합니다.</p>
      {rows.length > 0 && (
        <div className="tr-gloss"><table>
          <thead><tr><th>원문</th>{t.langs.map((l: any) => <th key={l.code}>{l.name}</th>)}<th /></tr></thead>
          <tbody>{rows.map((r, i) => (
            <tr key={i}>
              <td><input value={r.source} maxLength={60} placeholder="예: 연월" onChange={(e) => edit(i, 'source', e.target.value)} /></td>
              {t.langs.map((l: any) => <td key={l.code}><input lang={l.code} aria-label={`${r.source} ${l.name}`} maxLength={60} value={r[l.code] || ''} onChange={(e) => edit(i, l.code, e.target.value)} /></td>)}
              <td><button className="ghost" aria-label="용어 삭제" onClick={() => save(rows.filter((_, j) => j !== i))}>✕</button></td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
    </Card>
  );
}

function StyleCard({ t }: { t: any }) {
  const [page, setPage] = useState('common');
  const port = useStore((s) => s.settings.port);
  const own = t.config.styles[page] || {};
  const v = { ...t.config.styles.common, ...own };
  const up = (p: any) => set({ styles: { [page]: p } });
  const custom = page !== 'common' && Object.keys(own).length > 0;
  const show = page === 'common' ? 'all' : page;
  return (
    <Card title="자막 디자인" right={custom && <button className="ghost" onClick={() => up(Object.fromEntries(Object.keys(own).map((k) => [k, null])))}>공통 디자인으로 되돌리기</button>}>
      <Row label="꾸밀 자막" hint="언어를 고르면 바꾼 항목만 그 언어에 적용"><Select value={page} onChange={setPage} options={[['common', '공통 (모든 자막)'], ['all', '통합 자막'], ...t.langs.map((l: any) => [l.code, l.name] as [string, string])]} /></Row>
      <div className="preview" style={{ height: 230 }}><iframe key={show} title="자막 미리보기" src={`http://127.0.0.1:${port}/subtitle/${show}?preview=1`} /></div>
      {show !== 'all' && !t.config.targets[show].on && <p className="muted small">이 언어를 켜면 미리보기가 나옵니다.</p>}
      <div className="grid2 tight">
        <div>
          <Row label="자막 수" hint="동시에 보이는 문장"><Select value={String(v.lines)} onChange={(x) => up({ lines: Number(x) })} options={[['1', '한 문장'], ['2', '두 문장'], ['3', '세 문장'], ['4', '네 문장'], ['5', '다섯 문장']]} /></Row>
          <Row label="원문 함께 표시"><Toggle value={v.showOriginal} onChange={(x) => up({ showOriginal: x })} /></Row>
          {v.showOriginal && <Row label="말하는 중에도 원문 표시" hint="확정 전 임시 자막"><Toggle value={v.interim} onChange={(x) => up({ interim: x })} /></Row>}
          <Row label="자동으로 지우기"><Toggle value={v.autoClear} onChange={(x) => up({ autoClear: x })} /></Row>
          {v.autoClear && <Row label="표시 시간(초)"><Num value={v.durationSec} min={1} max={60} onChange={(x) => up({ durationSec: x })} /></Row>}
          <Row label="부드럽게 나타나고 사라지기"><Toggle value={v.fade} onChange={(x) => up({ fade: x })} /></Row>
          <Row label="위치"><Select value={v.position} onChange={(x) => up({ position: x })} options={[['top', '위'], ['middle', '가운데'], ['bottom', '아래']]} /></Row>
          <Row label="정렬"><Select value={v.align} onChange={(x) => up({ align: x })} options={[['left', '왼쪽'], ['center', '가운데'], ['right', '오른쪽']]} /></Row>
        </div>
        <div>
          <Row label="글꼴" hint="기본: 언어마다 알맞은 글꼴"><FontSelect value={v.font} allowDefault onChange={(x) => up({ font: x })} /></Row>
          <Row label="글자 크기"><Num value={v.fontSize} min={12} max={120} onChange={(x) => up({ fontSize: x })} /></Row>
          <Row label="굵기"><Select value={String(v.weight)} onChange={(x) => up({ weight: Number(x) })} options={WEIGHTS} /></Row>
          <Row label="글자 색"><Color value={v.color} onChange={(x) => up({ color: x })} /></Row>
          <Row label="외곽선 색"><Color value={v.outlineColor} onChange={(x) => up({ outlineColor: x })} /></Row>
          <Row label="외곽선 두께"><Num value={v.outlineWidth} min={0} max={12} onChange={(x) => up({ outlineWidth: x })} /></Row>
          <Row label="그림자"><Toggle value={v.shadow} onChange={(x) => up({ shadow: x })} /></Row>
          <Row label="배경 색"><Color value={v.bgColor} onChange={(x) => up({ bgColor: x })} /></Row>
          <Row label="배경 불투명도(%)"><Num value={Math.round(v.bgOpacity * 100)} min={0} max={100} onChange={(x) => up({ bgOpacity: x / 100 })} /></Row>
        </div>
      </div>
    </Card>
  );
}

export default function TranslatePage() {
  const t = useTranslate();
  if (!t) return <div className="col"><div className="page-head"><div><h2>실시간 번역</h2><p className="muted">번역 모듈을 불러오지 못했습니다. 프로그램의 다른 기능은 그대로 쓸 수 있습니다.</p></div></div></div>;
  const c = t.config;
  return (
    <div className="col">
      <div className="page-head">
        <div><h2>실시간 번역</h2><p className="muted">마이크로 말한 내용을 켜 둔 언어로 번역해 OBS 자막으로 보여 줍니다. Chrome은 필요하지 않습니다.</p></div>
        <div className="head-right"><span className="muted">번역 사용</span><Toggle value={c.enabled} onChange={(v) => (v && !t.hasKey ? toast('먼저 아래의 [무료로 시작하기]를 눌러 주세요') : set({ enabled: v }))} /></div>
      </div>
      {!t.hasKey && <StartCard t={t} use="subtitle" />}
      {t.sttError && <div className="warnbox">번역이 멈췄습니다: {t.sttError} <button onClick={() => safe(call('translate:restart'))}>다시 시작</button></div>}
      {t.problem && !t.sttError && <div className="warnbox">{t.problem}{t.problemKind === 'daily' && t.usage ? ` ${new Date(t.usage.resetAt).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' })}에 다시 쓸 수 있습니다.` : ''}</div>}
      <div className="tr-status">
        <span>마이크 <b>{t.mic === 'on' && t.speaking ? '말하는 중' : MIC[t.mic]}</b></span>
        <span>음성 인식 <b>{STT[t.stt]}</b></span>
        <span>번역 <b>{t.busy ? `처리 중 (${t.busy})` : t.running ? '준비됨' : '대기'}</b></span>
      </div>
      <div className="grid2">
        <div className="col">{t.hasKey && <KeyCard t={t} />}<MicCard t={t} /></div>
        <div className="col"><PreviewCard t={t} /><LangCard t={t} /></div>
      </div>
      <GlossaryCard t={t} />
      <StyleCard t={t} />
    </div>
  );
}

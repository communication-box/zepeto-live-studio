import React, { useState } from 'react';
import { safe } from '../api';
import { unlockPack } from '../translate';

// 확장팩 잠금 화면: 쿠폰 번호를 입력하면 이 PC에서 계속 열려 있다
export default function LockedPage() {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const open = async (e: React.FormEvent) => { e.preventDefault(); setBusy(true); await safe(unlockPack(code), '확장팩을 열었습니다'); setBusy(false); };
  return (
    <div className="lockpage">
      <div className="lockicon" aria-hidden="true">🔒</div>
      <h2>확장팩이 잠겨 있습니다</h2>
      <p className="muted">쿠폰 번호를 입력하면 확장팩의 모든 기능이 열립니다. 한 번만 입력하면 됩니다.</p>
      <form className="inline grow" onSubmit={open}>
        <input autoFocus aria-label="쿠폰 번호" placeholder="쿠폰 번호" autoComplete="off" spellCheck={false} maxLength={60} value={code} onChange={(e) => setCode(e.target.value)} />
        <button className="primary" type="submit" disabled={!code.trim() || busy}>열기</button>
      </form>
    </div>
  );
}

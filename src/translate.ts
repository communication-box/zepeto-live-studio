// 실시간 번역 화면 상태 (기존 전역 상태와 분리)
import { useEffect, useState, useSyncExternalStore } from 'react';
import { call } from './api';

let state: any = null;
let started = false;
const subs = new Set<() => void>();
const set = (s: any) => { state = s; subs.forEach((f) => f()); };

function boot() {
  if (started) return;
  started = true;
  window.zls.on('translate', (m) => { if (m.type === 'state') set(m.state); });
  call('translate:state').then(set).catch(() => {}); // 번역 모듈이 없으면 화면만 비운다
}

export function useTranslate(): any {
  useEffect(boot, []);
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => state);
}

export async function patchTranslate(p: any) { set(await call('translate:patch', p)); }

export async function unlockPack(code: string) { set(await call('translate:unlock', code)); }

// 상단 표시: 듣는 중 true, 준비 중 null, 문제 false
export const micOk = (t: any) => (t.sttError || t.micError || t.problemKind === 'daily' || t.problemKind === 'auth' ? false : t.running && t.stt === 'ready' && t.mic === 'on' ? true : null);

export function useMic() {
  const [devices, setDevices] = useState<{ id: string; label: string }[]>([]);
  const [level, setLevel] = useState<{ db: number; open: boolean } | null>(null);
  useEffect(() => {
    const off = window.zls.on('translate', (m) => { if (m.type === 'devices') setDevices(m.list); if (m.type === 'level') setLevel(m); });
    call('translate:devices').catch(() => {});
    return () => { off(); call('translate:leave').catch(() => {}); };
  }, []);
  return { devices, level };
}

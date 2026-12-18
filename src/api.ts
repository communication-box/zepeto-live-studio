// 메인 프로세스와 통신하는 API + 전역 상태 훅
import { useEffect, useState, useSyncExternalStore } from 'react';

declare global {
  interface Window {
    zls: { call: (name: string, ...args: any[]) => Promise<any>; on: (ch: string, fn: (d: any) => void) => () => void };
  }
}

export const call = (name: string, ...args: any[]) => window.zls.call(name, ...args);

type Store = {
  init: any;
  settings: any;
  status: any;
  update: any;
  log: any[];
  errors: any[];
};

let store: Store = { init: null, settings: null, status: {}, update: null, log: [], errors: [] };
const subs = new Set<() => void>();
const set = (patch: Partial<Store>) => { store = { ...store, ...patch }; subs.forEach((f) => f()); };

export async function boot() {
  const init = await call('init');
  set({ init, settings: init.settings, log: await call('events:log'), update: await call('update:state') });
  window.zls.on('status', (status) => set({ status }));
  window.zls.on('settings', (settings) => set({ settings }));
  window.zls.on('update', (update) => set({ update }));
  window.zls.on('event', (e) => set({ log: [e, ...store.log].slice(0, 200) }));
  window.zls.on('moduleError', (err) => set({ errors: [{ ...err, at: Date.now() }, ...store.errors].slice(0, 20) }));
  window.zls.on('notice', (msg) => toast(String(msg)));
}

export function useStore<T>(sel: (s: Store) => T): T {
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => sel(store));
}

export async function patch(p: any) {
  const settings = await call('settings:patch', p);
  set({ settings });
  return settings;
}

export function overlayUrl(path: string) {
  return `http://127.0.0.1:${store.settings?.port ?? 17890}/overlay/${path}`;
}

export function assetUrl(url: string) {
  return url && url.startsWith('/assets/') ? `http://127.0.0.1:${store.settings?.port ?? 17890}${url}` : url;
}

// 간단한 알림 메시지
let toastFn: (m: string, kind?: string) => void = () => {};
export const toast = (m: string, kind = 'info') => toastFn(m, kind);
export function useToastHost() {
  const [items, setItems] = useState<{ id: number; m: string; kind: string }[]>([]);
  useEffect(() => {
    toastFn = (m, kind = 'info') => {
      const id = Date.now() + Math.random();
      setItems((x) => [...x, { id, m, kind }]);
      setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), 4000);
    };
  }, []);
  return items;
}

export async function safe<T>(p: Promise<T>, ok?: string): Promise<T | undefined> {
  try {
    const r = await p;
    if (ok) toast(ok, 'ok');
    return r;
  } catch (e: any) {
    toast(e.message || String(e), 'error');
    return undefined;
  }
}

export const ROLE_LABEL: Record<string, string> = { normal: '일반 시청자', vip: 'VIP', manager: '매니저', both: 'VIP + 매니저' };
export const fmtTime = (t?: number) => (t ? new Date(t).toLocaleString('ko-KR') : '-');

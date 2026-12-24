'use client';
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { playHubSound } from '@/lib/ui-sound';

type T = { id: number; msg: string; kind: 'ok' | 'err' };
const Ctx = createContext<{ ok: (m: string) => void; err: (m: string) => void }>({ ok: () => {}, err: () => {} });
export const useToast = () => useContext(Ctx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<T[]>([]);
  const push = useCallback((msg: string, kind: T['kind']) => {
    if(kind==='err') playHubSound('error');
    const id = Date.now() + Math.random();
    setItems((s) => [...s, { id, msg, kind }]);
    setTimeout(() => setItems((s) => s.filter((x) => x.id !== id)), 4200);
  }, []);
  const value = useMemo(() => ({ ok: (m: string) => push(m, 'ok'), err: (m: string) => push(m, 'err') }), [push]);
  return (
    <Ctx.Provider value={value}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {items.map((t) => <div key={t.id} className={`toast ${t.kind}`}>{t.kind === 'ok' ? '✅ ' : '⚠️ '}{t.msg}</div>)}
      </div>
    </Ctx.Provider>
  );
}

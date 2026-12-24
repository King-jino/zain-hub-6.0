import { useSyncExternalStore } from 'react';
const empty: string[] = [];
let ids = empty;
const listeners = new Set<() => void>();
export function setOnlineMembers(next: string[]) {
  ids=next; listeners.forEach(fn=>fn());
}
function subscribe(fn:()=>void) {listeners.add(fn);return ()=>{listeners.delete(fn);};}
export function useOnlineMembers() {
  return useSyncExternalStore(subscribe,()=>ids,()=>empty);
}

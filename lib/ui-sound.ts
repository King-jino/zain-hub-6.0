export const SOUND_KINDS = ['click','purchase','spend','notification','message','success','error'] as const;
export type SoundKind = typeof SOUND_KINDS[number];
export type SoundPrefs = { enabled: boolean; volume: number };
export const SOUND_LABELS: Record<SoundKind,string> = {
  click:'الأزرار والتنقل',purchase:'الشراء',spend:'إنفاق النقاط',notification:'الإشعارات',
  message:'الرسائل',success:'نجاح العملية',error:'الأخطاء'
};
const KEY='zain7-ui-sounds-v1';
export function soundPrefs(): SoundPrefs {
  try {
    const p=JSON.parse(localStorage.getItem(KEY) || '{}');
    return {enabled:typeof p.enabled==='boolean'?p.enabled:true,volume:typeof p.volume==='number'?Math.max(0,Math.min(1,p.volume)):.5};
  } catch { return {enabled:true,volume:.5}; }
}
export function saveSoundPrefs(p:SoundPrefs) {
  try { localStorage.setItem(KEY,JSON.stringify(p)); } catch {}
  window.dispatchEvent(new Event('hub-sound-prefs'));
}
export function playHubSound(kind:SoundKind,preview=false) {
  if(typeof window!=='undefined') window.dispatchEvent(new CustomEvent('hub-sound',{detail:{kind,preview}}));
}

/** Android records AAC directly when the app provides its recorder. Browsers keep using MediaRecorder. */
export function nativeVoice(seconds: number): Promise<Blob | null> | null {
  if (typeof window === 'undefined' || !window.NativeHub?.record) return null;
  const id = crypto.randomUUID();
  return new Promise((resolve, reject) => {
    const cleanup = () => { window.removeEventListener('zain-native-recorded', receive); clearTimeout(timeout); };
    const receive = (event: Event) => {
      const detail = (event as CustomEvent<{ id: string; data: string | null }>).detail;
      if (detail.id !== id) return;
      cleanup();
      if (!detail.data) { resolve(null); return; }
      try {
        const bytes = Uint8Array.from(atob(detail.data), c => c.charCodeAt(0));
        resolve(new Blob([bytes], { type: 'audio/mp4' }));
      } catch (e) { reject(e); }
    };
    const timeout = setTimeout(() => { cleanup(); window.NativeHub?.stopRecord?.(id); resolve(null); }, (seconds + 60) * 1000);
    window.addEventListener('zain-native-recorded', receive);
    try { window.NativeHub!.record!(id, seconds); } catch (e) { cleanup(); reject(e); }
  });
}

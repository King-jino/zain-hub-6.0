import { FRAMES } from '@/lib/util';

export function Avatar({ name, url, frame, size = 44 }: { name?: string | null; url?: string | null; frame?: string | null; size?: number }) {
  const inner = (
    <div className="avatar" style={frame ? undefined : { width: size, height: size }}>
      {url ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={url} alt={name || ''} /> : <span style={{ fontSize: size * 0.4 }}>{(name || '?').trim().charAt(0).toUpperCase()}</span>}
    </div>
  );
  if (frame && frame in FRAMES) return <div className={`avatar-wrap frame-${frame}`} style={{ width: size + 8, height: size + 8 }}>{inner}</div>;
  return inner;
}

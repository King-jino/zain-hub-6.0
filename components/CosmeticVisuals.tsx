'use client';
import { useId, type CSSProperties } from 'react';
import { Avatar } from './Avatar';

const palettes = [
  ['#f9a8d4','#fcd34d','#39213b'], ['#22d3ee','#2563eb','#082750'],
  ['#4ade80','#a3e635','#093629'], ['#c084fc','#7c3aed','#291245'],
  ['#fb923c','#dc2626','#40190e'], ['#e0f2fe','#38bdf8','#12304a'],
  ['#f43f5e','#9f1239','#370f23'], ['#2dd4bf','#a78bfa','#18324a'],
  ['#fbbf24','#d97706','#39250b'], ['#e879f9','#60a5fa','#2c1746'],
  ['#f1f5f9','#94a3b8','#283349'], ['#8b5cf6','#312e81','#160c36'],
  ['#fef08a','#f59e0b','#422407'], ['#f472b6','#818cf8','#261747'],
  ['#67e8f9','#f0abfc','#21134a'],
];
export function cosmeticIndex(code?: string | null, kind?: 'theme' | 'frame') {
  const m = /^(theme|frame)_([0-9]{2})$/.exec(code || '');
  const n = m ? Number(m[2]) - 1 : -1;
  return m && (!kind || m[1] === kind) && n >= 0 && n < palettes.length ? n : -1;
}
export function themeStyle(code?: string | null): CSSProperties | undefined {
  const n = cosmeticIndex(code, 'theme');
  if (n < 0) return undefined;
  const [a,b,d] = palettes[n];
  return { '--cos-a': a, '--cos-b': b, '--cos-dark': d } as CSSProperties;
}
export function frameRingStyle(code?: string | null, legacy?: string | null): CSSProperties {
  const n = cosmeticIndex(code, 'frame');
  const old: Record<string, string[]> = {
    neon:['#38bdf8','#2563eb'], violet:['#c4b5fd','#7c3aed'],
    gold:['#fde68a','#d97706'], flame:['#fb923c','#dc2626']
  };
  const [a,b] = n >= 0 ? palettes[n] : old[legacy || ''] || ['#d2b3ff','#8256d5'];
  return { '--profile-ring': 'conic-gradient('+a+','+b+','+a+','+b+','+a+')' } as CSSProperties;
}

export function CosmeticAvatar({ name, url, frame, legacyFrame, size = 144 }: {
  name?: string | null; url?: string | null; frame?: string | null; legacyFrame?: string | null; size?: number;
}) {
  const n = cosmeticIndex(frame, 'frame');
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  if (n < 0) return <Avatar name={name} url={url} frame={legacyFrame} size={size} />;
  const [a,b] = palettes[n];
  const count = 6 + n * 2;
  return <div className="cosmetic-avatar" style={{ width: size + 36, height: size + 36 }}>
    <Avatar name={name} url={url} size={size} />
    <svg viewBox="0 0 180 180" className="cosmetic-frame-svg" aria-hidden="true">
      <defs><linearGradient id={`frame-${id}`} x1="0" y1="0" x2="1" y2="1">
        <stop stopColor={a} /><stop offset=".48" stopColor={b} /><stop offset="1" stopColor={a} />
      </linearGradient></defs>
      <circle cx="90" cy="90" r={71 + n % 3} fill="none" stroke={`url(#frame-${id})`} strokeWidth={2 + n % 3} />
      <circle cx="90" cy="90" r="78" fill="none" stroke={a} strokeWidth="1.6" strokeDasharray={`${5 + n} ${3 + n % 4}`} />
      {n >= 5 && <circle cx="90" cy="90" r="68" fill="none" stroke={b} strokeWidth="1" strokeDasharray={`${2 + n} ${7 + n % 3}`} />}
      {n >= 8 && Array.from({ length: 4 }, (_, i) => <g key={i} transform={`rotate(${i * 90} 90 90)`}>
        <path d="M90 1 L96 10 L90 21 L84 10 Z" fill={`url(#frame-${id})`} stroke={b} strokeWidth="1" />
        <path d="M90 4 L90 17 L85 10 Z" fill={b} opacity=".75" />
      </g>)}
      {Array.from({ length: count }, (_, i) => <g key={i} transform={`rotate(${i * 360 / count + n * 3} 90 90)`}>
        {n % 3 === 0 ? <path d="M90 3 L94 11 L90 18 L86 11 Z" fill={a} stroke={b} strokeWidth="1" /> :
          n % 3 === 1 ? <path d="M85 8 L90 3 L95 8 L90 15 Z" fill={b} stroke={a} strokeWidth="1" /> :
            <path d="M90 3 L92 9 L98 11 L92 13 L90 19 L88 13 L82 11 L88 9 Z" fill={a} stroke={b} strokeWidth=".8" />}
      </g>)}
      {n >= 10 && <path d="M73 12 L77 3 L85 10 L90 1 L95 10 L103 3 L107 12 Z" fill={b} stroke={a} strokeWidth="1.5" />}
    </svg>
  </div>;
}

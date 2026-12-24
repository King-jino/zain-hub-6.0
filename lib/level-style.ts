import type { CSSProperties } from 'react';
const hues = [210,160,260,340,32,185,285,12,220,145,310,48,195,275,355,95,235,20,170,265];
export function levelStyle(level = 1): CSSProperties {
  const hue = hues[Math.min(19,Math.max(0,Math.floor((level-1)/5)))];
  return {'--level-hue':hue,'--level-bg':`hsl(${hue} 65% 25%)`,'--level-bright':`hsl(${hue} 75% 72%)`} as CSSProperties;
}

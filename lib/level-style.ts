import type { CSSProperties } from 'react';
export function levelStyle(level=1):CSSProperties {
 const tier=Math.min(9,Math.max(0,Math.floor((level-1)/5)));
 const hues=[208,185,264,32,280,350,160,42,225,48,48];
 const h=hues[tier];
 return {'--level-hue':h,'--level-bg':'hsl('+h+' 65% 25%)','--level-bright':'hsl('+h+' 75% 72%)','--tier':tier} as CSSProperties;
}
export function levelTier(level=1){return Math.min(9,Math.max(0,Math.floor((level-1)/5)));}

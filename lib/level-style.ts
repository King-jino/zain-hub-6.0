import type { CSSProperties } from 'react';
export function levelStyle(level=1):CSSProperties {
 const tier=levelTier(level);
 const hues=[208,185,264,32,280,350,160,42,225,48,190,270,14,155,320,45,215,285,38,48];
 const h=hues[tier];
 return {'--level-hue':h,'--level-bg':'hsl('+h+' 65% 25%)','--level-bright':'hsl('+h+' 75% 72%)','--tier':tier} as CSSProperties;
}
export function levelTier(level=1){return Math.min(19,Math.max(0,Math.floor((level-1)/5)));}
// Existing audio setting keys use the same tier index as levels 10, 15, ... 100.
export function levelSoundTier(previous:number,level:number):number|null{
 const milestone=Math.min(100,Math.floor(level/5)*5);
 return milestone>=10&&previous<milestone?milestone/5-1:null;
}

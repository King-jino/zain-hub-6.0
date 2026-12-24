import type { CSSProperties } from 'react';
const colors=[
 ['#075985','#0284c7'],['#5b21b6','#db2777'],['#4338ca','#0891b2'],['#065f46','#059669'],['#9d174d','#e11d48'],
 ['#9a3412','#ea580c'],['#854d0e','#ca8a04'],['#1e40af','#2563eb'],['#6b21a8','#9333ea'],['#155e75','#0e7490'],
 ['#3730a3','#7c3aed'],['#991b1b','#dc2626'],['#9f1239','#fb7185'],['#334155','#64748b'],['#312e81','#9333ea'],
 ['#115e59','#0d9488'],['#86198f','#be185d'],['#1e1b4b','#4f46e5'],['#164e63','#0891b2'],['#92400e','#b45309']
];
export function bubbleStyle(code?: string|null): CSSProperties|undefined {
  if(!code || !/^s\d\d$/.test(code)) return;
  const i=Number(code.slice(1))-1, c=colors[i]; if(!c) return;
  const texture=i%3===0?'repeating-linear-gradient(135deg,transparent 0 14px,#ffffff12 15px 16px,transparent 17px 28px),':
    i%3===1?'radial-gradient(circle at 85% 10%,#ffffff38,transparent 42%),':'radial-gradient(ellipse at 10% 100%,#ffffff25,transparent 55%),';
  return {background:texture+'linear-gradient(135deg,'+c[0]+','+c[1]+')',borderColor:c[1],color:'#fff'};
}

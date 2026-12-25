import { levelStyle, levelTier } from '@/lib/level-style';
export function LvBadge({level=1}:{level?:number}){
 const tier=levelTier(level);
 return <span className={'lv level-color lv-evolution tier-'+tier} style={levelStyle(level)} dir="ltr">
 <i aria-hidden="true">{['◆','◈','✦','⬟','♜','✧','❖','♛','✺','✵'][tier]}</i>LV {level}</span>;
}

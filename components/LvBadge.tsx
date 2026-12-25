import { levelStyle, levelTier } from '@/lib/level-style';
export function LvBadge({level=1}:{level?:number}){
 const tier=levelTier(level);
 return <span className={'lv level-color lv-evolution tier-'+tier+(tier>=10?' high-tier':'')} style={levelStyle(level)} dir="ltr">
 <i aria-hidden="true">{['◆','◈','✦','⬟','♜','✧','❖','♛','✺','✵'][tier%10]}</i>LV {level}</span>;
}

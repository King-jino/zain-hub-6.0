import { levelStyle } from '@/lib/level-style';
export function LvBadge({ level = 1 }: { level?: number }) {
  return <span className="lv level-color" style={levelStyle(level)} dir="ltr"><i aria-hidden="true">◆</i>LV {level}</span>;
}

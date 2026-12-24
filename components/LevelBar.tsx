'use client';
import { useEffect, useState } from 'react';
import { expNeeded, fmtNum, rpc } from '@/lib/util';
import { useMe } from './Me';
import { Progress } from './Ui';

export function LevelBar() {
  const { me, settings } = useMe();
  const [title, setTitle] = useState('');
  useEffect(() => { if (me) rpc<string>('level_name', { p_level: me.level }).then(setTitle).catch(() => {}); }, [me?.level]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!me || !settings?.level_curve) return null;
  const from = expNeeded(settings.level_curve, me.level), to = expNeeded(settings.level_curve, me.level + 1);
  const max = me.level >= 100;
  return (
    <>
      <div className="row between"><b>Level {me.level}{title && ` — ${title}`}</b><span className="muted">{max ? 'أعلى Level 👑' : `⚡ تبقّى ${fmtNum(Math.max(0, to - me.exp))} EXP`}</span></div>
      <Progress pct={max ? 100 : Math.max(0, Math.min(100, Math.round(((me.exp - from) / (to - from)) * 100)))} />
    </>
  );
}

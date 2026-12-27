'use client';
import { LocalizedInput, LocalizedTextarea, LocalizedButton } from '@/components/LocalizedControls';
import { Localized } from '@/components/LanguageSwitch';
import { useEffect, useState, type ReactNode } from 'react';
import { Modal } from './Ui';
import { expNeeded, fmtNum, type Curve } from '@/lib/util';
import { supabase } from '@/lib/supabase/client';
import { RARE_CODES, RARE_NAMES } from './RareStyles';
import { CosmeticAvatar, cosmeticIndex, themeStyle, frameRingStyle } from './CosmeticVisuals';
import { coverUrl } from './ProfileCoverSettings';
import { LvBadge } from './LvBadge';
import { ProfileVoicePlayer } from './ProfileVoice';

export const BACKGROUNDS: Record<string, string> = { ocean: 'أزرق المحيط', violet: 'بنفسجي', emerald: 'زمردي', gold: 'ذهبي', midnight: 'ليلي' };
export type ShowcaseData = {
  username: string; display_name?: string | null; avatar_url?: string | null; equipped_frame?: string | null;
  role?: string; level: number; level_name?: string; exp?: number; xp_balance?: number;
  equipped_title?: string | null; display_titles?: string[]; profile_background?: string; rare_style?: string | null;
  cosmetic_theme?: string | null; cosmetic_frame?: string | null; bio?: string | null;
  bio_audio_path?:string|null; bio_audio_enabled?:boolean;
  profile_cover_path?: string | null; profile_cover_blur?: number;
};
type Reward = { level: number; title: string | null; points: number; frame: string | null };

export function ProfileShowcase({ person: p, curve, stats, children, onSettings, playBioAudio }: {
  person: ShowcaseData; curve?: Curve; stats: { icon: string; label: string; value: number; action?: () => void }[]; children?: ReactNode; onSettings?: () => void; playBioAudio?:boolean;
}) {
  const [open, setOpen] = useState(false);
  const [rewards, setRewards] = useState<Reward[]>([]);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!open) return;
    supabase().from('level_rewards').select('*').order('level').then(({ data, error: err }: { data: Reward[] | null; error: unknown }) => {
      setRewards(data || []); setError(!!err);
    });
  }, [open]);
  const max = p.level >= 100;
  const from = curve ? expNeeded(curve, p.level) : 0;
  const to = curve ? expNeeded(curve, p.level + 1) : 0;
  const pct = max ? 100 : curve && p.exp != null && to > from ? Math.min(100, Math.max(0, (p.exp - from) / (to - from) * 100)) : 0;
  const titles = [...new Set(p.display_titles ?? (p.equipped_title ? [p.equipped_title] : []))].slice(0, 5);
  const theme = cosmeticIndex(p.cosmetic_theme, 'theme');
  const rare = theme < 0 && p.rare_style && RARE_CODES.includes(p.rare_style) ? p.rare_style : null;
  const cover=coverUrl(p.profile_cover_path);
  return <section style={themeStyle(p.cosmetic_theme)} className={`profile-showcase profile-v5 profile-v6 bg-${p.profile_background && p.profile_background in BACKGROUNDS ? p.profile_background : 'ocean'} ${rare ? 'rare-profile rare-' + rare : ''} ${theme >= 0 ? 'cosmetic-theme theme-variant-' + theme : ''}`}>
    <div className="showcase-art" aria-hidden="true" />
    <div className="profile-hero">
    <div className="profile-v6-cover" aria-hidden="true">
      {cover?<img src={cover} alt="" style={{filter:'blur('+Math.max(0,Math.min(24,p.profile_cover_blur||0))+'px)'}}/>:
        <div className="profile-v6-landscape"><i/><b/></div>}
    </div>
    <div className="profile-v5-identity">
      <div className="profile-portrait" style={frameRingStyle(p.cosmetic_frame,p.equipped_frame)}>
        <CosmeticAvatar name={p.display_name || p.username} url={p.avatar_url} frame={null} legacyFrame={null} size={88} />
      </div>
      <div className="profile-v5-name"><div className="showcase-name"><h1>{p.display_name || p.username}</h1></div>
        <div className="showcase-handle" dir="ltr">@{p.username}</div>
      </div>
      {onSettings && <LocalizedButton className="iconbtn profile-v5-settings" onClick={onSettings} aria-label="إعدادات البروفايل" title="إعدادات البروفايل">⚙</LocalizedButton>}
    </div>

    {playBioAudio && <ProfileVoicePlayer key={p.bio_audio_path||'none'} path={p.bio_audio_path} enabled={p.bio_audio_enabled}/>}
    {p.role === 'admin' && <div className="leader-badge"><Localized text={"♛ قائد الإدارة"} /></div>}
    {rare && <div className="rare-profile-badge">✦ {RARE_NAMES[rare]}</div>}
    {titles.length > 0 && <div className="showcase-titles">{titles.map((t, i) => <span key={t} className={`showcase-title title-${i}`}>✦ {t}</span>)}</div>}
    </div>
    <div className="profile-bio"><b><Localized text={"نبذة شخصية"} /></b><p>{p.bio||'لم تُضف نبذة شخصية بعد.'}</p></div>
    <button className="showcase-level" onClick={() => setOpen(true)} aria-haspopup="dialog">
      <span><LvBadge level={p.level}/> <Localized text={"المستوى"} /> {fmtNum(p.level)} {p.level_name && `· ${p.level_name}`}</span>
      <span className="showcase-progress"><span style={{ width: `${pct}%` }} /></span>
      <small>{max ? 'أعلى مستوى' : p.exp != null && curve ? `${fmtNum(p.exp)} EXP · عرض جوائز المستويات ‹` : 'عرض المستويات وجوائزها ‹'}</small>
    </button>
    <div className="showcase-stats">{stats.map((s) => {
      const content = <><span className="showcase-stat-icon" aria-hidden="true">{s.icon}</span><small>{s.label}</small><b>{fmtNum(s.value)}</b></>;
      return s.action ? <button key={s.label} className="showcase-stat" onClick={s.action}>{content}</button> : <div key={s.label} className="showcase-stat">{content}</div>;
    })}</div>
    {children}
    {open && <Modal title="المستويات وجوائزها" onClose={() => setOpen(false)}>
      {error ? <p><Localized text={"تعذر تحميل الجوائز. أغلق القائمة وحاول مجدداً."} /></p> : rewards.length === 0 ? <p><Localized text={"لا توجد جوائز محددة بعد."} /></p> :
        rewards.map((r) => <div className="list-row" key={r.level}><span className="badge blue"><Localized text={"المستوى"} /> {r.level}</span>
          <div className="grow"><b>{r.title || 'جائزة المستوى'}</b><p className="muted">{r.points > 0 && `⭐ ${fmtNum(r.points)} `}{r.frame && `· إطار ${r.frame}`}</p></div>
          <small>{p.level >= r.level ? '✓ تم بلوغه' : '🔒'}</small></div>)}
    </Modal>}
  </section>;
}


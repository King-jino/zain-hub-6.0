'use client';
import { LocalizedInput, LocalizedTextarea, LocalizedButton } from '@/components/LocalizedControls';
import { Localized } from '@/components/LanguageSwitch';
import { useI18n } from '@/lib/i18n';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Fragment, useCallback, useEffect, useState, type ReactNode } from 'react';
import { supabase } from '@/lib/supabase/client';
import { useMe } from './Me';
import { useToast } from './Toast';
import { UpdateBadge } from './UpdateBadge';
import { Avatar } from './Avatar';
import { ViewToggle } from './ViewToggle';
import { disablePush } from './Push';
import { OnlineMembers } from './OnlineMembers';
import { HubIcon } from './HubIcon';
import { SiteActivity } from './SiteActivity';
import { SoundEngine } from './SoundEngine';
import { CinemaDock } from './CinemaDock';
import { GuideBubble, unlocks } from './GuideBubble';
import { WelcomeGuide } from './WelcomeGuide';
import { LevelCelebration } from './LevelCelebration';
import { playHubSound } from '@/lib/ui-sound';
import { LoginStreak } from './LoginStreak';
import { LanguageSwitch } from './LanguageSwitch';
import { PageRefresh } from './PageRefresh';
import { coverUrl } from './ProfileCoverSettings';

const NAV = [
  { href: '/arcade', icon: '🎮', label: 'قسم الترفيه' },
  { href: '/', icon: '🏠', label: 'الرئيسية' },
  { href: '/chat', icon: '💬', label: 'الدردشة' },
  { href: '/progress', icon: '🎯', label: 'التقدم والمكافآت' },


  { href: '/leaderboard', icon: '🏆', label: 'المتصدرون' },
  { href: '/academy', icon: '🎓', label: 'الأكاديمية' },
  { href: '/dubbing', icon: '🎙️', label: 'غرفة الدبلجة' },

  { href: '/ideas', icon: '💡', label: 'الاقتراحات والأخطاء' },

  { href: '/about', icon: 'ℹ️', label: 'عن الموقع' },
  { href: '/store', icon: '🛍️', label: 'المتجر' },
  { href: '/profile', icon: '👤', label: 'ملفي' },
  { href: '/search', icon: '🔎', label: 'البحث الشامل' },
  { href: '/calendar', icon: '📅', label: 'تقويم المجتمع' },
  { href: '/activity', icon: '📊', label: 'إحصائياتي' },
  { href: '/teams', icon: '🏅', label: 'الفرق والمنافسات' },
];

// أقسام الشريط السفلي في الهاتف (اثنان على كل جانب من زر «المزيد»)
const TABS = [
  { href: '/academy', label: 'الأكاديمية', icon: 'book' },
  { href: '/chat', label: 'الدردشة', icon: 'chat' },
  { href: '/', label: 'الرئيسية', icon: 'home' },
  { href: '/store', label: 'المتجر', icon: 'bag' },
  { href: '/leaderboard', label: 'المتصدرون', icon: 'trophy' },
];
const isActive = (path: string, href: string) => (href === '/' ? path === '/' : path === href || path.startsWith(href + '/'));

export function Shell({ children }: { children: ReactNode }) {
  const {t}=useI18n();
  const path = usePathname();
  const router = useRouter();
  const { me } = useMe();
  const toast = useToast();
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  useEffect(()=>{
    const setMenu=(e:Event)=>setOpen(!!(e as CustomEvent<boolean>).detail);
    window.addEventListener('guide-tour-menu',setMenu);
    return ()=>window.removeEventListener('guide-tour-menu',setMenu);
  },[]);
  useEffect(()=>{
    let start:{x:number;y:number}|null=null;
    const down=(e:TouchEvent)=>{start=null;
      if((e.target as Element|null)?.closest('.tour-panel,canvas,input,textarea'))return;
      if(e.touches.length===1)start={x:e.touches[0].clientX,y:e.touches[0].clientY};};
    const up=(e:TouchEvent)=>{if(!start)return;const dx=e.changedTouches[0].clientX-start.x,dy=e.changedTouches[0].clientY-start.y;
      const rtl=document.documentElement.dir!=='ltr';
      if(Math.abs(dx)>70&&Math.abs(dx)>Math.abs(dy)*1.6){
        if(!open&&((rtl&&start.x>window.innerWidth-32&&dx<0)||(!rtl&&start.x<32&&dx>0)))setOpen(true);
        if(open&&((rtl&&dx>0)||(!rtl&&dx<0)))setOpen(false);
      }start=null;
    };
    document.addEventListener('touchstart',down,{passive:true});document.addEventListener('touchend',up,{passive:true});
    return ()=>{document.removeEventListener('touchstart',down);document.removeEventListener('touchend',up);};
  },[open]);
  const [bannerEnabled,setBannerEnabled]=useState(true);
  const [banner,setBanner]=useState<{body:string;link:string}|null>(null);
  useEffect(()=>{try{setBannerEnabled(localStorage.getItem('chat-banner')!=='off');}catch{}},[]);
  useEffect(()=>{if(!banner)return;const t=setTimeout(()=>setBanner(null),5000);return ()=>clearTimeout(t);},[banner]);
  const [nativeMenu,setNativeMenu]=useState(false);
  useEffect(()=>{setNativeMenu(!!window.NativeHub?.openAppMenu);},[]);

  useEffect(() => { setOpen(false); }, [path]);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => {if(e.key==='Escape'&&!document.querySelector('.modal-bg'))setOpen(false);};
    window.addEventListener('keydown', esc);
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', esc); document.body.style.overflow = ''; };
  }, [open]);

  const loadUnread = useCallback(async () => {
    const { count } = await supabase().from('notifications').select('id', { count: 'exact', head: true }).eq('read', false);
    setUnread(count || 0);
  }, []);

  useEffect(() => { loadUnread(); }, [path, loadUnread]);
  useEffect(() => {
    window.addEventListener('notifications-read', loadUnread);
    return () => window.removeEventListener('notifications-read', loadUnread);
  }, [loadUnread]);
  useEffect(() => {
    if (!me) return;
    const ch = supabase().channel('notif-' + me.id)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${me.id}` },
        (p: any) => { setUnread((n) => n + 1); playHubSound('notification');
          if(p.new.kind==='chat_message'){if(bannerEnabled)setBanner({body:p.new.body||p.new.title,link:p.new.link||'/chat'});}
          else toast.ok(p.new.title); })
      .subscribe();
    return () => { supabase().removeChannel(ch); };
  }, [me, toast,bannerEnabled]);

  function toggleTheme() {
    const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('theme', next); } catch {}
  }
  async function logout() { await disablePush(); await supabase().auth.signOut(); router.replace('/login'); router.refresh(); }

  const items = me?.role === 'admin' ? [...NAV, { href: '/admin', icon: '🛡️', label: 'الإدارة' }] : NAV;
  const tab = (t: (typeof TABS)[number]) => (
    <Link key={t.href} href={t.href} data-tour-target={t.href==='/academy'?'academy':t.href==='/chat'?'chat':undefined} className={isActive(path, t.href) && !open ? 'active' : ''} onClick={() => setOpen(false)}>
      <HubIcon name={t.icon} /><span><Localized text={t.label}/></span>
    </Link>
  );
  return (
    <div className="shell">
      {me && <SoundEngine />}
      {me && <SiteActivity userId={me.id} />}
      <header className="topbar site-topbar">
        <div className="topbar-start">
          <LocalizedButton className="topbar-action" data-tour-target="menu" onClick={()=>setOpen(true)} aria-label="كل الأقسام" aria-expanded={open}><HubIcon name="menu"/></LocalizedButton>
          <OnlineMembers/>
          <LanguageSwitch/>
          <PageRefresh/>
        </div>
        <div className="topbar-actions">
          <Link href="/search" className="topbar-action" aria-label="البحث الشامل"><HubIcon name="search"/></Link>
          <Link href="/notifications" className="topbar-action topbar-notifications" aria-label="الإشعارات"><HubIcon name="bell"/>{unread>0&&<span className="topbar-unread">{unread>99?'99+':unread}</span>}</Link>
          {me&&<Link href="/profile" className="topbar-avatar" aria-label="ملفي"><Avatar name={me.display_name||me.username} url={me.avatar_url} frame={me.equipped_frame} size={36}/></Link>}
        </div>
      </header>
      <nav className="nav" aria-label="التنقل">
        <Link href="/" className="side-brand" dir="ltr"><span className="hub-mark">Z</span> ZAIN7 HUB</Link>
        {items.map((n) => (
          <Link key={n.href} href={n.href} data-tour-target={n.href==='/academy'?'academy':n.href==='/chat'?'chat':undefined} className={(n.href === '/' ? path === '/' : path.startsWith(n.href)) ? 'active' : ''}>
            <span className="i">{me && unlocks[n.href] && me.level<unlocks[n.href].level && me.role!=='admin' ? '🔒' : <HubIcon name={({ '/':'home','/academy':'book','/chat':'chat','/store':'bag','/profile':'user','/leaderboard':'trophy','/tasks':'target' } as Record<string,string>)[n.href] || 'spark'} />}</span><span>{t(n.label)}</span>
          </Link>
        ))}
        <Link href="/notifications"><span className="i"><HubIcon name="bell" /></span><span><Localized text={"الإشعارات"} /> {unread > 0 && `(${unread})`}</span></Link>
      </nav>
      <nav className="tabbar" aria-label="التنقل">
        {TABS.map(tab)}
      </nav>
      {open && (
        <div className="sheet-bg" onClick={() => setOpen(false)}>
          <div className="sheet community-menu" role="dialog" aria-label="كل الأقسام" onClick={(e) => e.stopPropagation()}
            style={me?.profile_cover_path?{'--menu-cover':`url("${coverUrl(me.profile_cover_path)}")`} as React.CSSProperties:undefined}>
            <div className="row between"><h2><Localized text={"كل الأقسام"} /></h2><LocalizedButton className="iconbtn" onClick={() => setOpen(false)} aria-label="إغلاق">✕</LocalizedButton></div>
            {me&&<Link href="/profile" data-tour-target="menu-profile" className="menu-profile-link" onClick={()=>setOpen(false)}><Avatar name={me.display_name||me.username} url={me.avatar_url} frame={me.equipped_frame} size={60}/><b>{me.display_name||me.username}</b><small>@{me.username} <Localized text={"· ملفي الشخصي"} /></small></Link>}
            <div id="menu-streak-slot" className="menu-streak-slot"/>
            <div className="tiles">
              <Link href="/earnings" data-tour-target="menu-earnings" className="tile" onClick={()=>setOpen(false)}><i>⭐</i><Localized text="طرق جمع النقاط والخبرة"/></Link>
              {items.map((n) => (
                <Link key={n.href} href={n.href} className={isActive(path, n.href) ? 'tile active' : 'tile'} onClick={() => setOpen(false)}><i>{me && unlocks[n.href] && me.level<unlocks[n.href].level && me.role!=='admin' ? '🔒' : n.icon}</i>{t(n.label)}</Link>
              ))}
              <Link href="/notifications" className="tile" onClick={() => setOpen(false)}><i>🔔</i><Localized text={"الإشعارات"} /> {unread > 0 && `(${unread})`}</Link>
            </div>
            <div className="sheet-version"><UpdateBadge/>{me&&<span className="xp">⭐ {me.xp_balance}</span>}</div>
            <div className="sheet-tools">
              <label className="row"><input type="checkbox" checked={bannerEnabled} onChange={e=>{setBannerEnabled(e.target.checked);if(!e.target.checked)setBanner(null);try{localStorage.setItem('chat-banner',e.target.checked?'on':'off');}catch{}}}/> <Localized text={"بانر الدردشة"} /></label>
            </div>
            <div className="sheet-tools">
              <button className="btn ghost" onClick={toggleTheme}><Localized text={"🌓 المظهر"} /></button>
              <span className="tool-view"><ViewToggle /> <Localized text={"العرض"} /></span>
              <button className="btn ghost" onClick={logout}><Localized text={"خروج"} /></button>
            </div>
            <div className="sheet-tools">
              <button className="btn ghost" onClick={()=>{setOpen(false);if(window.NativeHub?.openAppMenu)window.NativeHub.openAppMenu();else window.location.reload();}}>
                {nativeMenu?<Localized text={"إعدادات التطبيق"} />:<Localized text={"تحديث الصفحة"} />}
              </button>
            </div>
          </div>
        </div>
      )}
      <main className="main"><CinemaDock allowed={!me || me.role==='admin' || me.level>=12} /><Fragment key={path}>{me && unlocks[path] && me.level<unlocks[path].level && me.role!=='admin' ? <section className="card stack"><h2>🔒 {unlocks[path].title}</h2><p><Localized text={"يفتح عند المستوى"} /> {unlocks[path].level}</p><Link href="/" className="btn"><Localized text={"الرئيسية"} /></Link></section> : children}</Fragment></main>
      {banner&&<div className="chat-notice-banner" role="status"><Link href={banner.link} onClick={()=>setBanner(null)}><b><Localized text={"رسالة دردشة جديدة"} /></b><span>{banner.body}</span></Link><LocalizedButton onClick={()=>setBanner(null)} aria-label="إغلاق">✕</LocalizedButton></div>}
      <LoginStreak menuOpen={open}/>
      <GuideBubble />
      <LevelCelebration />
      <WelcomeGuide />
    </div>
  );
}

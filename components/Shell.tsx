'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { supabase } from '@/lib/supabase/client';
import { rpc } from '@/lib/util';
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
  { href: '/', label: 'الرئيسية', icon: 'home' },
  { href: '/academy', label: 'الأكاديمية', icon: 'book' },
  { href: '/chat', label: 'الدردشة', icon: 'chat' },
  { href: '/store', label: 'المتجر', icon: 'bag' },
  { href: '/profile', label: 'ملفي', icon: 'user' },
];
const isActive = (path: string, href: string) => (href === '/' ? path === '/' : path === href || path.startsWith(href + '/'));

export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const { me, refresh } = useMe();
  const toast = useToast();
  const [unread, setUnread] = useState(0);
  const claimed = useRef(false);
  const [open, setOpen] = useState(false);
  const [nativeMenu,setNativeMenu]=useState(false);
  useEffect(()=>{setNativeMenu(!!window.NativeHub?.openAppMenu);},[]);

  useEffect(() => { setOpen(false); }, [path]);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', esc);
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', esc); document.body.style.overflow = ''; };
  }, [open]);

  const loadUnread = useCallback(async () => {
    const { count } = await supabase().from('notifications').select('id', { count: 'exact', head: true }).eq('read', false);
    setUnread(count || 0);
  }, []);

  // الدخول اليومي (يمنح النقاط مرة واحدة فقط من الخادم)
  useEffect(() => {
    if (!me || claimed.current) return;
    claimed.current = true;
    rpc<{ claimed: boolean; xp?: number; streak: number }>('claim_daily_login')
      .then((r) => { if (r.claimed) { toast.ok(`+${r.xp} نقاط للدخول اليومي 🔥 تتابع ${r.streak} يوم`); refresh(); } })
      .catch(() => {})
      .finally(loadUnread);
  }, [me, toast, refresh, loadUnread]);

  useEffect(() => { loadUnread(); }, [path, loadUnread]);
  useEffect(() => {
    window.addEventListener('notifications-read', loadUnread);
    return () => window.removeEventListener('notifications-read', loadUnread);
  }, [loadUnread]);
  useEffect(() => {
    if (!me) return;
    const ch = supabase().channel('notif-' + me.id)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${me.id}` },
        (p: any) => { setUnread((n) => n + 1); playHubSound('notification'); toast.ok(p.new.title); })
      .subscribe();
    return () => { supabase().removeChannel(ch); };
  }, [me, toast]);

  function toggleTheme() {
    const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('theme', next); } catch {}
  }
  async function logout() { await disablePush(); await supabase().auth.signOut(); router.replace('/login'); router.refresh(); }

  const items = me?.role === 'admin' ? [...NAV, { href: '/admin', icon: '🛡️', label: 'الإدارة' }] : NAV;
  const tab = (t: (typeof TABS)[number]) => (
    <Link key={t.href} href={t.href} className={isActive(path, t.href) && !open ? 'active' : ''} onClick={() => setOpen(false)}>
      <HubIcon name={t.icon} /><span>{t.label}</span>
    </Link>
  );
  return (
    <div className="shell">
      {me && <SoundEngine />}
      {me && <SiteActivity userId={me.id} />}
      <header className="topbar site-topbar">
        <div className="topbar-start">
          <button className="topbar-action" onClick={()=>setOpen(true)} aria-label="كل الأقسام" aria-expanded={open}><HubIcon name="menu"/></button>
          <OnlineMembers/>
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
          <Link key={n.href} href={n.href} className={(n.href === '/' ? path === '/' : path.startsWith(n.href)) ? 'active' : ''}>
            <span className="i">{me && unlocks[n.href] && me.level<unlocks[n.href].level && me.role!=='admin' ? '🔒' : <HubIcon name={({ '/':'home','/academy':'book','/chat':'chat','/store':'bag','/profile':'user','/leaderboard':'trophy','/tasks':'target' } as Record<string,string>)[n.href] || 'spark'} />}</span><span>{n.label}</span>
          </Link>
        ))}
        <Link href="/notifications"><span className="i"><HubIcon name="bell" /></span><span>الإشعارات {unread > 0 && `(${unread})`}</span></Link>
        <button className="nav-menu-button" onClick={()=>setOpen(true)}><HubIcon name="settings"/> الإعدادات والمزيد</button>
      </nav>
      <nav className="tabbar" aria-label="التنقل">
        {TABS.map(tab)}
        <button className={open?'active':''} onClick={()=>setOpen(true)} aria-label="المزيد والإعدادات" aria-expanded={open}><HubIcon name="menu"/><span>المزيد</span></button>
      </nav>
      {open && (
        <div className="sheet-bg" onClick={() => setOpen(false)}>
          <div className="sheet" role="dialog" aria-label="كل الأقسام" onClick={(e) => e.stopPropagation()}>
            <div className="row between"><h2>كل الأقسام</h2><button className="iconbtn" onClick={() => setOpen(false)} aria-label="إغلاق">✕</button></div>
            <div className="tiles">
              {items.map((n) => (
                <Link key={n.href} href={n.href} className={isActive(path, n.href) ? 'tile active' : 'tile'} onClick={() => setOpen(false)}><i>{me && unlocks[n.href] && me.level<unlocks[n.href].level && me.role!=='admin' ? '🔒' : n.icon}</i>{n.label}</Link>
              ))}
              <Link href="/notifications" className="tile" onClick={() => setOpen(false)}><i>🔔</i>الإشعارات {unread > 0 && `(${unread})`}</Link>
            </div>
            <div className="sheet-version"><UpdateBadge/>{me&&<span className="xp">⭐ {me.xp_balance}</span>}</div>
            <div className="sheet-tools">
              <button className="btn ghost" onClick={toggleTheme}>🌓 المظهر</button>
              <span className="tool-view"><ViewToggle /> العرض</span>
              <button className="btn ghost" onClick={logout}>خروج</button>
            </div>
            <div className="sheet-tools">
              <button className="btn ghost" onClick={()=>{setOpen(false);if(window.NativeHub?.openAppMenu)window.NativeHub.openAppMenu();else window.location.reload();}}>
                {nativeMenu?'إعدادات التطبيق':'تحديث الصفحة'}
              </button>
            </div>
          </div>
        </div>
      )}
      <main className="main"><CinemaDock allowed={!me || me.role==='admin' || me.level>=12} />{me && unlocks[path] && me.level<unlocks[path].level && me.role!=='admin' ? <section className="card stack"><h2>🔒 {unlocks[path].title}</h2><p>يفتح عند المستوى {unlocks[path].level}</p><Link href="/" className="btn">الرئيسية</Link></section> : children}</main>
      <GuideBubble />
      <LevelCelebration />
      <WelcomeGuide />
    </div>
  );
}

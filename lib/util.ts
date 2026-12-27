import { supabase } from '@/lib/supabase/client';
import { playHubSound, type SoundKind } from './ui-sound';

export type Profile = {
  id: string; username: string; display_name: string | null; avatar_url: string | null; role: 'user' | 'admin';
  banned: boolean; xp_balance: number; xp_lifetime: number; level: number; exp: number; login_streak: number;
  instagram_username: string | null; ig_verified: boolean; equipped_title: string | null; equipped_frame: string | null;
  created_at: string; hide_visits?: boolean; profile_background?: string; display_titles?: string[]; rare_style?: string | null;
  cosmetic_theme?: string | null; cosmetic_frame?: string | null;
  bio?: string; bio_audio_path?:string|null; bio_audio_enabled?:boolean;
  profile_cover_path?: string | null; profile_cover_blur?: number;
};
export type WheelPrize = { label: string; xp: number; weight: number };
export type Settings = {
  xp: Record<string, number>; daily_caps: Record<string, number>; level_curve: { base: number; step: number }; exp: Record<string, number>; exp_caps: Record<string, number>; exp_rules: Record<string, number>;
  wheel: { cost: number; free_per_day: number; max_per_day: number; prizes: WheelPrize[] };
  instagram: { account: string; link_media_id: string };
};

export const TASK_TYPES: Record<string, { label: string; icon: string; hint: string }> = {
  comment: { label: 'تعليق', icon: '💬', hint: 'اكتب تعليقاً حقيقياً على المنشور' },
  like: { label: 'إعجاب', icon: '❤️', hint: 'اضغط إعجاب على المنشور' },
  repost: { label: 'إعادة نشر', icon: '🔁', hint: 'أعد نشر المقطع في حسابك' },
  share: { label: 'مشاركة', icon: '📤', hint: 'شارك المقطع مع أصدقائك أو في قصتك' },
};
export const STATUS_LABELS: Record<string, string> = {
  none: 'لم تبدأ', in_progress: 'قيد التنفيذ', pending: 'بانتظار التحقق', verified: 'تم التحقق',
  rejected: 'مرفوضة', completed: 'مكتملة',
};
export const FRAMES: Record<string, string> = { neon: 'نيون أزرق', violet: 'بنفسجي', gold: 'ذهبي', flame: 'لهب' };

/** استدعاء دالة قاعدة البيانات مع رسالة خطأ عربية مباشرة */
export async function rpc<T = any>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase().rpc(name, args as any);
  if (error) throw new Error(cleanError(error.message));
  const sounds:Record<string,SoundKind> = {
    buy_product_quote:'purchase',buy_cosmetic_quote:'purchase',buy_chat_bubble:'purchase',
    subscribe_chat_premium:'purchase',donate_points:'spend',spin_wheel:'spend',
    send_message:'message',send_chat_sticker:'message',claim_site_task:'success',submit_academy_files:'success',
    save_profile_bio:'success',save_profile_showcase:'success',equip_cosmetic:'success',review_homework:'success'
  };
  if(sounds[name] && data!==false) playHubSound(name==='spin_wheel' && !(data as any)?.cost?'success':sounds[name]);
  return data as T;
}
export function cleanError(msg: string) {
  if (/permission denied|row-level security/i.test(msg)) return 'غير مصرح لك بهذه العملية';
  if (/Could not find the function|schema cache/i.test(msg)) return 'هذه الميزة تحتاج تحديث قاعدة البيانات: نفّذ ملفي 0003 و0004 في Supabase ثم أعد المحاولة';
  if (/Failed to fetch|NetworkError/i.test(msg)) return 'تعذر الاتصال بالخادم، تحقق من الإنترنت';
  return msg;
}

const formatLocale=()=>typeof document!=='undefined'&&document.documentElement.lang==='en'?'en-GB':'ar-DZ-u-nu-latn';
export const fmtNum = (n: number) => new Intl.NumberFormat(formatLocale()).format(n);
export const fmtDate = (d: string | Date) =>
  new Intl.DateTimeFormat(formatLocale(), { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(d));
export const fmtDay = (d: string | Date) => new Intl.DateTimeFormat(formatLocale(), { dateStyle: 'medium' }).format(new Date(d));

export function igEmbedUrl(permalink: string) {
  try {
    const u = new URL(permalink);
    if (!/(^|\.)instagram\.com$/.test(u.hostname)) return null;
    return `https://www.instagram.com${u.pathname.replace(/\/?$/, '/')}embed/`;
  } catch { return null; }
}
export function isInstagramUrl(v: string) {
  try { return /(^|\.)instagram\.com$/.test(new URL(v).hostname); } catch { return false; }
}
export const rankBadge = (r: number) => (r === 1 ? '🥇' : r === 2 ? '🥈' : r === 3 ? '🥉' : String(r));

export async function uploadTo(bucket: string, folder: string, file: File) {
  const ext = (file.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (file.size > 5 * 1024 * 1024) throw new Error('حجم الصورة يجب ألا يتجاوز 5 ميغابايت');
  if (!file.type.startsWith('image/')) throw new Error('الملف يجب أن يكون صورة');
  const path = `${folder}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase().storage.from(bucket).upload(path, file, { contentType: file.type });
  if (error) throw new Error(cleanError(error.message));
  return { path, publicUrl: supabase().storage.from(bucket).getPublicUrl(path).data.publicUrl };
}
export type Curve = Settings['level_curve'];
export const expNeeded = (c: Curve, level: number) => c.base * (level - 1) + (c.step * (level - 1) * (level - 2)) / 2;
export const tierClass = (level: number) => `tier t${level >= 100 ? 10 : Math.floor(level / 10)}`;


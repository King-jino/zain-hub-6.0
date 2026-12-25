'use client';
import { supabase } from '@/lib/supabase/client';
export type StickerShape='square'|'rectangle'|'circle';
export type Sticker={id:string;label:string;emoji:string|null;object_path:string|null;premium:boolean;owner_id?:string|null;shape?:StickerShape;locked?:boolean;listed?:boolean};
export function StickerArt({sticker}:{sticker:Sticker}) {
  return sticker.emoji ? <span className="cc-emoji">{sticker.emoji}</span> :
    sticker.object_path ? <img className={'cc-sticker-img sticker-shape-'+(sticker.shape || 'square')}
      alt={sticker.label} loading="lazy" src={supabase().storage.from('stickers').getPublicUrl(sticker.object_path).data.publicUrl}/> : null;
}

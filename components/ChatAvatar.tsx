'use client';
import { Avatar } from './Avatar';
import { frameRingStyle } from './CosmeticVisuals';
export function ChatAvatar({name,url,frame,cosmetic,premium,size=34}:{
  name?:string|null;url?:string|null;frame?:string|null;cosmetic?:string|null;premium?:boolean;size?:number;
}) {
  const framed=!!(frame || cosmetic || premium);
  if(!framed)return <Avatar name={name} url={url} size={size}/>;
  return <span className="chat-avatar-ring" style={{...frameRingStyle(cosmetic,frame || (premium?'gold':null)),width:size,height:size}}>
    <Avatar name={name} url={url} size={size-5}/>
  </span>;
}

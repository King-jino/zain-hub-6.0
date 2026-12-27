'use client';
type Owner='welcome'|'guide';
type Outcome='ended'|'blocked'|'stopped'|'error';
let current:{owner:Owner;audio:HTMLAudioElement;finish:(result:Outcome)=>void}|null=null;
export function stopGuideVoice(owner?:Owner){
 if(current&&(!owner||current.owner===owner))current.finish('stopped');
}
export function playGuideVoice(url:string,volume:number,owner:Owner):Promise<Outcome>{
 stopGuideVoice();
 return new Promise(resolve=>{
  const audio=new Audio(url);audio.volume=Math.max(0,Math.min(1,volume));
  let done=false;
  const finish=(result:Outcome)=>{
   if(done)return;done=true;
   audio.removeEventListener('ended',ended);audio.removeEventListener('error',error);
   audio.pause();if(current?.audio===audio)current=null;resolve(result);
  };
  const ended=()=>finish('ended'),error=()=>finish('error');
  current={owner,audio,finish};
  audio.addEventListener('ended',ended,{once:true});audio.addEventListener('error',error,{once:true});
  void audio.play().catch(()=>finish('blocked'));
 });
}

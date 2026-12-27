'use client';
type Owner='welcome'|'guide'|'level';
type Outcome='ended'|'blocked'|'stopped'|'error';
let current:{owner:Owner;audio:HTMLAudioElement;finish:(result:Outcome)=>void;finished:Promise<Outcome>}|null=null;
let levelRequest=0;
export function stopGuideVoice(owner?:Owner){
 if(!owner||owner==='level')levelRequest++;
 if(current&&(!owner||current.owner===owner))current.finish('stopped');
}
function startVoice(url:string,volume:number,owner:Owner):Promise<Outcome>{
 if(current)current.finish('stopped');
 let resolveFinished:(result:Outcome)=>void=()=>{};
 const finished=new Promise<Outcome>(resolve=>{resolveFinished=resolve;});
 try{
  const audio=new Audio(url);audio.volume=Math.max(0,Math.min(1,volume));
  let done=false;
  const finish=(result:Outcome)=>{
   if(done)return;done=true;
   audio.removeEventListener('ended',ended);audio.removeEventListener('error',error);
   audio.pause();if(current?.audio===audio)current=null;resolveFinished(result);
  };
  const ended=()=>finish('ended'),error=()=>finish('error');
  current={owner,audio,finish,finished};
  audio.addEventListener('ended',ended,{once:true});audio.addEventListener('error',error,{once:true});
  void audio.play().catch(()=>finish('blocked'));
 }catch{resolveFinished('error');}
 return finished;
}
export function playGuideVoice(url:string,volume:number,owner:'welcome'|'guide'):Promise<Outcome>{
 return startVoice(url,volume,owner);
}
// Narration takes priority. A level sound waits until narration has finished.
export async function playLevelVoice(url:string,volume:number):Promise<Outcome>{
 const request=++levelRequest;
 if(current?.owner==='level')current.finish('stopped');
 const deadline=Date.now()+30000;
 while(current&&current.owner!=='level'){
  if(request!==levelRequest||Date.now()>deadline)return 'stopped';
  let timer:ReturnType<typeof setTimeout>|undefined;
  try{await Promise.race([current.finished,new Promise<Outcome>(resolve=>{timer=setTimeout(()=>resolve('stopped'),Math.max(0,deadline-Date.now()));})]);}
  finally{if(timer)clearTimeout(timer);}
 }
 if(request!==levelRequest||Date.now()>deadline)return 'stopped';
 return startVoice(url,volume,'level');
}

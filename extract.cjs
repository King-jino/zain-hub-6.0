const {spawn}=require('node:child_process');
const fs=require('node:fs'),path=require('node:path');
const source='C:/Users/Dell/Downloads/Music/50+ Free UI Sound Effects for Websites, Apps and Interactive Buttons.mp3';
const edge='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser=spawn(edge,['--headless','--no-sandbox','--disable-gpu','--no-first-run','--disable-background-networking',
 '--remote-debugging-pipe','--user-data-dir='+path.join(__dirname,'cdp-profile')],{stdio:['ignore','ignore','ignore','pipe','pipe']});
let seq=0,buffer=Buffer.alloc(0);const pending=new Map();
browser.stdio[4].on('data',chunk=>{
 buffer=Buffer.concat([buffer,chunk]);let pos;
 while((pos=buffer.indexOf(0))>=0){
  const raw=buffer.subarray(0,pos).toString();buffer=buffer.subarray(pos+1);
  if(!raw)continue;const msg=JSON.parse(raw),p=pending.get(msg.id);
  if(p){pending.delete(msg.id);clearTimeout(p.timer);msg.error?p.reject(Error(msg.error.message)):p.resolve(msg.result);}
 }
});
function call(method,params={},sessionId){
 return new Promise((resolve,reject)=>{
  const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(Error('CDP timeout '+method));},45000);
  pending.set(id,{resolve,reject,timer});browser.stdio[3].write(JSON.stringify({id,method,params,sessionId})+'\0');
 });
}
async function processAudio(encoded,ranges){
 const binary=atob(encoded),bytes=Uint8Array.from(binary,c=>c.charCodeAt(0));
 const ctx=new AudioContext(),buf=await ctx.decodeAudioData(bytes.buffer);
 const rate=buf.sampleRate,channels=Array.from({length:buf.numberOfChannels},(_,i)=>buf.getChannelData(i));
 const step=Math.round(rate*.01),envelope=[];
 for(let start=0;start<buf.length;start+=step){
  let peak=0,sum=0,n=0;
  for(let i=start;i<Math.min(start+step,buf.length);i++)for(const ch of channels){const v=ch[i];peak=Math.max(peak,Math.abs(v));sum+=v*v;n++;}
  envelope.push({t:+(start/rate).toFixed(3),peak:+peak.toFixed(5),rms:+Math.sqrt(sum/n).toFixed(5)});
 }
 function wav(start,end,gain){
  const a=Math.max(0,Math.floor(start*rate)),z=Math.min(buf.length,Math.ceil(end*rate)),frames=z-a,c=channels.length;
  const out=new ArrayBuffer(44+frames*c*2),v=new DataView(out);
  const str=(off,s)=>{for(let i=0;i<s.length;i++)v.setUint8(off+i,s.charCodeAt(i));};
  str(0,'RIFF');v.setUint32(4,36+frames*c*2,true);str(8,'WAVE');str(12,'fmt ');v.setUint32(16,16,true);
  v.setUint16(20,1,true);v.setUint16(22,c,true);v.setUint32(24,rate,true);v.setUint32(28,rate*c*2,true);
  v.setUint16(32,c*2,true);v.setUint16(34,16,true);str(36,'data');v.setUint32(40,frames*c*2,true);
  for(let i=0;i<frames;i++)for(let k=0;k<c;k++){
   const fade=Math.min(1,i/(rate*.002),(frames-1-i)/(rate*.008));
   const s=Math.max(-1,Math.min(1,channels[k][a+i]*gain*fade));v.setInt16(44+(i*c+k)*2,s<0?s*32768:s*32767,true);
  }
  const data=new Uint8Array(out);let text='';for(let i=0;i<data.length;i+=8192)text+=String.fromCharCode(...data.subarray(i,i+8192));
  return btoa(text);
 }
 const clips=ranges.map(r=>({name:r.name,data:wav(r.start,r.end,r.gain||1)}));
 await ctx.close();return {duration:buf.duration,rate,channels:channels.length,envelope,clips};
}
(async()=>{
 try{
  const {targetId}=await call('Target.createTarget',{url:'about:blank'});
  const {sessionId}=await call('Target.attachToTarget',{targetId,flatten:true});
  const ranges=fs.existsSync(path.join(__dirname,'ranges.json'))?JSON.parse(fs.readFileSync(path.join(__dirname,'ranges.json'),'utf8')):[];
  const encoded=fs.readFileSync(source).toString('base64');
  const result=await call('Runtime.evaluate',{expression:'('+processAudio.toString()+')('+JSON.stringify(encoded)+','+JSON.stringify(ranges)+')',awaitPromise:true,returnByValue:true},sessionId);
  if(result.exceptionDetails)throw Error(result.exceptionDetails.text+' '+result.exceptionDetails.exception?.description);
  const data=result.result.value;
  for(const clip of data.clips){if(!/^[a-z0-9-]+$/.test(clip.name))throw Error('Invalid name');fs.writeFileSync(path.join(__dirname,clip.name+'.wav'),Buffer.from(clip.data,'base64'));}
  delete data.clips;fs.writeFileSync(path.join(__dirname,'analysis.json'),JSON.stringify(data));
  console.log('Decoded',data.duration,'seconds',data.rate,'Hz',data.channels,'channels,',ranges.length,'clips');
 }catch(e){console.error(e.message);process.exitCode=1;}finally{browser.kill();}
})();

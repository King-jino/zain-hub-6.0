const fs=require('node:fs'),path=require('node:path');
const dir=__dirname,src=fs.readFileSync(path.join(dir,'source.wav'));
let fmt,data;
for(let p=12;p+8<=src.length;){const id=src.toString('ascii',p,p+4),n=src.readUInt32LE(p+4);
 if(id==='fmt ')fmt={format:src.readUInt16LE(p+8),channels:src.readUInt16LE(p+10),rate:src.readUInt32LE(p+12),bits:src.readUInt16LE(p+22)};
 if(id==='data'){data=src.subarray(p+8,Math.min(p+8+n,src.length));break;}p+=8+n+(n%2);}
if(!fmt || !data || fmt.format!==1 || fmt.bits!==16)throw Error('Expected PCM16 '+JSON.stringify(fmt));
const {rate,channels}=fmt,frames=Math.floor(data.length/(2*channels)),duration=frames/rate;
const env=[]; const step=Math.round(rate*.01);
for(let f=0;f<frames;f+=step){let sum=0,peak=0,n=0;for(let j=f;j<Math.min(f+step,frames);j++)for(let c=0;c<channels;c++){
 const v=data.readInt16LE((j*channels+c)*2)/32768;sum+=v*v;peak=Math.max(peak,Math.abs(v));n++;}
 env.push({t:f/rate,rms:Math.sqrt(sum/n),peak});}
function segments(threshold=.006,gap=.10){
 const active=env.filter(x=>x.rms>threshold),out=[];let start=null,last=0,peak=0;
 for(const x of active){if(start===null || x.t-last>gap){if(start!==null)out.push({start:+start.toFixed(2),end:+(last+.01).toFixed(2),peak:+peak.toFixed(3)});start=x.t;peak=0;}
 last=x.t;peak=Math.max(peak,x.peak);}
 if(start!==null)out.push({start:+start.toFixed(2),end:+(last+.01).toFixed(2),peak:+peak.toFixed(3)});return out;
}
if(process.argv[2]==='analyze'){
 console.log(JSON.stringify({fmt,duration,segments:segments()},null,1));
 fs.writeFileSync(path.join(dir,'envelope.json'),JSON.stringify(env));
}else if(process.argv[2]==='export'){
 const ranges=JSON.parse(fs.readFileSync(path.join(dir,'ranges.json'),'utf8'));
 for(const {name,start,end} of ranges){
  if(!/^[a-z-]+$/.test(name))throw Error('bad name');
  const a=Math.max(0,Math.floor(start*rate)),z=Math.min(frames,Math.ceil(end*rate));
  let peak=0;for(let i=a*channels;i<z*channels;i++)peak=Math.max(peak,Math.abs(data.readInt16LE(i*2))/32768);
  const gain=Math.min(12,.65/Math.max(peak,.001)),out=Buffer.alloc(44+(z-a)*channels*2);
  out.write('RIFF',0);out.writeUInt32LE(out.length-8,4);out.write('WAVEfmt ',8);out.writeUInt32LE(16,16);
  out.writeUInt16LE(1,20);out.writeUInt16LE(channels,22);out.writeUInt32LE(rate,24);out.writeUInt32LE(rate*channels*2,28);
  out.writeUInt16LE(channels*2,32);out.writeUInt16LE(16,34);out.write('data',36);out.writeUInt32LE(out.length-44,40);
  for(let i=a;i<z;i++){const fade=Math.min(1,(i-a)/(rate*.002),(z-1-i)/(rate*.008));
   for(let c=0;c<channels;c++){const val=data.readInt16LE((i*channels+c)*2);out.writeInt16LE(Math.max(-32768,Math.min(32767,Math.round(val*gain*fade))),44+((i-a)*channels+c)*2);}}
  fs.writeFileSync(path.join(dir,name+'.wav'),out);
 }
 console.log('Exported',ranges.length,'clips');
}


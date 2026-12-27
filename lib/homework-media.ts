const audioTypes:Record<string,string>={
 mp3:'audio/mpeg',mpeg:'audio/mpeg',wav:'audio/wav',wave:'audio/wav',m4a:'audio/mp4',
 mp4a:'audio/mp4',aac:'audio/aac',ogg:'audio/ogg',oga:'audio/ogg',opus:'audio/ogg',
 webm:'audio/webm',flac:'audio/flac',amr:'audio/amr',aiff:'audio/aiff',aif:'audio/aiff',
 '3ga':'audio/3gpp', '3gp':'audio/3gpp'
};
const videoTypes:Record<string,string>={mp4:'video/mp4',webm:'video/webm',mov:'video/quicktime'};
export function homeworkMedia(blob:Blob,name:string):{kind:'audio'|'video';mime:string;ext:string}|null{
 const raw=blob.type.toLowerCase().split(';')[0], ext=name.toLowerCase().split('.').pop()||'';
 if(raw.startsWith('video/')&&videoTypes[ext])return {kind:'video',mime:videoTypes[ext],ext};
 if(raw.startsWith('audio/')||!raw||raw==='application/octet-stream'||raw==='application/ogg'){
  if(audioTypes[ext])return {kind:'audio',mime:audioTypes[ext],ext};
  const byMime:Record<string,string>={'audio/mpeg':'mp3','audio/mp4':'m4a','audio/x-m4a':'m4a','audio/wav':'wav','audio/x-wav':'wav','audio/ogg':'ogg','audio/webm':'webm','audio/aac':'aac','audio/flac':'flac'};
  if(byMime[raw])return {kind:'audio',mime:audioTypes[byMime[raw]],ext:byMime[raw]};
 }
 if(raw==='video/mp4'&&ext==='mp4')return {kind:'video',mime:raw,ext};
 return null;
}

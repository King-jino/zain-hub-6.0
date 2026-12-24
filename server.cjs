const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const source='C:/Users/Dell/Downloads/Music/50+ Free UI Sound Effects for Websites, Apps and Interactive Buttons.mp3';
const dir=__dirname;
http.createServer((req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1:18763');
  if(req.method==='GET' && url.pathname==='/source'){res.writeHead(200,{'Content-Type':'audio/mpeg'});fs.createReadStream(source).pipe(res);return;}
  if(req.method==='GET' && url.pathname==='/'){res.writeHead(200,{'Content-Type':'text/html'});res.end(fs.readFileSync(path.join(dir,'index.html')));return;}
  if(req.method==='GET' && url.pathname==='/ranges'){res.writeHead(200,{'Content-Type':'application/json'});res.end(fs.existsSync(path.join(dir,'ranges.json'))?fs.readFileSync(path.join(dir,'ranges.json')):'[]');return;}
  if(req.method==='POST' && (url.pathname==='/analysis' || /^\/clip\/[a-z0-9-]+$/.test(url.pathname))){
    const chunks=[];let size=0;
    req.on('data',b=>{size+=b.length;if(size>15000000){req.destroy();return;}chunks.push(b);});
    req.on('end',()=>{
      const data=Buffer.concat(chunks);
      const name=url.pathname==='/analysis'?'analysis.json':url.pathname.split('/').pop()+'.wav';
      fs.writeFileSync(path.join(dir,name),data);res.writeHead(200);res.end('ok');
    });return;
  }
  res.writeHead(404);res.end();
}).listen(18763,'127.0.0.1',()=>console.log('Local sound editor ready'));

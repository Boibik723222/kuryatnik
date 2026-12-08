import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const root=await realpath(resolve(dirname(fileURLToPath(import.meta.url)),'../web'));
const port=Number(process.env.PORT || 4173);
const host='127.0.0.1';
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8',
  '.mjs':'text/javascript; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp',
  '.ttf':'font/ttf','.glb':'model/gltf-binary','.gz':'application/gzip','.json':'application/json','.txt':'text/plain; charset=utf-8'};
const server=createServer(async(req,res)=>{
  try {
    if(!['GET','HEAD'].includes(req.method)){res.writeHead(405,{Allow:'GET, HEAD'}).end();return;}
    const url=new URL(req.url,'http://localhost'), path=decodeURIComponent(url.pathname);
    if(path.includes('\\') || path.split('/').some(s=>s.startsWith('.'))){res.writeHead(404).end();return;}
    let file=await realpath(resolve(root,'.'+path));
    if(file!==root && !file.startsWith(root+sep)){res.writeHead(404).end();return;}
    let info=await stat(file);
    if(info.isDirectory()){
      if(!path.endsWith('/')){res.writeHead(302,{Location:url.pathname+'/'+url.search}).end();return;}
      file=await realpath(resolve(file,'index.html')); info=await stat(file);
    }
    if(!file.startsWith(root+sep)||!info.isFile()){res.writeHead(404).end();return;}
    res.writeHead(200,{'Content-Type':mime[extname(file)] || 'application/octet-stream',
      'Content-Length':info.size,'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'});
    if(req.method==='HEAD')res.end();
    else createReadStream(file).on('error',()=>res.destroy()).pipe(res);
  } catch { if(!res.headersSent)res.writeHead(404);res.end(); }
});
const address='http://'+host+':'+port+'/';
function openBrowser(){
  const command=process.platform==='win32'?'explorer.exe':process.platform==='darwin'?'open':'xdg-open';
  const child=spawn(command,[address],{detached:true,stdio:'ignore',windowsHide:true});
  child.on('error',()=>{});child.unref();
}
server.on('error',async error=>{
  if(error.code==='EADDRINUSE' && process.argv.includes('--open')){
    try {const response=await fetch(address);if((await response.text()).includes('id="pet-viewer"')){openBrowser();return;}}catch{}
  }
  console.error('Не удалось открыть '+address+' ('+error.code+').');process.exitCode=1;
});
server.listen(port,host,()=>{console.log('Курятник · '+address);if(process.argv.includes('--open'))openBrowser();});

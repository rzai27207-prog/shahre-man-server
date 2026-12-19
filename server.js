/* سرور آنلاین «شهر من» — بدون نیاز به نصب هیچ پکیجی (فقط Node.js 18 به بالا)
   اجرا:  node server.js
   ساعت کاری: هر روز ۰۷:۰۰ تا ۰۱:۰۰ بامداد به وقت تهران؛ از ۰۱:۰۰ تا ۰۷:۰۰ سرور بسته است. */
const http=require('http'),crypto=require('crypto'),fs=require('fs'),path=require('path');
const PORT=+process.env.PORT||8080,CLOSE_H=1,OPEN_H=7,MAXP=60,MAX_IP=5,TZ='Asia/Tehran';
const GUID='258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const fmt=new Intl.DateTimeFormat('en-GB',{timeZone:TZ,hour:'2-digit',minute:'2-digit',hour12:false});
function tehran(){if(process.env.FAKE_TIME){const[h,m]=process.env.FAKE_TIME.split(':').map(Number);return{h,m}}
const p=Object.fromEntries(fmt.formatToParts(new Date()).filter(x=>x.type!='literal').map(x=>[x.type,+x.value]));return{h:p.hour%24,m:p.minute}}
const isOpen=()=>{const h=tehran().h;return!(h>=CLOSE_H&&h<OPEN_H)};
const players=new Map();let nextId=1,warned=false;
/* ---------- WebSocket دستی ---------- */
function frame(str){const b=Buffer.from(str),n=b.length;let h;if(n<126)h=Buffer.from([0x81,n]);else if(n<65536){h=Buffer.alloc(4);h[0]=0x81;h[1]=126;h.writeUInt16BE(n,2)}else{h=Buffer.alloc(10);h[0]=0x81;h[1]=127;h.writeBigUInt64BE(BigInt(n),2)}return Buffer.concat([h,b])}
function send(p,o){if(p.sock.destroyed)return;try{p.sock.write(frame(JSON.stringify(o)))}catch(e){}}
function closeSock(p,code){try{const b=Buffer.alloc(4);b[0]=0x88;b[1]=2;b.writeUInt16BE(code||1000,2);p.sock.write(b)}catch(e){}try{p.sock.end()}catch(e){}setTimeout(()=>{try{p.sock.destroy()}catch(e){}},500)}
function parse(p,chunk){p.buf=Buffer.concat([p.buf,chunk]);if(p.buf.length>8192){closeSock(p,1009);return}
for(;;){const b=p.buf;if(b.length<2)return;const op=b[0]&15,fin=b[0]&128,mask=b[1]&128;let len=b[1]&127,o=2;
if(len==126){if(b.length<4)return;len=b.readUInt16BE(2);o=4}else if(len==127){closeSock(p,1009);return}
if(!mask||!fin){closeSock(p,1002);return}if(len>2048){closeSock(p,1009);return}
if(b.length<o+4+len)return;const k=b.subarray(o,o+4),d=Buffer.from(b.subarray(o+4,o+4+len));for(let i=0;i<len;i++)d[i]^=k[i&3];p.buf=b.subarray(o+4+len);
if(op==8){closeSock(p,1000);return}if(op==9){try{const r=Buffer.concat([Buffer.from([0x8a,d.length]),d]);p.sock.write(r)}catch(e){}continue}
if(op==10){p.alive=true;continue}if(op==1)handle(p,d.toString('utf8'))}}
/* ---------- منطق بازی ---------- */
const clean=(s,n)=>String(s||'').replace(/[\u0000-\u001f\u007f<>]/g,'').replace(/\s+/g,' ').trim().slice(0,n);
const num=(v,a,b)=>{v=+v;return Number.isFinite(v)?Math.max(a,Math.min(b,v)):0};
function handle(p,txt){let m;try{m=JSON.parse(txt)}catch(e){return}if(!m||typeof m!='object')return;const now=Date.now();
if(m.t=='hi'){p.nick=clean(m.nick,14)||'بازیکن';p.k=/^[a-z]{2,14}$/.test(m.k)?m.k:'amir';p.ready=true;send(p,{t:'w',id:p.id,n:players.size});broadcastCount();return}
if(!p.ready)return;
if(m.t=='p'){if(now-p.lp<60)return;p.lp=now;p.x=num(m.x,0,7300);p.y=num(m.y,0,5200);p.r=Math.round(num(m.r,-10,10)*100)/100;p.mv=m.mv?1:0;p.inb=m.in?1:0;if(typeof m.k=='string'&&/^[a-z]{2,14}$/.test(m.k))p.k=m.k}
else if(m.t=='c'){if(now-p.lc<1500)return;const s=clean(m.m,80);if(!s)return;p.lc=now;const o={t:'c',n:p.nick,m:s};players.forEach(q=>q.ready&&send(q,o))}}
function broadcastCount(){const o={t:'n',n:[...players.values()].filter(p=>p.ready).length};players.forEach(q=>q.ready&&send(q,o))}
setInterval(()=>{const L=[...players.values()].filter(p=>p.ready&&p.x!=null);if(!L.length)return;
players.forEach(q=>{if(!q.ready)return;const list=L.filter(p=>p!==q).map(p=>[p.id,p.nick,p.k,Math.round(p.x),Math.round(p.y),p.r,p.mv,p.inb]);send(q,{t:'s',l:list})})},200);
setInterval(()=>{players.forEach(p=>{if(!p.alive){closeSock(p,1001);return}p.alive=false;try{p.sock.write(Buffer.from([0x89,0]))}catch(e){}})},25000);
setInterval(()=>{const{h,m}=tehran();
if(!isOpen()){players.forEach(p=>{send(p,{t:'closed',msg:'سرور از ساعت ۱ تا ۷ صبح بسته است. ساعت ۷ باز می‌شود ☀️'});closeSock(p,1000)})}
else if(h==0&&m>=55&&!warned){warned=true;players.forEach(p=>send(p,{t:'warn',msg:'⏰ سرور تا چند دقیقه‌ی دیگر (ساعت ۱ بامداد) بسته می‌شود'}))}
else if(h>=OPEN_H)warned=false},15000);
/* ---------- HTTP ---------- */
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript','.png':'image/png','.jpg':'image/jpeg'};
const srv=http.createServer((req,res)=>{const u=req.url.split('?')[0];
if(u=='/status'||u=='/health'){res.writeHead(200,{'content-type':'application/json','access-control-allow-origin':'*'});res.end(JSON.stringify({open:isOpen(),players:players.size,hours:'07:00-01:00 Tehran'}));return}
const f=path.join(__dirname,u=='/'?'index.html':path.basename(u));fs.readFile(f,(e,d)=>{if(e){res.writeHead(404);res.end('not found');return}res.writeHead(200,{'content-type':MIME[path.extname(f)]||'application/octet-stream'});res.end(d)})});
srv.on('upgrade',(req,sock)=>{const key=req.headers['sec-websocket-key'];if(!key||(req.headers.upgrade||'').toLowerCase()!='websocket'){sock.destroy();return}
const ip=String(req.headers['x-forwarded-for']||sock.remoteAddress).split(',')[0].trim();
sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: '+crypto.createHash('sha1').update(key+GUID).digest('base64')+'\r\n\r\n');
const p={id:nextId++,sock,buf:Buffer.alloc(0),alive:true,ready:false,lp:0,lc:0,ip};sock.on('data',d=>parse(p,d));sock.on('error',()=>{});
sock.on('close',()=>{if(players.delete(p.id))broadcastCount()});
if(!isOpen()){send(p,{t:'closed',msg:'سرور از ساعت ۱ تا ۷ صبح بسته است. ساعت ۷ باز می‌شود ☀️'});closeSock(p,1000);return}
if(players.size>=MAXP){send(p,{t:'full',msg:'سرور پر است؛ کمی بعد دوباره امتحان کن'});closeSock(p,1013);return}
if([...players.values()].filter(q=>q.ip==ip).length>=MAX_IP){closeSock(p,1008);return}
players.set(p.id,p)});
srv.listen(PORT,()=>console.log('سرور شهر من روی پورت',PORT,'| باز؟',isOpen()));

'use strict';
const canvas=document.getElementById('game'),ctx=canvas.getContext('2d',{alpha:false});
const radar=document.getElementById('radar'),rctx=radar.getContext('2d'),statusEl=document.getElementById('status');
const TAU=Math.PI*2,WORLD=6000;
const colors={emerald:'#17c995',ruby:'#e83d70',ocean:'#167ee8',sunset:'#f05a28',violet:'#783de0',gold:'#d99b16',ice:'#49c6df',neon:'#85c91c'};
let ws=null,id=null,state=null,me=null,isAdmin=false,boost=false,mouse={x:innerWidth/2,y:innerHeight/2},lastInput=0,lastHud=0;
let dpr=1,w=innerWidth,h=innerHeight,cam={x:3000,y:3000,zoom:1},smooth=new Map(),foodCache=new Map();
function resize(){dpr=Math.min(devicePixelRatio||1,1.5);w=innerWidth;h=innerHeight;canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);canvas.style.width=w+'px';canvas.style.height=h+'px';ctx.setTransform(dpr,0,0,dpr,0,0)}
addEventListener('resize',resize);resize();
function esc(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function connect(){const proto=location.protocol==='https:'?'wss':'ws';ws=new WebSocket(`${proto}://${location.host}`);
 ws.onopen=()=>{statusEl.textContent='Bağlandı. Oyuna katılınıyor…';ws.send(JSON.stringify({type:'join',name:document.getElementById('name').value,skin:document.getElementById('skin').value,adminKey:document.getElementById('adminKey').value}))};
 ws.onmessage=e=>{let m;try{m=JSON.parse(e.data)}catch{return}
  if(m.type==='welcome'){id=m.id;document.getElementById('join').style.display='none';['hud','leader','controls'].forEach(k=>document.getElementById(k).style.display='block');radar.style.display='block'}
  else if(m.type==='role'){isAdmin=!!m.isAdmin;updateHud()}
  else if(m.type==='state'){state=m;me=m.players.find(p=>p.id===id)||null;document.getElementById('dead').style.display=me&&!me.alive?'block':'none';if(performance.now()-lastHud>180){updateHud();lastHud=performance.now()}}
  else if(m.type==='notice'||m.type==='error')statusEl.textContent=m.message;
 };
 ws.onclose=()=>{statusEl.textContent='Bağlantı kesildi. Sayfayı yenile.'};ws.onerror=()=>{statusEl.textContent='Sunucu bağlantı hatası.'};
}
document.getElementById('play').onclick=()=>{if(!ws||ws.readyState>=2)connect();else statusEl.textContent='Bağlanılıyor…'};
document.getElementById('respawn').onclick=()=>{if(ws?.readyState===1)ws.send(JSON.stringify({type:'respawn'}))};
document.getElementById('hud').addEventListener('click',e=>{if(e.target.id==='immortalToggle'&&isAdmin&&ws?.readyState===1)ws.send(JSON.stringify({type:'toggleImmortal'}))});
function updateHud(){if(!me||!state)return;document.getElementById('hud').innerHTML=`<b>${esc(me.name)}</b>${isAdmin?' · YÖNETİCİ':''}<br>Puan: ${Math.floor(me.score||0)}<br>Uzunluk: ${Math.floor(me.length)}<br>Oyuncu: ${state.players.length}/20<br>Yıldız: ${state.star?'HARİTADA +100':'bekleniyor'}<br>Ölümsüzlük: ${state.immortalMode?'AÇIK':'KAPALI'}${isAdmin?'<br><button id="immortalToggle">Ölümsüzlüğü '+(state.immortalMode?'Kapat':'Aç')+'</button>':''}`;
 const top=[...state.players].sort((a,b)=>(b.score||0)-(a.score||0)).slice(0,10);document.getElementById('leader').innerHTML='<b>🏆 Sıralama</b><br>'+top.map((p,i)=>`${i+1}. ${esc(p.name)} — ${Math.floor(p.score||0)}`).join('<br>')}
function sendInput(){if(ws?.readyState!==1||!me||!me.alive)return;const dx=mouse.x-w/2,dy=mouse.y-h/2;ws.send(JSON.stringify({type:'input',angle:Math.atan2(dy,dx),boost}))}
addEventListener('mousemove',e=>{mouse={x:e.clientX,y:e.clientY};sendInput()});
addEventListener('pointermove',e=>{if(e.pointerType!=='mouse'){mouse={x:e.clientX,y:e.clientY};sendInput()}},{passive:true});
addEventListener('mousedown',e=>{if(e.button===0){boost=true;sendInput()}});
addEventListener('mouseup',()=>{boost=false;sendInput()});addEventListener('blur',()=>boost=false);
addEventListener('keydown',e=>{if(e.code==='Space'){boost=true;sendInput();e.preventDefault()}});addEventListener('keyup',e=>{if(e.code==='Space'){boost=false;sendInput()}});
canvas.addEventListener('touchstart',e=>{if(e.touches[0]){mouse={x:e.touches[0].clientX,y:e.touches[0].clientY};sendInput()}},{passive:true});

canvas.addEventListener('touchend',()=>boost=false);
function smoothPlayers(dt){if(!state)return;const blend=1-Math.exp(-dt*(p.id===id?115:72));for(const p of state.players){let s=smooth.get(p.id);if(!s){s={x:p.x,y:p.y,angle:p.angle,segments:p.segments.map(q=>({x:q.x,y:q.y}))};smooth.set(p.id,s)}
 s.x+=(p.x-s.x)*blend;s.y+=(p.y-s.y)*blend;let da=p.angle-s.angle;while(da>Math.PI)da-=TAU;while(da< -Math.PI)da+=TAU;s.angle+=da*blend;
 s.segments=p.segments.map((q,i)=>{const old=s.segments[i]||s.segments[s.segments.length-1]||q;return{x:old.x+(q.x-old.x)*blend,y:old.y+(q.y-old.y)*blend}})}
 for(const k of smooth.keys())if(!state.players.some(p=>p.id===k))smooth.delete(k)}
function roundedArenaPath(x,y,size,r){ctx.beginPath();ctx.roundRect(x,y,size,size,r)}
let hexPattern=null;
function getHexPattern(){
 if(hexPattern)return hexPattern;
 const tile=document.createElement('canvas');tile.width=96;tile.height=84;
 const t=tile.getContext('2d');
 for(const [x,y] of [[24,21],[72,63]]){
  t.beginPath();for(let k=0;k<6;k++){const a=(k*60-30)*Math.PI/180,px=x+Math.cos(a)*21,py=y+Math.sin(a)*21;if(!k)t.moveTo(px,py);else t.lineTo(px,py)}t.closePath();
  t.fillStyle='#1d2c3c';t.fill();t.lineWidth=4;t.strokeStyle='#09131f';t.stroke();
  t.lineWidth=1.2;t.strokeStyle='#3a4b5d';t.stroke();
 }
 hexPattern=ctx.createPattern(tile,'repeat');return hexPattern;
}
function drawBackground(){
 ctx.fillStyle='#101923';ctx.fillRect(0,0,w,h);
 const pattern=getHexPattern();ctx.save();
 const ox=((w/2-cam.x*cam.zoom)%96+96)%96,oy=((h/2-cam.y*cam.zoom)%84+84)%84;
 ctx.translate(ox,oy);ctx.fillStyle=pattern;ctx.fillRect(-ox,-oy,w+96,h+84);ctx.restore();
 const g=ctx.createRadialGradient(w/2,h/2,Math.min(w,h)*.2,w/2,h/2,Math.max(w,h)*.8);
 g.addColorStop(0,'#0000');g.addColorStop(1,'#02070db0');ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
}
function drawFood(f,now){const x=f.x,y=f.y,r=Math.max(2.2,(f.r||4)*.95),col=f.color||'#ffcc66',pulse=.82+.18*(.5+.5*Math.sin(now*.004+f.x*.03));ctx.save();ctx.globalAlpha=.88+.12*pulse;ctx.shadowColor=col;ctx.shadowBlur=17+10*pulse;ctx.fillStyle=col;ctx.beginPath();ctx.arc(x,y,r*(1+.12*Math.sin(now*.004+f.x)),0,TAU);ctx.fill();ctx.shadowBlur=5;ctx.fillStyle='#ffffffcc';ctx.beginPath();ctx.arc(x-r*.28,y-r*.3,Math.max(.8,r*.3),0,TAU);ctx.fill();ctx.restore()}
function drawStar(s,now){
 if(!s)return;const pulse=1+.16*Math.sin(now*.006),r=23*pulse;
 ctx.save();ctx.translate(s.x,s.y);ctx.rotate(now*.0008);ctx.shadowColor='#ffe36a';ctx.shadowBlur=34;
 const points=5;ctx.beginPath();
 for(let i=0;i<points*2;i++){const a=-Math.PI/2+i*Math.PI/points,rr=i%2===0?r:r*.43;const x=Math.cos(a)*rr,y=Math.sin(a)*rr;if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y)}
 ctx.closePath();const gr=ctx.createRadialGradient(-4,-5,1,0,0,r);gr.addColorStop(0,'#fffde0');gr.addColorStop(.35,'#ffe36a');gr.addColorStop(1,'#f59e0b');ctx.fillStyle=gr;ctx.fill();ctx.lineWidth=2;ctx.strokeStyle='#fff4b0';ctx.stroke();ctx.restore();
 ctx.save();ctx.font='bold 12px Arial';ctx.textAlign='center';ctx.lineWidth=3;ctx.strokeStyle='#251b05';ctx.strokeText('+100',s.x,s.y-24);ctx.fillStyle='#fff4b0';ctx.fillText('+100',s.x,s.y-24);ctx.restore();
}
function drawSnake(p,sm){
 if(!p.alive)return;
 const col=colors[p.skin]||colors.emerald,pts=sm.segments;
 if(!pts||pts.length<2)return;
 const radius=10.5;
 // Build a smooth quadratic curve through the server's body samples.
 function bodyPath(){
  ctx.beginPath();ctx.moveTo(sm.x,sm.y);
  let prev={x:sm.x,y:sm.y};
  for(let i=0;i<pts.length-1;i++){
   const a=pts[i],b=pts[i+1];
   const mx=(a.x+b.x)*.5,my=(a.y+b.y)*.5;
   ctx.quadraticCurveTo(a.x,a.y,mx,my);
  }
  const last=pts[pts.length-1];ctx.lineTo(last.x,last.y);
 }
 ctx.save();ctx.lineCap='round';ctx.lineJoin='round';
 bodyPath();ctx.strokeStyle='#050b13';ctx.lineWidth=radius*2+5;ctx.stroke();
 bodyPath();ctx.strokeStyle=col;ctx.lineWidth=radius*2;ctx.stroke();
 // Animated, softly rounded bands replace the disconnected bead-like circles.
 ctx.save();ctx.lineDashCap='round';ctx.lineDashOffset=-(performance.now()*.045);
 bodyPath();ctx.strokeStyle='rgba(255,255,255,.42)';ctx.lineWidth=radius*1.08;
 ctx.setLineDash([radius*1.0,radius*1.35]);ctx.stroke();
 ctx.restore();
 // Thin top highlight gives the body a glossy, raised surface.
 bodyPath();ctx.strokeStyle='rgba(255,255,255,.20)';ctx.lineWidth=2.2;ctx.stroke();
 // Head follows the current smoothed heading.
 ctx.translate(sm.x,sm.y);ctx.rotate(sm.angle);
 ctx.shadowColor=col;ctx.shadowBlur=13;
 const grad=ctx.createLinearGradient(-13,-13,15,12);
 grad.addColorStop(0,'#ffffff');grad.addColorStop(.18,'#eafff8');grad.addColorStop(.42,col);grad.addColorStop(1,col);
 ctx.fillStyle=grad;ctx.beginPath();ctx.ellipse(0,0,14.5,11.8,0,0,TAU);ctx.fill();ctx.shadowBlur=0;
 for(const side of [-1,1]){
  ctx.fillStyle='#fff';ctx.beginPath();ctx.ellipse(7.7,side*6.1,4.5,5.1,0,0,TAU);ctx.fill();
  ctx.fillStyle='#111923';ctx.beginPath();ctx.arc(9.1,side*6.1+1,2.25,0,TAU);ctx.fill();
  ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(9.7,side*6.1-.2,.75,0,TAU);ctx.fill();
 }
 ctx.restore();
 ctx.save();ctx.font='bold 13px Arial';ctx.textAlign='center';ctx.lineWidth=3.5;ctx.strokeStyle='#101820';
 ctx.strokeText(p.name||'Oyuncu',sm.x,sm.y-21);ctx.fillStyle='#f2f5f8';ctx.fillText(p.name||'Oyuncu',sm.x,sm.y-21);ctx.restore();
}
function drawArenaBorder(){
 const r=(state&&state.arenaRadius)||1465;ctx.save();
 ctx.beginPath();ctx.arc(WORLD/2,WORLD/2,r,0,TAU);ctx.strokeStyle='#050b13';ctx.lineWidth=30;ctx.stroke();
 ctx.beginPath();ctx.arc(WORLD/2,WORLD/2,r-2,0,TAU);ctx.strokeStyle='#91a9bc';ctx.lineWidth=4;ctx.stroke();
 ctx.restore();
}
function radarDraw(){if(!state||!me)return;rctx.clearRect(0,0,132,132);rctx.fillStyle='#07111d';rctx.beginPath();rctx.arc(66,66,65,0,TAU);rctx.fill();rctx.save();rctx.beginPath();rctx.arc(66,66,64,0,TAU);rctx.clip();for(const p of state.players){if(!p.alive)continue;rctx.fillStyle=colors[p.skin]||colors.emerald;rctx.beginPath();rctx.arc(p.x/WORLD*128+2,p.y/WORLD*128+2,2.5,0,TAU);rctx.fill()}rctx.restore();rctx.strokeStyle='#9aabba';rctx.beginPath();rctx.arc(66,66,64,0,TAU);rctx.stroke()}
let prev=performance.now();
function frame(now){requestAnimationFrame(frame);const dt=Math.min(.05,(now-prev)/1000);prev=now;if(now-lastInput>16){sendInput();lastInput=now}if(!state){ctx.fillStyle='#111d2b';ctx.fillRect(0,0,w,h);return}
 smoothPlayers(dt);me=state.players.find(p=>p.id===id)||me;const target=me&&smooth.get(me.id);if(target){const follow=1-Math.exp(-dt*52);cam.x+=(target.x-cam.x)*follow;cam.y+=(target.y-cam.y)*follow;const desired=Math.max(.62,Math.min(.98,.98-Math.max(0,(me.length-25))*.0011));cam.zoom+=(desired-cam.zoom)*(1-Math.exp(-dt*5))}
 ctx.setTransform(dpr,0,0,dpr,0,0);drawBackground();ctx.save();ctx.translate(w/2-cam.x*cam.zoom,h/2-cam.y*cam.zoom);ctx.scale(cam.zoom,cam.zoom);
 ctx.beginPath();ctx.arc(WORLD/2,WORLD/2,(state.arenaRadius||1465),0,TAU);ctx.clip();
 drawArenaBorder();
 const view={l:cam.x-w/(2*cam.zoom)-80,r:cam.x+w/(2*cam.zoom)+80,t:cam.y-h/(2*cam.zoom)-80,b:cam.y+h/(2*cam.zoom)+80};
 for(const f of state.food){if(f.x>view.l&&f.x<view.r&&f.y>view.t&&f.y<view.b)drawFood(f,now)}
 if(state.star)drawStar(state.star,now);
 for(const p of state.players){const sm=smooth.get(p.id);if(sm)drawSnake(p,sm)}
 ctx.restore();
 const screenX=w/2+(WORLD/2-cam.x)*cam.zoom,screenY=h/2+(WORLD/2-cam.y)*cam.zoom,screenR=(state.arenaRadius||1465)*cam.zoom;
 ctx.save();ctx.fillStyle='#050a11';ctx.beginPath();ctx.rect(0,0,w,h);ctx.arc(screenX,screenY,screenR,0,TAU,true);ctx.fill('evenodd');ctx.restore();
 radarDraw()}
requestAnimationFrame(frame);
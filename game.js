'use strict';
const canvas=document.getElementById('game'),ctx=canvas.getContext('2d',{alpha:false});
const radar=document.getElementById('radar'),rctx=radar.getContext('2d'),statusEl=document.getElementById('status');
const TAU=Math.PI*2,WORLD=3000;
const colors={emerald:'#17c995',ruby:'#e83d70',ocean:'#167ee8',sunset:'#f05a28',violet:'#783de0',gold:'#d99b16',ice:'#49c6df',neon:'#85c91c'};
const skinHighlights={emerald:'#8affd9',ruby:'#ffb0bc',ocean:'#9ad8ff',sunset:'#ffd0a5',violet:'#d4b2ff',gold:'#fff0a6',ice:'#e0ffff',neon:'#e3ff9a'};
const foodGlow=new Map();
let ws=null,id=null,state=null,me=null,isAdmin=false,boost=false,mouse={x:innerWidth/2,y:innerHeight/2},lastInput=0,lastHud=0;
let dpr=1,w=innerWidth,h=innerHeight,cam={x:1500,y:1500,zoom:1.12},smooth=new Map(),foodCache=new Map();
function resize(){dpr=Math.min(devicePixelRatio||1,2);w=innerWidth;h=innerHeight;canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);canvas.style.width=w+'px';canvas.style.height=h+'px';ctx.setTransform(dpr,0,0,dpr,0,0)}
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
function updateHud(){if(!me||!state)return;document.getElementById('hud').innerHTML=`<b>${esc(me.name)}</b>${isAdmin?' · YÖNETİCİ':''}<br>Uzunluk: ${Math.floor(me.length)}<br>Oyuncu: ${state.players.length}/20<br>Ölümsüzlük: ${state.immortalMode?'AÇIK':'KAPALI'}${isAdmin?'<br><button id="immortalToggle">Ölümsüzlüğü '+(state.immortalMode?'Kapat':'Aç')+'</button>':''}`;
 const top=[...state.players].sort((a,b)=>b.length-a.length).slice(0,10);document.getElementById('leader').innerHTML='<b>🏆 Sıralama</b><br>'+top.map((p,i)=>`${i+1}. ${esc(p.name)} — ${Math.floor(p.length)}`).join('<br>')}
function sendInput(){if(ws?.readyState!==1||!me||!me.alive)return;const dx=mouse.x-w/2,dy=mouse.y-h/2;ws.send(JSON.stringify({type:'input',angle:Math.atan2(dy,dx),boost}))}
addEventListener('mousemove',e=>mouse={x:e.clientX,y:e.clientY});
addEventListener('mousedown',e=>{if(e.button===0)boost=true});addEventListener('mouseup',()=>boost=false);addEventListener('blur',()=>boost=false);
addEventListener('keydown',e=>{if(e.code==='Space'){boost=true;e.preventDefault()}});addEventListener('keyup',e=>{if(e.code==='Space')boost=false});
canvas.addEventListener('touchstart',e=>{if(e.touches[0])mouse={x:e.touches[0].clientX,y:e.touches[0].clientY}},{passive:true});
canvas.addEventListener('touchmove',e=>{if(e.touches[0])mouse={x:e.touches[0].clientX,y:e.touches[0].clientY}},{passive:true});
canvas.addEventListener('touchend',()=>boost=false);
function smoothPlayers(dt){if(!state)return;const blend=1-Math.pow(.001,dt*60);for(const p of state.players){let s=smooth.get(p.id);if(!s){s={x:p.x,y:p.y,angle:p.angle,segments:p.segments.map(q=>({x:q.x,y:q.y}))};smooth.set(p.id,s)}
 s.x+=(p.x-s.x)*blend;s.y+=(p.y-s.y)*blend;let da=p.angle-s.angle;while(da>Math.PI)da-=TAU;while(da< -Math.PI)da+=TAU;s.angle+=da*blend;
 s.segments=p.segments.map((q,i)=>{const old=s.segments[i]||q;return{x:old.x+(q.x-old.x)*blend,y:old.y+(q.y-old.y)*blend}})}
 for(const k of smooth.keys())if(!state.players.some(p=>p.id===k))smooth.delete(k)}
function roundedArenaPath(x,y,size,r){ctx.beginPath();ctx.roundRect(x,y,size,size,r)}
function drawBackground(){
 ctx.fillStyle='#101923';ctx.fillRect(0,0,w,h);
 const step=62,hex=25.5,offsetX=((w/2-cam.x*cam.zoom)%step+step)%step,offsetY=((h/2-cam.y*cam.zoom)%step+step)%step;
 for(let row=-2;row<h/step+3;row++)for(let col=-2;col<w/step+3;col++){
  const x=offsetX+col*step+(row&1)*step/2,y=offsetY+row*step;
  ctx.beginPath();for(let k=0;k<6;k++){const a=(k*60-30)*Math.PI/180,px=x+Math.cos(a)*hex,py=y+Math.sin(a)*hex;if(!k)ctx.moveTo(px,py);else ctx.lineTo(px,py)}ctx.closePath();
  const shade=((row*17+col*13)%7+7)%7;
  ctx.fillStyle=shade===0?'#1c2b3a':'#192735';ctx.fill();
  ctx.lineWidth=5;ctx.strokeStyle='#0a121c';ctx.stroke();
  ctx.lineWidth=1.2;ctx.strokeStyle='#344657';ctx.stroke();
  ctx.beginPath();for(let k=0;k<6;k++){const a=(k*60-30)*Math.PI/180,px=x+Math.cos(a)*(hex-4),py=y+Math.sin(a)*(hex-4);if(!k)ctx.moveTo(px,py);else ctx.lineTo(px,py)}ctx.closePath();ctx.strokeStyle='#223444';ctx.lineWidth=1;ctx.stroke();
 }
 const g=ctx.createRadialGradient(w/2,h/2,Math.min(w,h)*.12,w/2,h/2,Math.max(w,h)*.78);g.addColorStop(0,'#0000');g.addColorStop(1,'#02060dbb');ctx.fillStyle=g;ctx.fillRect(0,0,w,h)
}
function drawFood(f,now){
 const x=f.x,y=f.y,r=Math.max(2.2,(f.r||4)*.92),col=f.color||'#ffcc66';
 ctx.save();const pulse=1+.12*Math.sin(now*.004+f.x*.07+f.y*.03);
 ctx.shadowColor=col;ctx.shadowBlur=13;ctx.fillStyle=col;ctx.beginPath();ctx.arc(x,y,r*pulse,0,TAU);ctx.fill();
 ctx.shadowBlur=0;const grad=ctx.createRadialGradient(x-r*.35,y-r*.4,.3,x,y,r*1.1);grad.addColorStop(0,'#ffffff');grad.addColorStop(.28,col);grad.addColorStop(1,col);
 ctx.fillStyle=grad;ctx.beginPath();ctx.arc(x,y,r*.78*pulse,0,TAU);ctx.fill();
 ctx.fillStyle='#ffffffbb';ctx.beginPath();ctx.arc(x-r*.28,y-r*.32,Math.max(.8,r*.22),0,TAU);ctx.fill();ctx.restore()
}
function drawSnake(p,sm){
 if(!p.alive)return;const col=colors[p.skin]||colors.emerald,hi=skinHighlights[p.skin]||'#ffffff',pts=sm.segments;if(!pts.length)return;
 const radius=10.8, count=pts.length;
 ctx.save();ctx.lineCap='round';ctx.lineJoin='round';
 // Dark continuous silhouette under individually shaded, rounded body beads
 ctx.beginPath();ctx.moveTo(sm.x,sm.y);for(let i=0;i<count;i+=1)ctx.lineTo(pts[i].x,pts[i].y);
 ctx.strokeStyle='#050b12';ctx.lineWidth=radius*2+5;ctx.stroke();
 ctx.strokeStyle=col;ctx.lineWidth=radius*2;ctx.stroke();
 for(let i=count-1;i>=0;i-=1){
  const q=pts[i],fade=1-i/Math.max(1,count),r=radius*(.9+.1*fade),stripe=(Math.floor(i/3)%2)===0;
  ctx.fillStyle=stripe?hi:col;ctx.beginPath();ctx.arc(q.x,q.y,r,0,TAU);ctx.fill();
  ctx.fillStyle='#07111b55';ctx.beginPath();ctx.arc(q.x+r*.22,q.y+r*.24,r*.78,0,TAU);ctx.fill();
  ctx.fillStyle='#ffffff55';ctx.beginPath();ctx.ellipse(q.x-r*.28,q.y-r*.38,r*.48,r*.28,-.45,0,TAU);ctx.fill();
 }
 // Glossy head and forward-facing eyes
 ctx.translate(sm.x,sm.y);ctx.rotate(sm.angle);ctx.shadowColor=col;ctx.shadowBlur=14;
 const grad=ctx.createLinearGradient(-12,-12,14,12);grad.addColorStop(0,'#ffffff');grad.addColorStop(.24,hi);grad.addColorStop(.7,col);grad.addColorStop(1,col);
 ctx.fillStyle=grad;ctx.beginPath();ctx.ellipse(0,0,14.2,11.8,0,0,TAU);ctx.fill();ctx.shadowBlur=0;
 for(const side of [-1,1]){
  ctx.fillStyle='#f9fcff';ctx.beginPath();ctx.ellipse(7.5,side*6.3,4.5,5.1,0,0,TAU);ctx.fill();
  ctx.fillStyle='#101923';ctx.beginPath();ctx.arc(9.1,side*6.3+1,2.35,0,TAU);ctx.fill();
  ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(9.7,side*6.3+.2,.8,0,TAU);ctx.fill()
 }
 ctx.restore();
 ctx.save();ctx.font='bold 13px Arial';ctx.textAlign='center';ctx.lineWidth=3.5;ctx.strokeStyle='#101820';ctx.strokeText(p.name||'Oyuncu',sm.x,sm.y-21);ctx.fillStyle='#f2f5f8';ctx.fillText(p.name||'Oyuncu',sm.x,sm.y-21);ctx.restore()
}
function drawArenaBorder(){const pad=0;ctx.save();ctx.strokeStyle='#101a25';ctx.lineWidth=22;ctx.beginPath();ctx.roundRect(pad,pad,WORLD,WORLD,235);ctx.stroke();ctx.strokeStyle='#61758a';ctx.lineWidth=4;ctx.beginPath();ctx.roundRect(8,8,WORLD-16,WORLD-16,225);ctx.stroke();ctx.restore()}
function radarDraw(){if(!state||!me)return;rctx.clearRect(0,0,132,132);rctx.fillStyle='#07111d';rctx.beginPath();rctx.arc(66,66,65,0,TAU);rctx.fill();rctx.save();rctx.beginPath();rctx.arc(66,66,64,0,TAU);rctx.clip();for(const p of state.players){if(!p.alive)continue;rctx.fillStyle=colors[p.skin]||colors.emerald;rctx.beginPath();rctx.arc(p.x/WORLD*128+2,p.y/WORLD*128+2,2.5,0,TAU);rctx.fill()}rctx.restore();rctx.strokeStyle='#9aabba';rctx.beginPath();rctx.arc(66,66,64,0,TAU);rctx.stroke()}
let prev=performance.now();
function frame(now){requestAnimationFrame(frame);const dt=Math.min(.05,(now-prev)/1000);prev=now;if(now-lastInput>45){sendInput();lastInput=now}if(!state){ctx.fillStyle='#111d2b';ctx.fillRect(0,0,w,h);return}
 smoothPlayers(dt);me=state.players.find(p=>p.id===id)||me;const target=me&&smooth.get(me.id);if(target){cam.x+=(target.x-cam.x)*.12;cam.y+=(target.y-cam.y)*.12;const desired=Math.max(.68,Math.min(1.18,1.16-Math.max(0,(me.length-25))*.00125));cam.zoom+=(desired-cam.zoom)*.025}
 ctx.setTransform(dpr,0,0,dpr,0,0);drawBackground();ctx.save();ctx.translate(w/2-cam.x*cam.zoom,h/2-cam.y*cam.zoom);ctx.scale(cam.zoom,cam.zoom);
 // Draw arena border in world coordinates; field outside remains dark
 drawArenaBorder();
 const view={l:cam.x-w/(2*cam.zoom)-60,r:cam.x+w/(2*cam.zoom)+60,t:cam.y-h/(2*cam.zoom)-60,b:cam.y+h/(2*cam.zoom)+60};
 for(const f of state.food){if(f.x>view.l&&f.x<view.r&&f.y>view.t&&f.y<view.b)drawFood(f,now)}
 for(const p of state.players){const sm=smooth.get(p.id);if(sm)drawSnake(p,sm)}
 ctx.restore();radarDraw()}
requestAnimationFrame(frame);

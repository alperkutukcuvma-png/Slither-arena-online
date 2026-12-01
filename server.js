const express = require("express");
const http = require("http");
const { WebSocketServer } = require("ws");
const crypto = require("crypto");

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server });
app.use(express.static("public"));

const PORT = process.env.PORT || 3000;
const MAX_PLAYERS = 20;
const ADMIN_KEY = process.env.ADMIN_KEY || "";
const WORLD = 3000;
const TICK = 50; // authoritative simulation at 20 Hz; client interpolates between snapshots
const players = new Map();
const food = [];
const SKINS = {
  emerald:"#35d0a0", ruby:"#f06c9b", ocean:"#45a6ff",
  sunset:"#ff9b54", violet:"#a78bfa", gold:"#f7c85b",
  ice:"#8de5ef", neon:"#b7f34a"
};
let immortalMode = false; // optional room-wide setting, host/admin can toggle via UI

for (let i = 0; i < 900; i++) {
  food.push({ id: crypto.randomUUID(), x: Math.random()*WORLD, y: Math.random()*WORLD, r: 3 + Math.random()*3 });
}
const rand = n => Math.random()*n;
const clamp = (v,a,b) => Math.max(a,Math.min(b,v));
const send = (ws, data) => { if (ws.readyState === 1) ws.send(JSON.stringify(data)); };

function spawn(p, keepLength = true) {
  const old = keepLength ? Math.max(10, p.length || 10) : 10;
  p.x = 120 + rand(WORLD-240); p.y = 120 + rand(WORLD-240);
  p.angle = rand(Math.PI*2);
  p.length = old;
  p.segments = [];
  const count = Math.max(10, Math.min(220, Math.round(old/3)));
  for (let i=0;i<count;i++) p.segments.push({x:p.x-Math.cos(p.angle)*i*3, y:p.y-Math.sin(p.angle)*i*3});
  p.alive = true;
  p.invulnerableUntil = Date.now() + 1600;
}
function snapshot() {
  return {
    type:"state", world:WORLD, immortalMode,
    players:[...players.values()].map(p=>({
      id:p.id,name:p.name,x:p.x,y:p.y,angle:p.angle,length:p.length,skin:p.skin,
      alive:p.alive,segments:p.segments,invulnerable:p.invulnerableUntil>Date.now(),isAdmin:!!p.isAdmin
    })),
    food
  };
}
wss.on("connection", ws => {
  if (players.size >= MAX_PLAYERS) { send(ws,{type:"error",message:"Oda dolu (20/20)."}); ws.close(); return; }
  const id = crypto.randomUUID();
  const p = { id, ws, name:"Oyuncu", x:0,y:0,angle:0,length:10,segments:[],alive:true,lastInput:Date.now(),targetAngle:0,boost:false,invulnerableUntil:0,skin:SKINS.emerald };
  spawn(p,false); players.set(id,p);
  send(ws,{type:"welcome",id,maxPlayers:MAX_PLAYERS});
  ws.on("message", raw => {
    let m; try { m=JSON.parse(raw); } catch { return; }
    if (m.type==="join") {
      p.name=String(m.name||"Oyuncu").slice(0,16).replace(/[<>]/g,"");
      p.skin=Object.prototype.hasOwnProperty.call(SKINS,m.skin)?SKINS[m.skin]:SKINS.emerald;
      const supplied=Buffer.from(typeof m.adminKey==="string"?m.adminKey:"");
      const expected=Buffer.from(ADMIN_KEY);
      p.isAdmin=!!ADMIN_KEY && supplied.length===expected.length && crypto.timingSafeEqual(supplied,expected);
      send(ws,{type:"role",isAdmin:p.isAdmin});
    }
    if (m.type==="input") {
      if (Number.isFinite(m.angle)) p.targetAngle=m.angle;
      p.boost=!!m.boost;
    }
    if (m.type==="respawn" && !p.alive) spawn(p,true);
    if (m.type==="toggleImmortal" && p.isAdmin) {
      immortalMode=!immortalMode;
      for (const client of players.values()) send(client.ws,{type:"notice",message:`Ölümsüzlük ${immortalMode?"açıldı":"kapatıldı"}.`});
    }
  });
  ws.on("close",()=>players.delete(id));
});

setInterval(()=>{
  const now=Date.now();
  for (const p of players.values()) {
    if (!p.alive) continue;
    let d=p.targetAngle-p.angle;
    while(d>Math.PI)d-=Math.PI*2;
    while(d< -Math.PI)d+=Math.PI*2;
    p.angle += clamp(d,-0.12,0.12);
    const speed=p.boost?4.2:2.65;
    const nextX=p.x+Math.cos(p.angle)*speed;
    const nextY=p.y+Math.sin(p.angle)*speed;
    const wallRadius=9;
    if(nextX<wallRadius || nextY<wallRadius || nextX>WORLD-wallRadius || nextY>WORLD-wallRadius) {
      if(!immortalMode && now>p.invulnerableUntil) { p.alive=false; continue; }
      p.x=clamp(nextX,wallRadius,WORLD-wallRadius);
      p.y=clamp(nextY,wallRadius,WORLD-wallRadius);
    } else { p.x=nextX; p.y=nextY; }
    p.segments.unshift({x:p.x,y:p.y});
    const wanted=Math.max(10,Math.min(220,Math.round(p.length/3)));
    while(p.segments.length>wanted)p.segments.pop();
    if(p.boost && p.length>12 && Math.random()<0.12)p.length-=0.05;
    for(let i=food.length-1;i>=0;i--){
      const f=food[i], dx=p.x-f.x,dy=p.y-f.y;
      if(dx*dx+dy*dy<100){p.length+=1;food.splice(i,1);food.push({id:crypto.randomUUID(),x:rand(WORLD),y:rand(WORLD),r:3+rand(3)});}
    }
    if(!immortalMode && now>p.invulnerableUntil){
      // Self-collision: skip the neck near the head.
      for(let i=12;i<p.segments.length;i+=3){
        const s=p.segments[i],dx=p.x-s.x,dy=p.y-s.y;
        if(dx*dx+dy*dy<64){p.alive=false;break;}
      }
      if(!p.alive) continue;
      for(const q of players.values()){
        if(q.id===p.id||!q.alive)continue;
        for(let i=5;i<q.segments.length;i+=3){
          const s=q.segments[i],dx=p.x-s.x,dy=p.y-s.y;
          if(dx*dx+dy*dy<100){p.alive=false;break;}
        }
        if(!p.alive)break;
      }
    }
  }
  const state=JSON.stringify(snapshot());
  for(const p of players.values()) if(p.ws.readyState===1)p.ws.send(state);
},TICK);

app.get("/health",(req,res)=>res.json({ok:true,players:players.size,maxPlayers:MAX_PLAYERS}));
server.listen(PORT,()=>console.log(`Slither Arena listening on ${PORT}`));

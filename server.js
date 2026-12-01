const express = require("express");
const http = require("http");
const { WebSocketServer } = require("ws");
const crypto = require("crypto");

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server, maxPayload: 2048 });
app.use(express.static("public"));

const PORT = process.env.PORT || 3000;
const MAX_PLAYERS = 20;
const ADMIN_KEY = process.env.ADMIN_KEY || "";
const WORLD = 3000;
const ARENA_RADIUS = WORLD/2 - 35;
const TICK = 10; // 100 Hz authoritative simulation (10 ms fixed step)
const STATE_SEND_EVERY = 2; // send snapshots at 50 Hz to limit network traffic
const players = new Map();
const food = [];
const SKINS = {
  emerald:"#17c995", ruby:"#e83d70", ocean:"#167ee8", sunset:"#f05a28",
  violet:"#783de0", gold:"#d99b16", ice:"#49c6df", neon:"#85c91c"
};
let immortalMode = false;

const rand = n => Math.random() * n;
const clamp = (v,a,b) => Math.max(a,Math.min(b,v));
const send = (ws,data) => { if(ws.readyState===1) ws.send(JSON.stringify(data)); };
const FOOD_COLORS = ["#ff5267","#ffb35c","#ffe66d","#65e6a5","#57d8ff","#9b8cff","#f58cff","#f5f7ff"];
function randomArenaPoint(){
 const a=rand(Math.PI*2),rad=Math.sqrt(rand(1))*ARENA_RADIUS;
 return {x:WORLD/2+Math.cos(a)*rad,y:WORLD/2+Math.sin(a)*rad};
}
const newFood = (x=null,y=null,r=2.4+rand(3.8),color=null) => {
 if(x===null||y===null){const q=randomArenaPoint();x=q.x;y=q.y}
 const value=Math.max(1,Math.round(r*r/5));
 return {id:crypto.randomUUID(),x,y,r,color:color||FOOD_COLORS[Math.floor(rand(FOOD_COLORS.length))],value};
};
for(let i=0;i<1150;i++)food.push(newFood());
let star=null,nextStarAt=Date.now()+5000+rand(3000);
function spawnStar(now){
 const active=[...players.values()].filter(p=>p.alive);
 let q=randomArenaPoint();
 if(active.length){
  const target=active[Math.floor(rand(active.length))];
  for(let attempt=0;attempt<30;attempt++){
   const a=rand(Math.PI*2),distance=260+rand(260);
   const x=target.x+Math.cos(a)*distance,y=target.y+Math.sin(a)*distance;
   if(insideArena(x,y,55)){q={x,y};break;}
  }
 }
 star={id:crypto.randomUUID(),x:q.x,y:q.y,value:100,spawnedAt:now,expiresAt:now+35000};
}

function insideArena(x,y,pad=0){
 const r=ARENA_RADIUS-pad,dx=x-WORLD/2,dy=y-WORLD/2;
 return dx*dx+dy*dy<=r*r;
}
function spawn(p,keepLength=true) {
  const old=keepLength?Math.max(10,p.length||10):10;
  let x,y,tries=0;
  do{x=180+rand(WORLD-360);y=180+rand(WORLD-360);tries++}
  while(!insideArena(x,y,35)&&tries<100);
  p.x=x;p.y=y;p.angle=rand(Math.PI*2);p.length=old;p.segments=[];
  const count=Math.max(22,Math.min(400,Math.round(old/2.5)));
  for(let i=0;i<count;i++)p.segments.push({x:p.x-Math.cos(p.angle)*i*3,y:p.y-Math.sin(p.angle)*i*3});
  p.alive=true;p.droppedLoot=false;p.boost=false;p.lastDrop=0;p.invulnerableUntil=Date.now()+1600;
}
function dropSnakeLoot(p){
 if(p.droppedLoot)return;
 p.droppedLoot=true;
 const body=p.segments||[];
 const pieces=Math.max(8,Math.min(90,Math.ceil(body.length/4)));
 const totalValue=Math.max(Math.floor(p.score||0),Math.floor((p.length||10)*2));
 const perValue=Math.max(1,Math.floor(totalValue/pieces));
 for(let i=0;i<body.length;i+=Math.max(1,Math.floor(body.length/pieces))){
  const q=body[i];
  const radius=5.5+Math.min(5,(p.length||10)/100)+rand(2.5);
  food.push({id:crypto.randomUUID(),x:q.x+(rand(1)-.5)*8,y:q.y+(rand(1)-.5)*8,r:radius,
   color:FOOD_COLORS[Math.floor(rand(FOOD_COLORS.length))],value:perValue+Math.floor(rand(3)),dropped:true});
 }
}
function killPlayer(p){
 if(!p.alive)return;
 p.alive=false;
 dropSnakeLoot(p);
}
function snapshot(){
 return {type:"state",world:WORLD,arenaRadius:ARENA_RADIUS,star,immortalMode,
  players:[...players.values()].map(p=>({
   id:p.id,name:p.name,x:p.x,y:p.y,angle:p.angle,length:p.length,score:p.score||0,skin:p.skin,
   alive:p.alive,segments:p.segments,invulnerable:p.invulnerableUntil>Date.now(),isAdmin:!!p.isAdmin
  })),food};
}
wss.on("connection",ws=>{
 if(players.size>=MAX_PLAYERS){send(ws,{type:"error",message:"Oda dolu (20/20)."});ws.close();return;}
 const id=crypto.randomUUID();
 const p={id,ws,name:"Oyuncu",x:0,y:0,angle:0,length:10,segments:[],alive:true,score:0,
  lastInput:Date.now(),targetAngle:0,boost:false,invulnerableUntil:0,skin:"emerald",isAdmin:false,lastDrop:0};
 spawn(p,false);players.set(id,p);send(ws,{type:"welcome",id,maxPlayers:MAX_PLAYERS});
 ws.on("message",raw=>{
  let m;try{m=JSON.parse(raw)}catch{return}
  if(!m||typeof m.type!=="string")return;
  if(m.type==="join"){
   p.name=String(m.name||"Oyuncu").slice(0,16).replace(/[<>]/g,"");
   p.skin=Object.prototype.hasOwnProperty.call(SKINS,m.skin)?m.skin:"emerald";
   const supplied=Buffer.from(typeof m.adminKey==="string"?m.adminKey:"");
   const expected=Buffer.from(ADMIN_KEY);
   p.isAdmin=!!ADMIN_KEY&&supplied.length===expected.length&&crypto.timingSafeEqual(supplied,expected);
   send(ws,{type:"role",isAdmin:p.isAdmin});
  } else if(m.type==="input"){
   if(Number.isFinite(m.angle))p.targetAngle=m.angle;
   p.boost=!!m.boost;
   p.lastInput=Date.now();
  } else if(m.type==="respawn"&&!p.alive){spawn(p,true)}
  else if(m.type==="toggleImmortal"&&p.isAdmin){
   immortalMode=!immortalMode;
   for(const client of players.values())send(client.ws,{type:"notice",message:`Ölümsüzlük ${immortalMode?"açıldı":"kapatıldı"}.`});
  }
 });
 ws.on("close",()=>players.delete(id));
 ws.on("error",()=>players.delete(id));
});

let simulationTick=0;
setInterval(()=>{
 simulationTick++;
 const now=Date.now();
 for(const p of players.values()){
  if(!p.alive)continue;
  let d=p.targetAngle-p.angle;
  while(d>Math.PI)d-=Math.PI*2;
  while(d< -Math.PI)d+=Math.PI*2;
  p.angle+=clamp(d,-0.0414,0.0414);
  const speed=p.boost?1.674:0.99;
  const nextX=p.x+Math.cos(p.angle)*speed,nextY=p.y+Math.sin(p.angle)*speed;
  if(!insideArena(nextX,nextY,12)){
   if(!immortalMode&&now>p.invulnerableUntil){killPlayer(p);continue;}
   // Admin immortality (and brief spawn protection) keeps the player just inside the curved boundary.
   const dx=nextX-WORLD/2,dy=nextY-WORLD/2,dist=Math.hypot(dx,dy)||1,limit=ARENA_RADIUS-12;
   p.x=WORLD/2+dx/dist*limit;p.y=WORLD/2+dy/dist*limit;
  } else {p.x=nextX;p.y=nextY;}
  p.segments.unshift({x:p.x,y:p.y});
  const wanted=Math.max(88,Math.min(1600,Math.round(p.length/0.625)));
  while(p.segments.length>wanted)p.segments.pop();
  // Boost leaves collectible mass behind the tail and consumes length.
  if(p.boost&&p.length>12&&now-p.lastDrop>95){
   p.lastDrop=now;p.length=Math.max(10,p.length-.42);
   const tail=p.segments[p.segments.length-1]||{x:p.x,y:p.y};
   food.push(newFood(tail.x+(rand(1)-.5)*10,tail.y+(rand(1)-.5)*10,4.2,SKINS[p.skin]));
  }
  for(let i=food.length-1;i>=0;i--){
   const f=food[i],dx=p.x-f.x,dy=p.y-f.y;
   if(dx*dx+dy*dy<(f.r+10)*(f.r+10)){p.length+=f.value*.55;p.score=(p.score||0)+f.value;food.splice(i,1);food.push(newFood());}
  }
  if(!immortalMode&&now>p.invulnerableUntil){
   for(let i=14;i<p.segments.length;i+=3){
    const s=p.segments[i],dx=p.x-s.x,dy=p.y-s.y;
    if(dx*dx+dy*dy<90){killPlayer(p);break;}
   }
   if(!p.alive)continue;
   for(const q of players.values()){
    if(q.id===p.id||!q.alive)continue;
    for(let i=5;i<q.segments.length;i+=3){
     const s=q.segments[i],dx=p.x-s.x,dy=p.y-s.y;
     if(dx*dx+dy*dy<120){killPlayer(p);break;}
    }
    if(!p.alive)break;
   }
  }
 }
 if(star&&now>star.expiresAt)star=null;
 if(star){
  for(const p of players.values()){
   if(!p.alive)continue;const dx=p.x-star.x,dy=p.y-star.y;
   if(dx*dx+dy*dy<34*34){p.score=(p.score||0)+100;p.length+=35;star=null;nextStarAt=now+25000+rand(15000);break;}
  }
 }
 if(!star&&now>=nextStarAt){spawnStar(now);nextStarAt=now+25000+rand(15000);}
 // Keep the room's food count bounded while retaining boost drops.
 while(food.length>1500)food.shift();
 if(simulationTick%STATE_SEND_EVERY===0){
  const state=JSON.stringify(snapshot());
  for(const p of players.values())if(p.ws.readyState===1)p.ws.send(state);
 }
},TICK);

app.get("/health",(req,res)=>res.json({ok:true,players:players.size,maxPlayers:MAX_PLAYERS,immortalMode}));
server.listen(PORT,()=>console.log(`Slither Arena Online listening on ${PORT}`));

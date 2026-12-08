import {bfs,dist,lineOfSight} from './util.js';
import {animalCanSeeGuard} from './vision.js';
import {compromiseUniform} from './uniforms.js';

const scene=actor=>actor.location||actor.scene||'street';
const ready=(g,dance)=>g.time-dance.since>=3-1e-8;
const visible=(g,a,b)=>lineOfSight(a.x,a.y,b.x,b.y,(x,y)=>g.visionBlocked(x,y));

export function stepDances(g){
 for(const p of g.players.values()){
  const dance=p.dance;
  if(!dance)continue;
  if(!p.active||!p.connected||!p.input.b||p.input.e||p.input.sp||
     Math.hypot(p.input.mx||0,p.input.my||0)>.15||p.inVehicle||p.inPlane||
     p.caged||p.capturedT>0||p.under||p.hop||p.slide||p.shell||p.hidden||
     p.inControlRoom||p.digChoice||p.shopping||p.chapterStation!=null||p.arcade||
     p.prisonGame!=null||p.flinch>0||p.hold||p.dragging!=null||dance.scene!==scene(p)){
   p.dance=null;
  }
 }
}

function inDanceView(g,p){
 const [left,top,right,bottom]=g.zoo.interiors?.[scene(p)]?.rect||[0,0,159,127];
 const {width=24,height=18}=p.input.danceView||{};
 const origin=(center,min,max,size)=>size>max-min?(min+max-size)/2:Math.max(min,Math.min(max-size,center-size/2));
 const x=origin(p.x,left,right+1,width),y=origin(p.y,top,bottom+1,height);
 return n=>scene(n)===scene(p)&&n.x>=x&&n.x<=x+width&&n.y>=y&&n.y<=y+height;
}

function crowdSlots(g,p,canWalk){
 const rings=Array.from({length:5},()=>new Set());
 for(let y=Math.floor(p.y)-10;y<=p.y+10;y++)for(let x=Math.floor(p.x)-10;x<=p.x+10;x++){
  const radius=dist(p.x,p.y,x+.5,y+.5);
  if(radius<2.5||radius>=10.5||!canWalk(x,y)||!visible(g,p,{x:x+.5,y:y+.5}))continue;
  rings[Math.floor((radius-1.5)/2)].add(y*g.w+x);
 }
 return rings;
}

function takeSlot(g,n,rings,canWalk){
 const x=Math.floor(n.x),y=Math.floor(n.y);
 for(const ring of rings){
  if(!ring.size)continue;
  const path=bfs(g.w,g.h,x,y,(tx,ty)=>ring.has(ty*g.w+tx)&&canWalk(tx,ty),canWalk,10000);
  if(!path)continue;
  const goal=path.at(-1)||[x,y];
  ring.delete(goal[1]*g.w+goal[0]);
  return {path,goal};
 }
 return null;
}

export function gatherDanceCrowd(g,p,canWalk){
 const dance=p.dance;
 if(!dance||!ready(g,dance)||g.time<(dance.scanAt||0))return;
 dance.scanAt=g.time+.25;
 const inView=inDanceView(g,p);
 const spectators=g.humans.filter(n=>n.danceWatch?.dance===dance&&!n.asleep);
 if(spectators.filter(n=>n.danceWatch.arrived).length>=10)dance.guardsInvited=true;
 const guests=g.humans.filter(n=>inView(n)&&!n.asleep&&(!n.danceWatch||n.danceWatch.dancer.dance!==n.danceWatch.dance)&&
  (dance.retry?.get(n.id)||0)<=g.time);
 const guards=dance.guardsInvited?g.staff.filter(s=>inView(s)&&!s.inCar&&!s.permanentDown&&!(s.downUntil>g.time)&&
  !s.danceWatch&&['patrol','return'].includes(s.state)&&(!p.input.danceView?.hard||animalCanSeeGuard(g,p,s.x,s.y))&&
  (dance.retry?.get(s.id)||0)<=g.time):[];
 if(!guests.length&&!guards.length)return;
 dance.retry??=new Map();
 const rings=crowdSlots(g,p,canWalk);
 for(const n of [...spectators,...g.staff.filter(s=>s.danceWatch?.dance===dance)]){
  const [x,y]=n.danceWatch.goal;
  for(const ring of rings)ring.delete(y*g.w+x);
 }
 guests.sort((a,b)=>dist(p.x,p.y,a.x,a.y)-dist(p.x,p.y,b.x,b.y));
 for(const n of guests){
  const slot=takeSlot(g,n,rings,canWalk);
  if(!slot){dance.retry.set(n.id,g.time+1);continue;}
  n.danceWatch={dancer:p,dance,...slot,arrived:false};
  n.panic=null;
  n.path=null;
  n.watch=null;
 }
 for(const guard of guards){
  const slot=takeSlot(g,guard,rings,(x,y)=>canWalk(x,y)&&g._staffPass(x,y));
  if(!slot){dance.retry.set(guard.id,g.time+1);continue;}
  guard.danceWatch={dancer:p,dance,goal:slot.goal,inspected:0};
  Object.assign(guard,{state:'investigate',goal:slot.goal,path:slot.path,look:0});
 }
}

export function stepDanceSpectator(g,n,dt,canWalk){
 const watch=n.danceWatch;
 if(!watch)return false;
 const {dancer,dance,path,goal}=watch;
 const next=path[0]||goal;
 if(dancer.dance!==dance||scene(dancer)!==scene(n)||n.asleep||!canWalk(...next)){
  n.danceWatch=null;
  return false;
 }
 const dx=next[0]+.5-n.x,dy=next[1]+.5-n.y,d=Math.hypot(dx,dy),step=Math.min(d,dt*2.3);
 if(d>1e-8){
  n.x+=dx/d*step;n.y+=dy/d*step;n.moving=true;
  n.angle=Math.atan2(dy,dx);
 }
 if(d<=step+1e-8){
  path.shift();
  if(!path.length&&next===goal){
   watch.arrived=true;
   n.angle=Math.atan2(dancer.y-n.y,dancer.x-n.x);
  }
 }
 return true;
}

export function stepDanceGuard(g,guard,dt){
 const watch=guard.danceWatch;
 if(!watch)return false;
 const {dancer,dance,goal}=watch;
 const investigating=guard.state==='investigate'&&guard.goal===goal;
 if(!investigating||dancer.dance!==dance||scene(dancer)!==scene(guard)||
    guard.inCar||guard.permanentDown||guard.downUntil>g.time){
  guard.danceWatch=null;
  if(investigating){guard.state='return';guard.path=null;}
  return false;
 }
 if(!watch.exposed&&dancer.grace<=0&&!g.inOwnEnclosure(dancer)&&
    dist(guard.x,guard.y,dancer.x,dancer.y)<3.5&&visible(g,guard,dancer)){
  watch.inspected+=dt;
  if(watch.inspected>=.8){
   watch.exposed=true;
   if(dancer.uniform)compromiseUniform(g,dancer.uniform);
   g._exposeDancer?.(dancer,guard);
   g._raiseAlert();
  }
 }else watch.inspected=0;
 return dist(guard.x,guard.y,goal[0]+.5,goal[1]+.5)<.2;
}

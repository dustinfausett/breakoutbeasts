import {bfs,dist,lineOfSight} from './util.js';
import {compromiseUniform} from './uniforms.js';

const scene = actor => actor.location || actor.scene || 'street';
const visible = (g,a,b) => lineOfSight(a.x,a.y,b.x,b.y,(x,y)=>g.visionBlocked(x,y));

export function stepDances(g,dt) {
  for (const p of g.players.values()) {
    const dance=p.dance;
    if (!dance) continue;
    if (!p.active || !p.connected || !p.input.b || p.input.e || p.input.sp ||
        Math.hypot(p.input.mx||0,p.input.my||0)>.15 || p.inVehicle || p.inPlane ||
        p.caged || p.capturedT>0 || p.under || p.hop || p.slide || p.shell || p.hidden ||
        p.inControlRoom || p.digChoice || p.shopping || p.chapterStation!=null || p.arcade ||
        p.prisonGame!=null || p.flinch>0 || p.hold || p.dragging!=null || dance.scene!==scene(p)) {
      p.dance=null;
      continue;
    }
    if (g.time-dance.since<3-1e-8) continue;
    // One nearby guard may investigate. A sustained close look can expose a disguise.
    if (!dance.guardChecked) {
      dance.guardChecked=true;
      const guard=g.staff.filter(s=>scene(s)===dance.scene && !s.inCar && !s.permanentDown &&
        !(s.downUntil>g.time) && ['patrol','return'].includes(s.state) &&
        dist(s.x,s.y,p.x,p.y)<8 && visible(g,s,p))
        .sort((a,b)=>dist(a.x,a.y,p.x,p.y)-dist(b.x,b.y,p.x,p.y))[0];
      if (guard) {
        const dx=guard.x-p.x,dy=guard.y-p.y,d=Math.hypot(dx,dy)||1;
        const goal=g._nearestStaffTile(Math.floor(p.x+2*dx/d),Math.floor(p.y+2*dy/d));
        if (goal) {
          Object.assign(guard,{state:'investigate',goal,path:null,look:0});
          dance.guard=guard;
        }
      }
    }
    const guard=dance.guard;
    if (guard && !dance.exposed && g.staff.includes(guard) && scene(guard)===dance.scene &&
        !guard.inCar && !(guard.downUntil>g.time) && dist(guard.x,guard.y,p.x,p.y)<3.5 &&
        visible(g,guard,p) && !g.inOwnEnclosure(p) && p.grace<=0) {
      dance.inspected=(dance.inspected||0)+dt;
      if(dance.inspected<.8)continue;
      dance.exposed=true;
      if (p.uniform) compromiseUniform(g,p.uniform);
      g._exposeDancer?.(p,guard);
      g._raiseAlert();
    } else dance.inspected=0;
  }
}

export function gatherDanceCrowd(g,dancer,canWalk) {
  const candidates=g.humans.filter(n=>n.scene===dancer.location&&!n.asleep&&!n.panic &&
    !(n.phoneUntil>g.time)&&!n.danceWatch&&dist(n.x,n.y,dancer.x,dancer.y)<11&&visible(g,n,dancer))
    .sort((a,b)=>dist(a.x,a.y,dancer.x,dancer.y)-dist(b.x,b.y,dancer.x,dancer.y)).slice(0,8);
  const slots=Array.from({length:8},(_,i)=>{
    const angle=i*Math.PI/4;
    return [Math.floor(dancer.x+Math.cos(angle)*3),Math.floor(dancer.y+Math.sin(angle)*3)];
  }).filter(([x,y])=>canWalk(x,y));
  for (const n of candidates) {
    slots.sort((a,b)=>dist(n.x,n.y,a[0]+.5,a[1]+.5)-dist(n.x,n.y,b[0]+.5,b[1]+.5));
    for (const slot of slots) {
      const path=bfs(g.w,g.h,Math.floor(n.x),Math.floor(n.y),slot,canWalk,1200);
      if (!path) continue;
      n.danceWatch={dancer,path};
      n.path=null;
      n.watch=null;
      slots.splice(slots.indexOf(slot),1);
      break;
    }
  }
}

export function stepDanceSpectator(g,n,dt,canWalk){
  const watch=n.danceWatch;
  if (!watch) return false;
  const {dancer,path}=watch;
  const next=path[0];
  if (!dancer.dance || !dancer.connected || dancer.location!==n.scene || n.asleep ||
      n.panic || n.phoneUntil>g.time || (next&&!canWalk(...next))) {
    n.danceWatch=null;
    return false;
  }
  if (next) {
    const dx=next[0]+.5-n.x,dy=next[1]+.5-n.y,d=Math.hypot(dx,dy)||1;
    const step=Math.min(d,dt*2.3);
    if (d>0) {n.x+=dx/d*step;n.y+=dy/d*step;n.moving=true;}
    n.angle=Math.atan2(dy,dx);
    if (d<=step+.001) path.shift();
  } else n.angle=Math.atan2(dancer.y-n.y,dancer.x-n.x);
  return true;
}

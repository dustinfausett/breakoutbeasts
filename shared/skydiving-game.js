import {Game,TICK} from './game.js';
import {DIVE_CRATE_HALF_WIDTH,divePawOffset,pairedDiveLinks} from './dive-grips.js';
import {ANIMAL_IDS} from './animals.js';

const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const HAND_RANGE=2;
const gripSlack=.35;

function keepGrip(a,offsetA,b,offsetB,slack,minGap=0){
  const dx=b.x+offsetB.x-a.x-offsetA.x,dy=b.y+offsetB.y-a.y-offsetA.y;
  const gap=Math.hypot(dx,dy);
  if(gap>=minGap&&gap<=slack)return;
  const weightA=a.deployed?0:1,weightB=b.deployed?0:1,total=weightA+weightB;
  if(!total)return;
  const nx=gap?dx/gap:1,ny=gap?dy/gap:0;
  const shift=(gap-clamp(gap,minGap,slack))/total;
  a.x=clamp(a.x+nx*shift*weightA,1,23);a.y=clamp(a.y+ny*shift*weightA,1,15);
  b.x=clamp(b.x-nx*shift*weightB,1,23);b.y=clamp(b.y-ny*shift*weightB,1,15);

  // Share outward motion through the grip and keep tangential motion for pivoting.
  const separating=((b.vx*weightB-a.vx*weightA)*nx+(b.vy*weightB-a.vy*weightA)*ny);
  const impulse=(shift>0?Math.max(0,separating):Math.min(0,separating))/total;
  a.vx+=nx*impulse*weightA;a.vy+=ny*impulse*weightA;
  b.vx-=nx*impulse*weightB;b.vy-=ny*impulse*weightB;
}

export const diveDuration=n=>n===1?180:300+75*(n-2);

export class SkydivingGame extends Game {
  constructor(args){
    super({...args,zooId:'airborne',options:{...args.options,staff:false}});
    this.skydiving=true;
    this.npcs=[];
    this.sourceCrates=args.diveCrates??Array.from({length:Math.ceil(this.activePlayers().length/2)},(_,i)=>({
      id:'rescue-cage-'+i,animal:ANIMAL_IDS[i],chute:true,status:'saved',
    }));
    this.diveCrates=this.sourceCrates.map((c,i)=>({...c,x:11+(i-(this.sourceCrates.length-1)/2)*4,y:8+2*(i%2),vx:0,vy:0}));
    this.links=[];
    this.tethers=[];
    this.limit=diveDuration(this.activePlayers().length);
    this.cut=null;
    this.outcome=null;
    for(const p of this.activePlayers())this.initDiver(p);
  }

  initDiver(p){
    const i=this.order.indexOf(p.id);
    Object.assign(p,{x:4+i%4*4.5,y:12+Math.floor(i/4)*2,vx:0,vy:0,escaped:true,location:'dive',
      angle:0,spin:0,pads:Array.from({length:4},()=>[0,0]),grabs:[null,null],grabSides:[null,null],deployed:false,hold:null});
    this.limit=Math.max(this.limit,diveDuration(this.activePlayers().length));
  }

  removePlayer(id){
    super.removePlayer(id);
    this.links=this.links.filter(link=>link.a!==id&&link.b!==id);
    this.tethers=this.tethers.filter(t=>t.pid!==id);
  }

  occupied(id,hand){return this.links.find(l=>l.a===id&&l.ah===hand||l.b===id&&l.bh===hand);}

  diveAction(id,msg){
    const p=this.players.get(id);
    if(this.phase!=='play'||this.cut||!p?.active||!p.connected||p.deployed)return;
    if(msg.op==='pads'&&Array.isArray(msg.changes)){
      for(const pad of msg.changes.slice(0,4)){
        if(pad&&Number.isInteger(pad.index)&&pad.index>=0&&pad.index<4&&Number.isFinite(pad.x)&&Number.isFinite(pad.y))
          p.pads[pad.index]=[clamp(pad.x,-1,1),clamp(pad.y,-1,1)];
      }
    }
    if(msg.op==='grab'&&(msg.hand===0||msg.hand===1)){
      const h=msg.hand,link=this.occupied(id,h);
      if(link){this.links=this.links.filter(l=>l!==link);return;}
      if(p.grabs[h]){
        if(p.hold?.crate===p.grabs[h]&&p.grabs[1-h]!==p.grabs[h])p.hold=null;
        p.grabs[h]=null;p.grabSides[h]=null;
        return;
      }
      const candidates=[];
      for(const q of this.activePlayers()){
        if(q===p||q.deployed||!q.connected||distance(p,q)>HAND_RANGE)continue;
        const hand=[1-h,h].find(i=>!q.grabs[i]&&!this.occupied(q.id,i));
        if(hand!==undefined)candidates.push({q,hand});
      }
      for(const crate of this.diveCrates){
        if(distance(p,crate)<=HAND_RANGE&&!this.tethers.some(t=>t.pid===id&&t.crate===crate.id))
          candidates.push({crate});
      }
      candidates.sort((a,b)=>distance(p,a.q||a.crate)-distance(p,b.q||b.crate));
      const target=candidates[0];
      if(target?.crate){
        p.grabs[h]=target.crate.id;
        const side=p.x-target.crate.x||divePawOffset(p,h).x;
        p.grabSides[h]=side<0?-1:1;
      }
      else if(target?.q)this.links.push({a:id,ah:h,b:target.q.id,bh:target.hand});
    }
    if(msg.op==='deploy'){
      const crew=this.activePlayers();
      if(!this.circleReady(crew)){p.deployed=true;this.finish('early',id);return;}
      if(!this.cratesReady(crew)){this.msg(p,'Secure every crate before deploying.');return;}
      p.deployed=true;
      if(crew.every(q=>q.deployed))this.finish('landed');
    }
  }

  circleReady(crew){
    if(crew.length===1)return true;
    if(!crew.length||this.links.length!==crew.length)return false;
    const neighbors=new Map(crew.map(p=>[p.id,[]]));
    for(const link of this.links){
      neighbors.get(link.a)?.push(link.b);neighbors.get(link.b)?.push(link.a);
    }
    if([...neighbors.values()].some(list=>list.length!==2))return false;
    const visited=new Set([crew[0].id]);
    for(const id of visited)for(const next of neighbors.get(id)||[])visited.add(next);
    return visited.size===crew.length;
  }

  cratesReady(crew){
    return crew.every(p=>this.tethers.some(t=>t.pid===p.id))&&
      this.diveCrates.every(c=>this.tethers.some(t=>t.crate===c.id));
  }

  finish(outcome,survivor=null){this.outcome=outcome;this.cut={survivor,elapsed:0};}

  step(dt=TICK){
    if(this.phase!=='play')return;
    this.tick++;this.time+=dt;
    if(this.cut){this.cut.elapsed+=dt;if(this.cut.elapsed>=4)this.phase='complete';return;}
    if(this.time>=this.limit){this.finish('timeout');return;}
    const crew=this.activePlayers();
    if(crew.length&&crew.every(p=>p.deployed)){this.finish('landed');return;}
    for(const p of crew){
      if(p.deployed||!p.connected)continue;
      const crate=this.diveCrates.find(c=>p.grabs.includes(c.id)&&!this.tethers.some(t=>t.pid===p.id&&t.crate===c.id));
      if(p.input.e&&crate){
        if(p.hold?.crate!==crate.id)p.hold={kind:'diveTether',crate:crate.id,t:0,need:4};
        p.hold.t+=dt;
        if(p.hold.t+1e-8>=4){
          this.tethers.push({pid:p.id,crate:crate.id});
          p.hold=null;
        }
      }else p.hold=null;
      const dx=p.pads.reduce((sum,pad)=>sum+pad[0],0),dy=p.pads.reduce((sum,pad)=>sum+pad[1],0);
      p.vx=(p.vx+dx*dt*5)*Math.exp(-2.2*dt);
      p.vy=(p.vy+dy*dt*5)*Math.exp(-2.2*dt);
      // The four pads act at the corners of the body. Matched inputs steer without adding spin.
      const torque=p.pads.reduce((sum,[x,y],i)=>sum+(i%2?y:-y)+(i<2?x:-x),0)/4;
      p.spin+=(torque*3.6-p.spin)*(1-Math.exp(-5*dt));
      p.angle=(p.angle+p.spin*dt)%(2*Math.PI);
    }
    const pull=(a,b,length,strength)=>{
      const d=distance(a,b);
      if(d<=length)return;
      const amount=(d-length)/d*dt*strength;
      const dx=(b.x-a.x)*amount,dy=(b.y-a.y)*amount;
      a.vx+=dx;a.vy+=dy;b.vx-=dx;b.vy-=dy;
    };
    for(const t of this.tethers)pull(this.players.get(t.pid),this.diveCrates.find(c=>c.id===t.crate),3,5);
    for(const crate of this.diveCrates){crate.vx*=Math.exp(-1.5*dt);crate.vy*=Math.exp(-1.5*dt);}
    for(const body of [...crew,...this.diveCrates]){
      if(body.deployed)continue;
      body.x=clamp(body.x+body.vx*dt,1,23);body.y=clamp(body.y+body.vy*dt,1,15);
    }
    const grips=[];
    const center={x:0,y:0};
    for(const [i,link] of this.links.entries()){
      const a=this.players.get(link.a),b=this.players.get(link.b);
      const pair=this.links.findIndex(other=>pairedDiveLinks(link,other));
      // Two grips between the same animals share a pivot. Solving each as a
      // separate fixed point would stack the bodies when their paws cross.
      if(pair>i)grips.push([a,center,b,center,1.8,1.2]);
      if(pair<0)grips.push([a,divePawOffset(a,link.ah),b,divePawOffset(b,link.bh),2*gripSlack]);
    }
    for(const p of crew){
      for(const [hand,id] of p.grabs.entries()){
        if(id===null)continue;
        const crate=this.diveCrates.find(c=>c.id===id);
        grips.push([p,divePawOffset(p,hand),crate,{x:p.grabSides[hand]*DIVE_CRATE_HALF_WIDTH,y:0},gripSlack]);
      }
    }
    // Revisit each joint so correcting one grip does not leave the next paw behind.
    for(let pass=0;pass<6;pass++)for(const grip of grips)keepGrip(...grip);
  }

  objectives(){
    const crew=this.activePlayers();
    return {stage:'skydiving',exit:{done:this.outcome==='landed'},dive:{
      remaining:Math.max(0,this.limit-this.time),limit:this.limit,cut:this.cut&&{...this.cut},outcome:this.outcome,
      circle:this.circleReady(crew),secured:this.cratesReady(crew),links:this.links.map(l=>({...l})),
      tethers:this.tethers.map(t=>({...t})),crates:this.diveCrates.map(c=>({...c})),
      crew:crew.map(p=>({id:p.id,name:p.name,animal:p.animal,x:p.x,y:p.y,angle:p.angle,pads:p.pads.map(p=>[...p]),grabs:[...p.grabs],grabSides:[...p.grabSides],deployed:p.deployed,
        progress:p.hold?.kind==='diveTether'?p.hold.t/4:0})),
    }};
  }

  results(){return {stage:'skydiving',zoo:'Wildwing Skydive',time:Math.round(this.time),outcome:this.outcome,players:this.activePlayers().map(p=>({name:p.name,animal:p.animal,active:true}))};}
}

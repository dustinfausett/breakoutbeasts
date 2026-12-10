import {bayEnterSteps,bayExitSteps} from './bays.js';
import {PF} from './game.js';
import {enclosureAction} from './enclosure-guide.js';
import {canOccupy} from './physics.js';
import {bfs} from './util.js';
import {hasStaffKey} from './staff.js';

const point=(x,y)=>({x,y});
const step=(text,target=null,range=.7,arrival=text)=>({text,target,range,arrival});
const atObject=(text,o,arrival=text)=>o?.stand
  ?step(text,point(o.stand[0]+.5,o.stand[1]+.5),.65,arrival)
  :step(text,o&&point(o.x+.5,o.y+.5),1.45,arrival);
const distance=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y);
const nearest=(p,list)=>[...list].sort((a,b)=>distance(p,a)-distance(p,b))[0];

function planeGuide(w, me, find, objects){
  const s=w.snap,f=s.obj.airborne,here=me.location;
  const mine=f.crew.find(p=>p.id===me.id);
  const go=(deck,text,target,range,arrival)=>{
    const door=here==='cockpit'?'cabin-door':here==='cargo'?'cabin-stairs':deck==='cargo'?'cargo-stairs':'cockpit-door';
    return deck===here?step(text,target,range,arrival):atObject(text,find(door),find(door)?.label||text);
  };
  const to=(deck,text,o,arrival=text)=>go(deck,text,o&&point(o.x+.5,o.y+.5),1.45,arrival);
  if(me.caged)return step('Hold E to open the emergency latch');
  if(mine?.status==='jumped')return step('Wait for the rest of the crew to jump');
  if(mine?.status==='dead')return null;
  const drag=s.me.airDrag;
  const cage=f.cages.find(c=>c.id===drag);
  if(cage){
    const door=find('side-door');
    return go('upper','Drag the cage to the side door',point(door.x+.5,door.y+.5),s.obj.exit.open?1.1:1.45,
      s.obj.exit.open?'Keep pulling the cage through the door':'Hold E to open the side door');
  }
  const replica=f.replicas.find(r=>r.id===drag);
  if(replica){
    const seat=f.crew.find(p=>'replica-'+p.id===replica.id)?.seat;
    const chair=find('cockpit-seat-'+seat);
    return go('cockpit','Drag the replica into its assigned cockpit seat',chair&&point(chair.x+.5,chair.y+.5),.55,
      'Keep pulling until the replica is in the seat');
  }
  if(f.autopilot<f.autopilotGoal){
    const tasks=['Set the route to San Diego','Set cruise mode','Engage autopilot'];
    return to('cockpit',tasks[f.autopilot],find('autopilot-'+f.autopilot),'Hold E to '+tasks[f.autopilot].toLowerCase());
  }
  const visibleFabric=nearest(me,objects.filter(o=>o.kind==='airUnderSeat'&&o.state));
  const searched=new Set(s.me.guideSearched||[]);
  const search=(deck,kind,text,arrival)=>to(deck,text,nearest(me,objects.filter(o=>o.kind===kind&&!searched.has(o.id))),arrival);
  const pockets=()=>{
    const humans=s.humans||[];
    const seated=(humans.some(n=>!n.empty)?humans.filter(n=>!n.empty):humans).map(n=>find(n.id.replace('passenger-','cabin-seat-'))).filter(Boolean);
    return to('upper','Pickpocket passengers in the cabin',nearest(me,seated),'Hold E to pickpocket a seated passenger');
  };
  const kits=f.kits.filter(k=>!k.built);
  const ready=kits.find(k=>k.parts.every(Boolean)&&k.parts.includes(me.id));
  if(ready){
    const leader=s.pl.find(p=>p.id===ready.parts[0]&&p.con&&p.airStatus==='aboard');
    if(!leader)return step('Wait for your fellow collectors to return');
    if(leader.id!==me.id)return go(leader.location,'Meet the other replica-part collectors',leader,1.45,'Hold E together to build the replica');
    return step(s.pl.some(p=>ready.parts.includes(p.id)&&(!p.con||p.location!==here||distance(me,p)>1.65))
      ?'Wait here for the other replica-part collectors':f.crew.length===1?'Hold E to build the replica':'Hold E together to build the replica');
  }
  const unplaced=f.replicas.find(r=>r.id==='replica-'+me.id)||f.replicas[0];
  if(unplaced)return go(unplaced.location,'Collect the assembled replica',unplaced,1.25,'Hold B to drag the replica to the cockpit');
  const repeats=k=>k.parts.filter(Boolean).length-new Set(k.parts.filter(Boolean)).size+Number(k.parts.includes(me.id));
  const need=i=>kits.some(k=>!k.parts[i]&&repeats(k)<=3-Math.min(3,f.crew.length));
  if(need(0)||f.pockets<f.pocketGoal)return pockets();
  if(need(2))return visibleFabric?to('upper','Pick up the revealed replica fabric',visibleFabric,'Hold E to pick up the replica fabric')
    :search('upper','airUnderSeat','Look under cabin seats for fabric','Hold E to search under the seat');
  if(need(1))return search('cargo','airLuggage','Search the cargo luggage for stuffing','Hold E to rummage through luggage');
  if(!mine?.wearing)return to('cargo','Equip a parachute',find('parachutes'),mine?.parachute?'Hold E to put on your parachute':'Hold E to take a parachute');
  const remaining=f.cages.find(c=>c.status==='aboard');
  if(remaining){
    if(!remaining.chute&&!mine.parachute)return to('cargo','Take a spare parachute for a cage',find('parachutes'),'Hold E to take a spare parachute');
    return go(remaining.location,remaining.chute?'Bring the cage to the side door':'Attach a parachute to the cage',
      remaining,1.25,remaining.chute?'Hold B to drag the cage':'Press E to attach the parachute');
  }
  if(f.crew.some(p=>!p.decoy))return step('Wait for the crew to finish the remaining replicas');
  return to('upper','Go to the side jump door',find('side-door'),s.obj.exit.open?'Press E to jump':'Hold E to open the side door');
}

function zooGuide(w,me,find,objects){
  const s=w.snap,o=s.obj;
  const enc=w.zoo.enclosures.find(e=>e.animal===me.a);
  const target=(kind)=>nearest(me,objects.filter(x=>x.kind===kind&&!x.state));
  if((me.s&PF.IN_ENC)&&enc){
    const tunnel=objects.find(o=>o.enc===enc.index&&o.kind==='escapeDig'&&o.state);
    if(tunnel)return atObject('Return to your escape tunnel',tunnel,'Press E to travel through the tunnel');
    const ramp=objects.find(o=>o.enc===enc.index&&o.kind==='escapeBuild'&&o.state);
    if(ramp)return step('Walk over the completed ramp',point(ramp.x+.5,ramp.y+.5+(enc.front==='up'?-1:1)));
    return enclosureAction(w,me,enc);
  }
  if(o.exit.open){const [x,y]=w.zoo.exitZone;return step('Meet your crew at the Moonleaf Gate',point(x+1.5,y+2.5));}
  if(o.keys.active){
    const station=o.control?.team.find(p=>p.id===me.id);
    if(station?.inside||s.me.control)return step('Complete your control-house tasks');
    return atObject('Enter a free control-house station',target('controlDoor'),'Press E to enter the control-house station');
  }
  const part=o.power.parts.find(p=>p.pid===me.id&&!p.done)||o.power.parts.find(p=>!p.pid&&!p.done);
  if(me.c?.startsWith('fuse:')){
    const bay=w.zoo.bays[Number(me.c.split(':')[1])];
    if(bay&&me.x>=bay.room[0]&&me.x<bay.room[2]+1&&me.y>=bay.room[1]&&me.y<bay.room[3]+1){
      const template=o.power.parts.find(part=>part.bay===bay.index+1)?.template;
      const actions=bayExitSteps(bay,template);
      const first=actions[0]?.go;
      if(first&&actions.some(a=>a.space||a.holdSpace||a.holdE||a.e)){
        return step('Leave the fuse bay with the fuse',point(first[0]+.5,first[1]+.5),.65,
          actions.some(a=>a.holdE)?'Hold E to open the way out':actions.some(a=>a.e)?'Press E to open the way out':'Use Space to get past the bay door');
      }
    }
    if(me.y>50)return atObject('Return to the main yard with the fuse',objects.find(o=>o.kind==='fusePassage'&&o.y>50));
    return atObject('Bring the fuse to the generator',target('socket'),'Press E to insert the fuse');
  }
  if(part){
    const bay=w.zoo.bays[part.bay-1],label=part.steps[part.step]?.label;
    if(bay?.index>=4&&me.y<50)return atObject('Enter the fuse workshop',objects.find(o=>o.kind==='fusePassage'&&o.y<50));
    const opened=part.steps[0]?.done;
    if(bay&&!opened){
      const [x,y]=bayEnterSteps(bay,part.template).find(action=>action.go).go;
      return step(label||'Enter your assigned fuse bay',point(x+.5,y+.5));
    }
    return atObject(label||'Restore power in your assigned bay',find(label?.startsWith('Flip')?bay?.breaker:bay?.cage));
  }
  if(!o.rescue.done){
    if(!me.ck&&me.supplies<2)return atObject('Collect supplies to build an escape ramp',nearest(me,objects.filter(o=>o.kind==='supplies'&&o.public&&!o.state)),'Hold E to collect supplies');
    const caged=new Set(s.np.filter(n=>n.s==='caged').map(n=>w.zoo.enclosures.find(e=>e.animal===n.a)?.index));
    return atObject(me.ck?'Unlock an animal cage':'Build an escape ramp',nearest(me,objects.filter(o=>caged.has(o.enc)&&o.kind===(me.ck?'lever':'escapeBuild'))));
  }
  return step('Help teammates restore power');
}

const cityDoors={
  zooUpper:'zoo-stairs-down',zooPavilion:'zoo-birdhouse-out',zooControl:'zoo-control-out',
};
const zooDoors={zooUpper:'zoo-stairs-up',zooPavilion:'zoo-birdhouse-in',zooControl:'zoo-control-in'};

function cityGuide(w,me,find){
  const s=w.snap,p=s.me,r=s.rescue,here=me.location||'street';
  const go=(deck,id,text,arrival=text)=>{
    if(deck===here)return atObject(text,find(id),arrival);
    const door=here==='street'?'enter-'+(zooDoors[deck]?'zoo':deck)
      :cityDoors[here]||(here==='zoo'&&zooDoors[deck])||'leave-'+here;
    return atObject(text,find(door),find(door)?.label||text);
  };
  if(p.flight){
    if(p.flight.phase==='boarding')return step('Wait for the rest of the crew to board');
    if(p.flight.phase==='crashed')return step('Choose Retry to attempt takeoff again');
    return step(p.flight.instructions?.[p.flight.instruction]||
      (p.flight.controls?.length?'Follow the caller and operate '+p.flight.controls.map(c=>c.label).join(', '):'Watch your instruments and report changes to the caller'));
  }
  if(p.control)return step('Complete your assigned signal-house tasks');
  if(p.prison?.game)return step('Finish the prison lock puzzle');
  if(me.caged){
    const lock=p.prison?.locks.find(l=>!l.done&&(!l.owner||l.owner===me.id));
    return lock?atObject('Open a prison lock',find((me.cageDistrict==='airport'?'airport-lock-':'prison-lock-')+lock.id)):step(p.pe?.t||'Work with the crew to escape the cage');
  }
  if(p.vehicle)return vehicleGuide(w,me);
  if(!r)return step('Choose your next destination');
  const c=p.city,tool=r.freed<r.total&&!c.tools?.length,food=r.animals.some(a=>a.species==='lion'&&a.state==='caged')&&!Object.values(c.food||{}).some(n=>n>0);
  if(r.holding.captured)return go('zoo','rescue-cage-latch','Free the captured crew');
  const disguise=r.freed===r.total&&!['hat','shirt','pants'].every(slot=>c.outfit?.[slot]);
  const store=tool?'hardware':food?'grocery':'thrift';
  if(c.cart?.length)return c.shopping?step('Close the shop display and go to the checkout'):go(here,here+'-counter','Pay for your items');
  if(tool||food||disguise){
    if(c.shopping)return step(tool?'Select a wrench':food?'Select meat for the lion':'Choose clothing for your animal');
    if(c.money<(tool?50:food?20:100))return go('bank',s.obj.parking.city.vaultOpen?'vault-cash':'vault-wheel','Get cash from Cedar Bank');
    const slot=['hat','shirt','pants'].find(k=>!c.outfit?.[k]);
    return go(store,'shelf-'+(tool?'tools':food?'meat':{hat:'hats',shirt:'shirts',pants:'pants'}[slot]),tool?'Buy a wrench at Beaver Hardware':food?'Buy meat at Acorn Groceries':'Buy a disguise at Second Paw Thrift');
  }
  const own=r.power.team.find(q=>q.id===me.id);
  if(own&&!own.inserted)return own.collected?go('zoo','rescue-generator','Bring your fuse to the garden generator'):
    go(own.index<4?'zoo':own.index<6?'zooUpper':'zooPavilion','rescue-fuse-'+own.index,'Find your assigned habitat fuse');
  if(!r.power.done)return step('Wait for the other habitat fuses');
  if(!r.signal)return go('zooControl','rescue-panel-'+own?.index,'Complete your signal-house station');
  const animal=r.animals.find(a=>a.state==='caged');
  if(animal){
    if(here===animal.scene&&animal.requiresKey&&!hasStaffKey({staffKeys:c.keys,cageKeys:me.ck},here))
      return guardGuide(w,me,here);
    return go(animal.scene,animal.mechanism==='team'?(`team-${animal.id}-${own?.index}`):'release-'+animal.id,'Free the '+animal.species);
  }
  if(r.freed!==r.total)return step('Wait for the rescued animals to leave');
  if(!p.airportPaid&&c.money<100)return go('bank','vault-cash','Get $100 for airport security');
  if(me.plane)return step('Wait for the rest of the crew to board');
  return go('airport',p.airportCleared?'board-plane':'airport-security',p.airportCleared?'Board the plane':'Clear airport security');
}

function guardGuide(w,me,scene){
  const guard=nearest(me,w.snap.st.filter(g=>!g.keysLooted&&!g.inCar&&(!scene||g.scene===scene)));
  return step('Get behind a guard and hold E to take the key',guard&&point(guard.x-Math.cos(guard.d),guard.y-Math.sin(guard.d)),.6);
}

function vehicleGuide(w,me){
  const s=w.snap,v=s.obj.parking,role=v.roles?.find(r=>r.pid===me.id&&!r.ready&&!['steering','brake','gas'].includes(r.id));
  if(role&&!s.me.gps)return step('Set your '+role.label+' control');
  if(v.inCar<v.need&&s.obj.stage==='parking')return step('Wait for the rest of the crew to get in');
  const city=s.obj.stage==='city',gps=s.me.gps;
  if(city){
    const turn=gps?.route?.find(([x,y])=>distance(gps.car,point(x,y))>2);
    return step(gps?.instruction?`${gps.destination} · ${gps.instruction}`:'Follow the navigator to the selected destination',turn&&point(...turn),1.1);
  }
  const route=gps?.route?.slice(1)||v.route;
  const next=route?.find(([x,y])=>y>=me.y-1&&distance(me,point(x,y))>2);
  return step('Drive the getaway car through the parking exit',next&&point(...next),1);
}

function parkingGuide(w,me,find){
  const s=w.snap,v=s.obj.parking;
  if(me.caged||s.me.pe?.t?.includes('cage wall'))return step(s.me.pe?.t||'Wait for a teammate to open the cage');
  if(v.holding?.captured&&!s.me.vehicle)return atObject('Release the captured crew',find('holding-door'));
  if(s.me.vehicle)return vehicleGuide(w,me);
  if(v.unlocked)return step('Get into the getaway car',v.car,2.5,'Press E to enter the car');
  if(s.me.fob)return step('Use the key fob to unlock the getaway car');
  if(v.keys.length)return step('Help your teammate get to the getaway car',v.car,2.5);
  return guardGuide(w,me);
}

export const GUIDE_CHAPTERS=Object.freeze({
  moonleaf:zooGuide, parking:parkingGuide, city:cityGuide, takeoff:cityGuide, airborne:planeGuide,
});

const routes=new WeakMap();

function nextWaypoint(w,me,target,range){
  const s=w.snap,x=Math.floor(me.x),y=Math.floor(me.y);
  const key=[me.a,me.location,Math.floor(target.x*2),Math.floor(target.y*2),range,s.g,s.cr.join(';')].join('|');
  let route=routes.get(w);
  const pass=(x,y)=>canOccupy(w,me.a,x+.5,y+.5,null);
  let index=-1;
  if(route?.key===key&&route.tiles===w.tiles&&route.defs===w.defs){
    index=route.path.findIndex(([px,py],i)=>i>=route.cursor-1&&px===x&&py===y);
  }
  const stale=index>=0&&((!route.path[index+1]&&s.time-route.time>=1)||
    (route.path[index+1]&&!pass(...route.path[index+1])));
  if(index===-1||stale){
    // A moving target or a player cutting a corner can invalidate the path.
    // Budget searches so fast snapshots cannot trigger a pathfinding burst.
    const now=s.time??0;
    if(route&&now>=route.time&&now-route.time<.25)return null;
    const path=bfs(w.w,w.h,x,y,(gx,gy)=>distance(point(gx+.5,gy+.5),target)<=range&&pass(gx,gy),pass,32000);
    route={key,tiles:w.tiles,defs:w.defs,path:[[x,y],...(path||[])],cursor:0,time:now};
    routes.set(w,route);
    index=0;
  }
  route.cursor=Math.max(route.cursor,index);
  const first=route.path[index+1];
  if(!first||!pass(...first))return null;
  const [dx,dy]=[first[0]-x,first[1]-y];
  const center=point(x+.5,y+.5);
  const sideways=dx?me.y-center.y:me.x-center.x;
  if(Math.abs(sideways)>.19){
    const next=point(first[0]+.5,first[1]+.5);
    // Only recenter when the straight line would clip the inside of a corner.
    for(let i=1;i<=5;i++){
      if(!canOccupy(w,me.a,me.x+(next.x-me.x)*i/5,me.y+(next.y-me.y)*i/5,null))return center;
    }
  }
  // Follow the straight section ahead. Tile centers behind the player are not goals.
  let aim=first;
  for(let i=2;i<=4;i++){
    const tile=route.path[index+i];
    if(!tile||tile[0]!==x+dx*i||tile[1]!==y+dy*i||!pass(...tile))break;
    aim=tile;
  }
  return point(aim[0]+.5,aim[1]+.5);
}

export function guideFor(w){
  const me=w.me(),s=w.snap;
  if(!me?.act||!s.me||!w.defs||s.phase!=='play')return null;
  const objects=w.defs.objects.map((o,i)=>({...o,state:s.os[i]}));
  const find=id=>objects.find(o=>o.id===id);
  const chapter=GUIDE_CHAPTERS[s.obj.stage||w.zoo.id];
  const next=chapter?.(w,me,find,objects);
  if(!next?.target)return next;
  const origin=s.me.vehicle?(s.cars?.find(c=>c.id===me.carId)||s.obj.parking.car):me;
  if(distance(origin,next.target)<=next.range)return step(next.arrival);
  if(s.me.vehicle)return {...next,origin};
  const waypoint=nextWaypoint(w,me,next.target,next.range);
  return waypoint?{...next,target:waypoint,origin:me}:step(next.text);
}

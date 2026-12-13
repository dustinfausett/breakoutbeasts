import {bayEnterSteps,bayExitSteps} from './bays.js';
import {PF} from './game.js';
import {enclosureAction} from './enclosure-guide.js';
import {hasStaffKey} from './staff.js';

const ARROW_RADIUS=3;
const point=(x,y)=>({x,y});
const objectPoint=o=>point(o.x+.5,o.y+.5);
const step=(text,target=null,range=.7,arrival=text)=>({text,target,range,arrival});
const atObject=(text,o,arrival=text)=>o?.stand
  ?{...step(text,objectPoint(o),.65,arrival),interaction:point(o.stand[0]+.5,o.stand[1]+.5)}
  :step(text,o&&objectPoint(o),1.45,arrival);
const distance=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y);
function nearest(p,list,position=item=>item){
  let best,bestDistance=Infinity;
  for(const item of list){
    const d=distance(p,position(item));
    if(d<bestDistance){best=item;bestDistance=d;}
  }
  return best;
}
const nearestObject=(p,list)=>nearest(p,list,objectPoint);

function planeGuide(w, me, find, objects){
  const s=w.snap,f=s.obj.airborne,here=me.location;
  const mine=f.crew.find(p=>p.id===me.id);
  const go=(deck,text,target,range,arrival)=>{
    const door=here==='cockpit'?'cabin-door':here==='cargo'?'cabin-stairs':deck==='cargo'?'cargo-stairs':'cockpit-door';
    return deck===here?step(text,target,range,arrival):atObject(text,find(door),find(door)?.label||text);
  };
  const to=(deck,text,o,arrival=text)=>go(deck,text,o&&point(o.x+.5,o.y+.5),1.45,arrival);
  if(me.caged)return step(s.me.pe?.t||'Wait for a cargo cage rescue');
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
  const visibleFabric=nearestObject(me,objects.filter(o=>o.kind==='airUnderSeat'&&o.state));
  const searched=new Set(s.me.guideSearched||[]);
  const search=(deck,kind,text,arrival)=>to(deck,text,nearestObject(me,objects.filter(o=>o.kind===kind&&!searched.has(o.id))),arrival);
  const pockets=()=>{
    const humans=s.humans||[];
    const seated=(humans.some(n=>!n.empty)?humans.filter(n=>!n.empty):humans).map(n=>find(n.id.replace('passenger-','cabin-seat-'))).filter(Boolean);
    return to('upper','Pickpocket passengers in the cabin',nearestObject(me,seated),'Hold E to pickpocket a seated passenger');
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
  const target=(kind)=>nearestObject(me,objects.filter(x=>x.kind===kind&&!x.state));
  if(s.me.teamCaptive&&(me.s&PF.IN_ENC))return step(s.me.pe?.t||'Wait for a teammate to open your gate');
  if((me.s&PF.IN_ENC)&&enc){
    if(me.skin==='monster_jude'&&!(me.s&PF.ESCAPED)&&!Number(s.g[w.defs.gates.findIndex(g=>g.id===enc.mainGate)]))return step('Press Space to open your starting gate with a fart cloud');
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
    if(!me.ck&&me.supplies<2)return atObject('Collect supplies to build an escape ramp',nearestObject(me,objects.filter(o=>o.kind==='supplies'&&o.public&&!o.state)),'Hold E to collect supplies');
    const caged=new Set(s.np.filter(n=>n.s==='caged').map(n=>w.zoo.enclosures.find(e=>e.animal===n.a)?.index));
    return atObject(me.ck?'Unlock an animal cage':'Build an escape ramp',
      nearestObject(me,objects.filter(o=>caged.has(o.enc)&&(me.ck?o.kind==='lever'&&o.keeper:o.kind==='escapeBuild'&&!o.state))),
      me.ck?'Hold E to unlock the cage':'Hold E to build the ramp');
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
    if(p.pe?.t?.includes('teammate'))return step(p.pe.t);
    const lock=p.prison?.locks.find(l=>!l.done&&(!l.owner||l.owner===me.id));
    return lock?atObject('Open a prison lock',find((me.cageDistrict==='airport'?'airport-lock-':'prison-lock-')+lock.id)):step(p.pe?.t||'Work with the crew to escape the cage');
  }
  if(p.vehicle)return vehicleGuide(w,me);
  if(!r)return step('Choose your next destination');
  const c=p.city,tool=r.freed<r.total&&!c.tools?.length,food=r.animals.some(a=>a.species==='lion'&&a.state==='caged')&&!Object.values(c.food||{}).some(n=>n>0);
  const city=s.obj.parking.city;
  if(city.captured)return go('control','control-latch','Open the Animal Control cage');
  if(city.imprisoned){
    const airport=city.airportImprisoned>0,deck=airport?'airport':'police';
    if(here!==deck)return go(deck,'','Go to the jail to free your teammate');
    const layout=airport?w.zoo.airportLayout:w.zoo.policeLayout;
    const [x,y]=layout.doorTiles[1];
    return step('Press E outside the jail door to pick a lock',point(x+.5,y+1.5));
  }
  if(r.holding.captured)return go('zoo','rescue-cage-latch','Free the captured crew');
  const disguise=r.freed===r.total&&!['hat','shirt','pants'].every(slot=>c.outfit?.[slot]);
  const store=tool?'hardware':food?'grocery':'thrift';
  if(c.cart?.length)return c.shopping?step('Close the shop display and go to the checkout'):go(here,here+'-counter','Pay for your items');
  if(tool||food||disguise){
    if(c.shopping)return step(tool?'Select a wrench':food?'Select meat for the lion':'Choose clothing for your animal');
    if(!city.vaultOpen&&p.vaultDone&&c.money<(tool?50:food?20:100))return step('Your vault turn is complete. Wait for the crew.');
    if(c.money<(tool?50:food?20:100))return go('bank',s.obj.parking.city.vaultOpen?'vault-cash':'vault-wheel','Get cash from Cedar Bank');
    const slot=['hat','shirt','pants'].find(k=>!c.outfit?.[k]);
    return go(store,'shelf-'+(tool?'tools':food?'meat':{hat:'hats',shirt:'shirts',pants:'pants'}[slot]),tool?'Buy a wrench at Beaver Hardware':food?'Buy meat at Acorn Groceries':'Buy a disguise at Second Paw Thrift');
  }
  const own=r.power.team.find(q=>q.id===me.id);
  if(own&&!own.inserted)return own.collected?go('zoo','rescue-generator','Bring your fuse to the garden generator'):
    go(own.index<4?'zoo':own.index<6?'zooUpper':'zooPavilion','rescue-fuse-'+own.index,'Find your assigned habitat fuse');
  if(!r.power.done)return step('Wait for the other habitat fuses');
  if(!r.signal&&own?.stationDone)return step('Your signal tasks are done. Wait for the crew.');
  if(!r.signal)return go('zooControl','rescue-panel-'+own?.index,'Complete your signal-house station');
  const animal=r.animals.find(a=>a.state==='caged');
  if(animal){
    if(animal.turns?.includes(me.id))return step('Your handle is set. Wait for the other handles.');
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
  if(city)return step(gps?.destination?'Drive to '+gps.destination:'Follow the navigator to the selected destination',
    gps?.target,1.1,gps?.instruction);
  const exit=v.route?.at(-1);
  return step('Drive the getaway car through the parking exit',exit&&point(...exit),1);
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

function skydivingGuide(w,me){
  const d=w.snap.obj.dive,p=d.crew.find(q=>q.id===me.id);
  if(!p||d.cut)return null;
  if(p.deployed)return step('Wait for the rest of the crew to deploy');
  const own=d.tethers.filter(t=>t.pid===p.id);
  const grabbed=d.crates.find(c=>p.grabs.includes(c.id)&&!own.some(t=>t.crate===c.id));
  if(grabbed)return step('Hold E for four seconds to secure the crate');
  if(p.grabs.some(Boolean)&&(!d.circle||(!d.secured&&p.grabs.every(Boolean))))
    return step('Tap Release to free a front paw from the tethered crate');
  if(!d.secured){
    const candidates=d.crates.filter(c=>!own.some(t=>t.crate===c.id)&&(!own.length||!d.tethers.some(t=>t.crate===c.id)));
    const crate=nearest(p,candidates);
    if(crate)return step('Approach a crate and tap Grab',crate,2,'Tap a front paw’s Grab button');
  }
  if(!d.circle){
    const count=id=>d.links.filter(l=>l.a===id||l.b===id).length;
    const teammate=nearest(p,d.crew.filter(q=>q.id!==p.id&&count(q.id)<2));
    return step('Link front paws with your crew',count(p.id)<2?teammate:null,2,'Tap Grab to link paws');
  }
  return step(d.secured?'Deploy your parachute':'Wait for your teammates to secure their crates');
}

export const GUIDE_CHAPTERS=Object.freeze({
  moonleaf:zooGuide, parking:parkingGuide, city:cityGuide, takeoff:cityGuide, airborne:planeGuide, skydiving:skydivingGuide,
});

export function guideFor(w){
  const me=w.me(),s=w.snap;
  if(!me?.act||!s.me||!w.defs||s.phase!=='play')return null;
  const objects=w.defs.objects.map((o,i)=>({...o,state:s.os[i]}));
  const find=id=>objects.find(o=>o.id===id);
  const chapter=GUIDE_CHAPTERS[s.obj.stage||w.zoo.id];
  const next=chapter?.(w,me,find,objects);
  if(!next?.target)return next;
  const origin=s.me.vehicle?(s.cars?.find(c=>c.id===me.carId)||s.obj.parking.car):me;
  const closeEnough=distance(origin,next.interaction||next.target)<=next.range;
  const text=closeEnough?next.arrival:next.text;
  if(distance(origin,next.target)<=ARROW_RADIUS)return step(text);
  return {...next,text,origin};
}

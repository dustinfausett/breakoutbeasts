import {Game,TICK} from './game.js';
import {clothesFor, disguiseSignature, isDisguised} from './wardrobe.js';
import {dist,lineOfSight} from './util.js';
import {ANIMALS,ANIMAL_IDS} from './animals.js';
import {moveBody} from './physics.js';
import {makeKeepers} from './staff.js';
import {compromiseUniform} from './uniforms.js';
import {stepDances} from './dance.js';

const AUTOPILOT=['Set the route to San Diego','Set cruise mode','Engage autopilot'];
const EXIT_SECONDS=.75;
const REPLICA_HOLD=2.5;
const DECK_ROUTES={
  'cargo-stairs':['cargo',[5,45]],'cabin-stairs':['upper',[5,35]],
  'cockpit-door':['cockpit',[9,8]],'cabin-door':['upper',[9,12]],
};
const PARTS=['fasteners','stuffing','fabric'];
const CAGE_SPOTS=[[5,56],[9,56],[5,61],[13,61]];
const DEATHS=[
  'You stuck the landing. The landing stuck back. You died on impact.',
  'Gravity wins by a landslide. You died on impact.',
  'That was a parachute-free pancake landing. You died on impact.',
];
const at=(p,o,range=1.65)=>dist(p.x,p.y,o.x+.5,o.y+.5)<range;
const center=([x,y])=>[x+.5,y+.5];
const moveIntent=input=>Math.hypot(input.mx||0,input.my||0)>.15;

export class AirborneGame extends Game {
  constructor(args){
    super({...args,zooId:'airborne',options:{...args.options,staff:false}});
    this.npcs=[];
    this.autopilot=0;
    this.kits=[];
    this.usedStuffing=new Set();
    this.cages=[];
    const bags=this.objects.filter(o=>o.kind==='airLuggage');
    const shuffle=items=>items.map(o=>[this.rng(),o.id]).sort((a,b)=>a[0]-b[0]).map(([,id])=>id);
    this.flashlightBag=shuffle(bags)[0];
    this.disguises=new Map(ANIMAL_IDS.map(animal=>[
      animal,new Map(shuffle(bags).slice(0,4).map(id=>[id,Math.floor(this.rng()*3)])),
    ]));
    this.outcome=null;
    this.pockets=0;
    this.wanted=new Set();
    this.alerted=false;
    this.passengers=this.zoo.seats.filter(s=>(s.row+s.column)%3!==1).map(s=>({
      ...s,id:'passenger-'+s.index,x:s.x+.5,y:s.y+.5,alert:s.index%4===2,picked:false,color:s.index%4,
    }));
    this.marshalSeat=this.passengers[Math.floor(this.rng()*this.passengers.length)].index;
    this.replicaSources=[
      new Set(shuffle(this.passengers.filter(p=>p.index!==this.marshalSeat)).slice(0,12)),
      new Set(shuffle(bags).slice(0,10)),
      new Set(shuffle(this.objects.filter(o=>o.kind==='airUnderSeat')).slice(0,4)),
    ];
    for(const passenger of this.passengers)this.obj('cabin-seat-'+passenger.index).walkable=false;
    for(const p of this.activePlayers())this.initAirbornePlayer(p);
    this.rebuildBlock();
    this.drainEvents();
  }

  initAirbornePlayer(p,seat){
    const used=new Set(this.activePlayers().filter(q=>q!==p).map(q=>q.airSeat));
    p.airSeat=seat??this.zoo.cockpitSeats.findIndex((_,index)=>!used.has(index));
    Object.assign(p,{hiddenSeat:null,hidden:false,caged:false,capturedT:0,escaped:true,
      airStatus:'aboard',airDrag:null,decoy:false,parachute:false,wearingChute:false,grace:0,
      flashlight:false,lightOn:false,money:p.money||0,owned:p.owned||[],outfit:p.outfit||{},tools:p.tools||[],food:p.food||{}});
    if(!Object.keys(p.outfit).length){
      for(const item of clothesFor(p.animal).filter(c=>c.style===0)){
        p.outfit[item.slot]=item.id;
        if(!p.owned.includes(item.id))p.owned.push(item.id);
      }
    }
    this._place(p,'cockpit',this.zoo.cockpitSeats[p.airSeat]);
    this.rebuildFlightRoster();
  }

  rebuildFlightRoster(){
    const crew=this.activePlayers();
    while(this.cages.length<Math.ceil(crew.length/2)){
      const index=this.cages.length;
      const [x,y]=center(CAGE_SPOTS[index]);
      this.cages.push({id:'rescue-cage-'+index,kind:'cage',animal:ANIMAL_IDS[index],x,y,location:'cargo',chute:false,status:'aboard'});
    }
    this.kits=this.kits.filter(kit=>crew.some(p=>p.id===kit.owner));
    for(const kit of this.kits){
      if(!kit.replica)kit.parts=kit.parts.map(id=>crew.some(p=>p.id===id)?id:null);
    }
    const limit=Math.ceil(crew.length/3);
    if(this.kits.length>limit){
      const priority=k=>k.replica?4:k.parts.filter(Boolean).length;
      this.kits.sort((a,b)=>priority(b)-priority(a));
      this.kits.length=limit;
    }
    for(const p of crew){
      if(this.kits.length>=limit)break;
      if(!p.decoy&&!this.kits.some(kit=>kit.owner===p.id))this.kits.push({owner:p.id,parts:[null,null,null],replica:null});
    }
  }

  removePlayer(id){
    super.removePlayer(id);
    this.rebuildFlightRoster();
  }

  rejoinAirborne(id,animal){
    const old=this.players.get(id);
    if(old?.airStatus!=='dead'||this.phase!=='play')return false;
    this.kits=this.kits.filter(kit=>kit.owner!==id);
    if(old.flashlight)this.flashlightTaken=false;
    const enc=this.zoo.enclosures.find(e=>e.animal===animal);
    const p=this._newPlayer({id,name:old.name,animal},enc);
    this.players.set(id,p);
    this.initAirbornePlayer(p,old.airSeat);
    p.grace=6;
    return true;
  }

  objectsToDrag(){
    return [...this.cages.filter(c=>c.status==='aboard'),...this.kits.map(kit=>kit.replica).filter(Boolean)];
  }

  nearBody(p,body,range=1.65){
    return p.location===body.location&&dist(p.x,p.y,body.x,body.y)<range;
  }

  availableKit(p,part){
    const minimum=Math.min(3,this.activePlayers().length);
    return this.kits.find(k=>!k.parts[part]&&!k.replica&&
      (k.parts.filter(Boolean).length-new Set(k.parts.filter(Boolean)).size+Number(k.parts.includes(p.id))<=3-minimum));
  }

  clearAirPath(p,q){
    return lineOfSight(p.x,p.y,q.x,q.y,(x,y)=>this.visionBlocked(x,y));
  }

  collectPart(p,part){
    const kit=this.availableKit(p,part);
    if(!kit)return false;
    kit.parts[part]=p.id;
    this.msg(p,`Found replica ${PARTS[part]} for seat ${this.players.get(kit.owner).airSeat+1}.`);
    return true;
  }

  craftKit(p,owner){
    return this.kits.find(k=>(owner===undefined||k.owner===owner)&&!k.replica&&k.parts.every(Boolean)&&k.parts.includes(p.id)&&
      k.parts.every(id=>{
        const q=this.players.get(id);
        return q.airStatus==='aboard'&&!q.caged&&q.connected&&this.nearBody(p,q,1.7);
      }));
  }

  _place(p,location,tile){
    p.location=location;
    [p.x,p.y]=center(tile);
    p.safe=[p.x,p.y];
    p.hold=null;
    p.hiddenSeat=null;
    p.hidden=false;
  }

  step(dt=TICK){
    if(this.phase!=='play')return;
    this.time+=dt;this.tick++;
    for(const id of this.order)this._stepPlayer(this.players.get(id),dt);
    this.stepTransport(dt);
    this.stepCrafting(dt);
    stepDances(this);
    for(const marshal of this.staff)this._stepMarshal(marshal,dt);
    const crew=this.activePlayers();
    if(crew.length&&crew.every(p=>p.airStatus==='jumped'&&this.time-p.airJumpAt>=EXIT_SECONDS)){
      this.outcome=this.readyToJump?'escaped':'incomplete';
      this.phase='complete';
    }
  }

  inOwnEnclosure(p){return !!p.caged;}
  abilityTarget(p){return p.flashlight&&p.airStatus==='aboard'?{text:p.lightOn?'Turn flashlight off':'Turn flashlight on',run:()=>{p.lightOn=!p.lightOn;}}:null;}
  _useAbility(p){this.abilityTarget(p)?.run();}
  _postMove(p){p.hidden=p.hiddenSeat!==null&&!p.moving;p.safe=[p.x,p.y];}
  _needsRescuer(){
    return this.activePlayers().some(q=>q.connected&&q.airStatus==='aboard'&&!q.caged);
  }

  _stepPlayer(p,dt){
    if(!p.active||p.airStatus!=='aboard')return;
    if(p.caged){
      const cage=this.cages.find(c=>c.id===p.caged);
      if(p.connected&&p.input.e&&!this._needsRescuer()){
        p.hold??={kind:'airCageEscape',t:0,need:3.5};
        p.hold.t+=dt;
        if(p.hold.t>=p.hold.need)this._freeCage(cage);
      }else p.hold=null;
      return;
    }
    if(p.connected&&p.hiddenSeat!==null&&moveIntent(p.input)){
      p.hiddenSeat=null;p.hidden=false;
    }
    if(!p.input.b||!p.connected||p.flinch>0)p.airDrag=null;
    if(p.connected&&p.input.b&&!p.prevB&&!p.hold){
      const body=this.objectsToDrag().find(o=>this.nearBody(p,o,1.45)&&
        this.clearAirPath(p,o));
      if(body){
        p.airDrag=body.id;p.prevB=true;p.biteAnimT=.35;p.dance=null;
        p.hiddenSeat=null;p.hidden=false;
      }
    }
    const start=[p.x,p.y];
    const deck=p.location;
    super._stepPlayer(p,dt);
    if(p.airDrag&&p.moving&&p.location===deck){
      // Transport handles walking on the same deck. Keep the landing after a deck change.
      [p.x,p.y]=start;p.safe=start;p.moving=false;
    }
  }
  detectable(p){
    return p.airStatus==='aboard'&&this.alerted&&!p.caged&&(!isDisguised(p)||this.wanted.has(disguiseSignature(p)))&&super.detectable(p);
  }
  canSee(s,p){return s.scene===(p.location||s.scene)&&super.canSee(s,p);}
  _fireDart(){}
  _canSteal(){return false;}

  get pocketGoal(){return Math.min(12,Math.max(3,this.activePlayers().length+2));}
  get readyToJump(){
    return this.pockets>=this.pocketGoal&&this.autopilot===AUTOPILOT.length&&
      this.activePlayers().every(p=>p.decoy&&(p.wearingChute||p.airStatus==='jumped'))&&this.cages.every(c=>c.status==='saved');
  }

  interactTarget(p){
    if(this.outcome||!p?.active||p.airStatus!=='aboard'||p.capturedT>0||p.dragging!=null)return null;
    if(p.hiddenSeat!==null)return {text:'Stand up',run:()=>{p.hiddenSeat=null;p.hidden=false;}};
    const hint=text=>({text,idle:true});
    if(p.caged)return this._needsRescuer()?hint('A teammate must open the cargo cage'):{text:'Hold E to open the emergency latch',run:()=>{}};
    const nearby=this.objects.filter(o=>at(p,o)).sort((a,b)=>dist(p.x,p.y,a.x+.5,a.y+.5)-dist(p.x,p.y,b.x+.5,b.y+.5));
    let fallback=null;
    for(const o of nearby.filter(o=>['airStairs','airDoorway','airExit'].includes(o.kind))){
      const target=this._airTarget(p,o);
      if(target?.run)return target;
      fallback??=target;
    }
    const cage=this.cages.find(c=>c.status==='aboard'&&this.nearBody(p,c,1.45));
    if(cage&&!p.airDrag){
      if(p.parachute&&!cage.chute)return {text:'Attach a parachute to the cage',run:()=>{
        cage.chute=true;p.parachute=false;
      }};
      if(this.activePlayers().some(q=>q.caged===cage.id))return {text:'Release captured teammates',run:()=>{
        this._freeCage(cage);
      }};
      fallback??=hint(cage.chute?'Parachute attached · hold bite to drag':'Hold bite to drag · bring a parachute for the cage');
    }
    if(p.airDrag)return fallback;
    for(const o of nearby.filter(o=>!['airStairs','airDoorway','airExit','airSeat','airUnderSeat'].includes(o.kind))){
      const target=this._airTarget(p,o);
      if(target?.run)return target;
      fallback??=target;
    }
    for(const o of nearby.filter(o=>o.kind==='airSeat'||o.kind==='airUnderSeat')){
      const target=this._airTarget(p,o);
      if(target?.run)return target;
      fallback??=target;
    }
    const kit=this.craftKit(p);
    if(kit){
      return {
        text:this.activePlayers().length===1?'Hold E to build the replica':'Hold E together to build the replica',
        run:()=>{p.hold={kind:'airCraft',owner:kit.owner,t:0,need:REPLICA_HOLD};},
      };
    }
    return fallback;
  }

  _airHold(o,text,need,p){
    return {text,run:()=>{p.hold={kind:'airborne',obj:o.id,state:o.state,btn:'e',t:0,need};}};
  }

  _airTarget(p,o){
    const hold=(text,seconds)=>this._airHold(o,text,seconds,p);
    const hint=text=>({text,idle:true});
    switch(o.kind){
      case 'airStairs':
      case 'airDoorway': {
        const body=this.objectsToDrag().find(q=>q.id===p.airDrag);
        if(body?.kind==='cage'&&o.kind==='airDoorway')return hint('Bring the cage to the side jump door');
        if(body&&!this.nearBody(p,body,1.8))return hint('Bring what you are dragging closer to the doorway');
        return {text:o.label,run:()=>this.changeDeck(p,...DECK_ROUTES[o.id],body)};
      }
      case 'airSeat': {
        const passenger=this.passengers.find(n=>n.index===o.index&&(n.index!==this.marshalSeat||!this.alerted));
        if(passenger)return passenger.picked&&(passenger.partTaken||!this.replicaSources[0].has(passenger.id)||!this.availableKit(p,0))?hint('This passenger has already been pickpocketed'):
          hold('Hold E to pickpocket',1.35);
        if(this.activePlayers().some(q=>q.hiddenSeat===o.index))return hint('Seat occupied');
        return {text:'Sit in the empty seat to hide',run:()=>{
          [p.x,p.y]=center([o.x,o.y]);p.hiddenSeat=o.index;p.hidden=true;
        }};
      }
      case 'airUnderSeat':
        if(!this.availableKit(p,2))return null;
        if(o.state)return hold('Hold E to pick up the replica fabric',.65);
        return p.searchedSeats?.has(o.id)?null:hold('Hold E to search under the seat',1);
      case 'airCockpitSeat':
        return o.index===p.airSeat?hint(p.decoy?'Your replica is in place':'Drag your replica to this seat'):null;
      case 'airParachute':
        if(p.parachute)return p.wearingChute?hint('You are carrying a spare parachute for a cage'):
          hold('Hold E to put on your parachute',1);
        return hold(p.wearingChute?'Hold E to take a parachute for a cage':'Hold E to take a parachute',1);
      case 'airLuggage':return hold('Hold E to rummage through luggage',1.7);
      case 'airAutopilot':
        if(o.index<this.autopilot)return hint(`${AUTOPILOT[o.index]} — done`);
        return o.index===this.autopilot?hold(`Hold E: ${AUTOPILOT[o.index]}`,1.3):
          hint(`First: ${AUTOPILOT[this.autopilot]}`);
      case 'airExit':
        if(!this.gate('air-exit').state)return hold('Hold E to open the side door',1.5);
        return p.airDrag?hint('Bring the cage to the open side door'):{text:'Jump out',run:()=>this.jump(p)};
      default:return null;
    }
  }

  _continueHold(p,inp,dt){
    const h=p.hold;
    if(h.kind==='airCraft'){
      if(!inp.e||moveIntent(inp)||!this.craftKit(p,h.owner))p.hold=null;
      return;
    }
    if(h.kind!=='airborne'){super._continueHold(p,inp,dt);return;}
    const o=this.obj(h.obj);
    if(!inp.e||!p.connected||moveIntent(inp)||p.caged||!at(p,o)||o.kind==='airUnderSeat'&&o.state!==h.state){
      p.hold=null;return;
    }
    h.t+=dt;
    if(h.t+1e-8<h.need)return;
    p.hold=null;
    this._finishAirAction(p,o);
  }

  _finishAirAction(p,o){
    if(o.kind==='airExit'){this.openGate(this.gate('air-exit'));o.state=1;return;}
    if(!this._airTarget(p,o)?.run)return;
    switch(o.kind){
      case 'airSeat':this._pickPassenger(p,o);break;
      case 'airUnderSeat':
        if(!o.state){
          if(!this.replicaSources[2].has(o.id)){
            (p.searchedSeats??=new Set()).add(o.id);
            this.msg(p,'Nothing under this seat. Try another one.');
            break;
          }
          o.state=1;
          this.msg(p,'Replica fabric found. Release E, then hold E to pick it up.');
        }else if(this.collectPart(p,2)){
          o.state=0;
          (p.searchedSeats??=new Set()).add(o.id);
        }
        break;
      case 'airParachute':
        if(p.parachute){p.wearingChute=true;p.parachute=false;}
        else p.parachute=true;
        break;
      case 'airAutopilot':this.autopilot++;o.state=1;break;
      case 'airLuggage':this.rummage(p,o);break;
    }
  }

  stepCrafting(dt){
    for(const kit of this.kits){
      if(kit.replica||!kit.parts.every(Boolean))continue;
      const contributors=[...new Set(kit.parts)].map(id=>this.players.get(id));
      const p=contributors[0];
      const assembling=contributors.filter(q=>q.hold?.kind==='airCraft'&&q.hold.owner===kit.owner);
      const working=assembling.length===contributors.length&&assembling.every(q=>
        q.connected&&q.airStatus==='aboard'&&!q.caged&&!q.airDrag&&q.input.e&&
        !moveIntent(q.input)&&this.nearBody(p,q,1.7)&&this.clearAirPath(p,q));
      const progress=working?p.hold.t+dt:0;
      for(const q of assembling)q.hold.t=progress;
      if(progress+1e-8<REPLICA_HOLD)continue;
      const owner=this.players.get(kit.owner);
      kit.replica={id:'replica-'+kit.owner,kind:'replica',animal:owner.animal,x:p.x,y:p.y,location:p.location};
      for(const q of assembling)q.hold=null;
      this.emit({k:'airReplica',seat:owner.airSeat+1});
    }
  }

  changeDeck(p,location,tile,body){
    if(body){
      const team=this.activePlayers().filter(q=>q.airDrag===body.id&&this.nearBody(q,body,2));
      for(const member of team){
        if(member!==p)member.prevE=true;
        this._place(member,location,tile);
      }
      [body.x,body.y]=center(tile);
      body.location=location;
      this.moveCaptives(body);
    }else this._place(p,location,tile);
  }

  moveCaptives(body){
    for(const p of this.activePlayers().filter(q=>q.caged===body.id)){
      p.x=body.x;p.y=body.y;p.location=body.location;
    }
  }

  stepTransport(dt){
    const bodies=this.objectsToDrag();
    for(const body of bodies){
      const team=this.activePlayers().filter(p=>p.airDrag===body.id&&p.input.b&&p.connected&&this.nearBody(p,body,2.1));
      const pullers=team.filter(p=>moveIntent(p.input)&&!p.hold);
      if(!pullers.length)continue;
      const old=[body.x,body.y];
      const [mx,my]=pullers.reduce(([x,y],p)=>[x+p.input.mx,y+p.input.my],[0,0]);
      const baseSpeed=Math.min(...team.map(p=>ANIMALS[p.animal].speed));
      const speed=baseSpeed*Math.min(.5+.23*(team.length-1),1.2);
      const factor=speed*dt/Math.max(pullers.length,Math.hypot(mx,my));
      if(moveBody(this,body,mx*factor,my*factor,null))body.hauled=true;
      for(const p of team){
        moveBody(this,p,body.x-old[0],body.y-old[1],null);
        p.moving=body.x!==old[0]||body.y!==old[1];
      }
      this.moveCaptives(body);
    }
    for(const p of this.activePlayers()){
      if(p.airDrag&&!bodies.some(body=>body.id===p.airDrag&&this.nearBody(p,body,2.1)))p.airDrag=null;
    }
    for(const kit of [...this.kits]){
      const body=kit.replica,owner=this.players.get(kit.owner);
      if(!body?.hauled||body.location!=='cockpit'||!at(body,this.obj('cockpit-seat-'+owner.airSeat),.9))continue;
      owner.decoy=true;
      this.kits=this.kits.filter(k=>k!==kit);
      for(const p of this.activePlayers())if(p.airDrag===body.id)p.airDrag=null;
      this.rebuildFlightRoster();
    }
    if(!this.gate('air-exit').state)return;
    for(const cage of this.cages){
      if(cage.status!=='aboard'||cage.location!=='upper'||!at(cage,this.obj('side-door'),1.25))continue;
      cage.status=cage.chute?'saved':'lost';
      cage.exitAt=this.time;
      for(const p of this.activePlayers()){
        if(p.airDrag===cage.id)p.airDrag=null;
        if(p.caged===cage.id)this.jump(p,cage.chute);
      }
      this.emit({k:'airCageExit',saved:cage.chute});
    }
  }

  jump(p,safe=p.wearingChute){
    p.airStatus=safe?'jumped':'dead';
    p.moving=false;
    p.airJumpAt=this.time;
    p.airDrag=null;p.hold=null;p.dance=null;p.caged=false;
    if(safe){
      p.location='upper';p.face='right';
      this.emit({k:'airJump',pid:p.id});
    }
    else {
      p.airDeath=DEATHS[Math.floor(this.rng()*DEATHS.length)];
      this.emit({k:'airDeath',pid:p.id,text:p.airDeath});
    }
  }

  _pickPassenger(p,o){
    const passenger=this.passengers.find(n=>n.index===o.index);
    if(!passenger||this.alerted&&passenger.index===this.marshalSeat)return;
    if(!passenger.partTaken&&this.replicaSources[0].has(passenger.id))passenger.partTaken=this.collectPart(p,0);
    if(passenger.picked)return;
    passenger.picked=true;
    this.pockets++;
    p.money+=3;
    this.emit({k:'cash',pid:p.id,amount:3});
    if(passenger.alert||passenger.index===this.marshalSeat)this._report(p);
  }

  _report(p){
    this.wanted.add(disguiseSignature(p));
    if(p.uniform)compromiseUniform(this,p.uniform);
    if(this.alerted){this.msg(p,'A passenger recognized that outfit. Try the cargo luggage.');return;}
    this.alerted=true;
    this.obj('cabin-seat-'+this.marshalSeat).walkable=true;
    this.defsVersion++;
    this.rebuildBlock();
    const from=this.zoo.seats[this.marshalSeat];
    const [marshal]=makeKeepers([{route:[[6,14],[6,34],[12,34],[12,14],[9,11]],start:0}],1);
    Object.assign(marshal,{id:this.nid++,scene:'upper',police:true,x:from.x+.5,y:from.y+.5,
      state:'investigate',goal:[Math.floor(p.x),Math.floor(p.y)],path:null,sweepAt:this.time+18});
    this.staff.push(marshal);
    this.emit({k:'airMarshal',pid:p.id});
  }

  rummage(p,bag){
    (p.searchedBags??=new Set()).add(bag.id);
    const part=this.replicaSources[1].has(bag.id)&&!this.usedStuffing.has(bag.id)&&this.collectPart(p,1);
    if(part)this.usedStuffing.add(bag.id);
    if(bag.id===this.flashlightBag&&!this.flashlightTaken){
      this.flashlightTaken=true;p.flashlight=true;
      this.msg(p,'Found a flashlight. Press Space to turn it on.');
      return;
    }
    const style=this.disguises.get(p.animal).get(bag.id);
    if(style===undefined||p.searchedClothes?.has(bag.id)){
      if(!part)this.msg(p,'Nothing in this bag fits you.');
      return;
    }
    const styles=[style,(style+1)%3,(style+2)%3].map(i=>clothesFor(p.animal).filter(c=>c.style===i));
    const chosen=styles.find(set=>set.some(c=>p.outfit[c.slot]!==c.id));
    if(!chosen)return;
    (p.searchedClothes??=new Set()).add(bag.id);
    p.uniform=null;p.disguiseBlown=false;
    for(const item of chosen){p.outfit[item.slot]=item.id;if(!p.owned.includes(item.id))p.owned.push(item.id);}
    this.wanted.delete(disguiseSignature(p));
    this.msg(p,'New disguise on.');
  }

  _stepMarshal(s,dt){
    if(s.state==='patrol'&&this.time>=s.sweepAt){
      const inCabin=s.scene==='upper';
      const cargo=inCabin?!s.lastCargo:s.scene==='cargo';
      const stairs=inCabin?(cargo?[4,36]:[9,11]):(cargo?[4,44]:[9,9]);
      if(dist(s.x,s.y,...center(stairs))<.3){
        const dest=inCabin?(cargo?[5,45]:[9,8]):(cargo?[5,35]:[9,12]);
        [s.x,s.y]=center(dest);
        s.scene=inCabin?(cargo?'cargo':'cockpit'):'upper';
        s.lastCargo=cargo;
        s.route=s.scene==='cargo'?[[5,47],[9,54],[5,59],[4,44]]:
          s.scene==='cockpit'?[[6,8],[6,4],[12,4],[12,8],[9,9]]:[[6,14],[6,34],[12,34],[12,14],[9,11]];
        s.wp=0;s.path=null;s.sweepAt=this.time+18;
      }else if(s.route[s.wp]!==s.stairGoal){
        s.stairGoal=stairs;s.route=[stairs];s.wp=0;s.path=null;
      }
    }
    super._stepStaff(s,dt);
  }

  _capture(s,p){
    if(p.caged||p.airStatus!=='aboard')return;
    const cage=this.cages.find(c=>c.status==='aboard'&&c.location==='cargo')||
      this.cages.find(c=>c.status==='aboard');
    if(!cage||cage.open){p.grace=6;return;}
    this.stats.captures++;
    this.emit({k:'capture',pid:p.id,x:p.x,y:p.y});
    this._place(p,cage.location,[Math.floor(cage.x),Math.floor(cage.y)]);
    p.caged=cage.id;p.grace=2;p.capturedT=0;p.shell=false;p.dance=null;p.airDrag=null;
    s.state='return';s.target=null;s.path=null;
    this.msg(p,'The air marshal locked you in a cargo cage.');
  }

  _freeCage(cage){
    cage.open=true;
    for(const p of this.activePlayers().filter(q=>q.caged===cage.id)){
      p.caged=false;p.grace=6;p.hold=null;
    }
    this.emit({k:'airCageOpen'});
  }

  objectives(){
    const crew=this.activePlayers();
    return {stage:'airborne',keys:{active:false,need:0},exit:{open:!!this.gate('air-exit').state,done:this.outcome==='escaped'},
      airborne:{pockets:this.pockets,pocketGoal:this.pocketGoal,autopilot:this.autopilot,autopilotGoal:AUTOPILOT.length,
        ready:this.readyToJump,outcome:this.outcome,alerted:this.alerted,
        cages:this.cages.map(c=>({...c})), replicas:this.kits.flatMap(k=>k.replica?[{...k.replica}]:[]),
        kits:this.kits.map(k=>({seat:this.players.get(k.owner).airSeat,parts:[...k.parts],built:!!k.replica})),
        crew:crew.map(p=>({id:p.id,name:p.name,animal:p.animal,seat:p.airSeat,status:p.airStatus,
          decoy:p.decoy,parachute:p.parachute,wearing:p.wearingChute,caged:!!p.caged}))}};
  }

  snapshot(){
    const snap=super.snapshot();
    snap.humans=this.passengers.filter(n=>n.index!==this.marshalSeat||!this.alerted).map(n=>({
      id:n.id,scene:'upper',x:n.x,y:n.y,d:Math.PI/2,color:n.color,empty:n.picked,
    }));
    snap.pl=snap.pl.map(q=>{
      const p=this.players.get(q.id);
      const jump=(this.time-p.airJumpAt)/EXIT_SECONDS;
      const airJump=p.airStatus==='jumped'&&jump<1;
      return {...q,location:p.location,outfit:p.outfit,caged:!!p.caged,airChute:p.wearingChute,
        airStatus:p.airStatus,lightOn:p.lightOn,airJump,...(airJump?{x:17.1+jump*4.5,y:p.y+jump*1.5}:null)};
    });
    snap.st=snap.st.map(q=>({...q,scene:this.staff[0].scene,police:true}));
    return snap;
  }

  personal(pid){
    const me=super.personal(pid);
    if(!me)return me;
    const p=this.players.get(pid);
    return {...me,airDeath:p.airDeath,airDrag:p.airDrag,flashlight:p.flashlight,guideSearched:[...(p.searchedBags||[]),...(p.searchedSeats||[])],special:me.special||!!p.airDrag||p.airStatus!=='aboard'||!!p.caged};
  }

  results(){
    return {stage:'airborne',outcome:this.outcome,zoo:this.zoo.name,time:Math.round(this.time),captures:this.stats.captures,
      players:this.order.map(id=>{const p=this.players.get(id);return {name:p.name,animal:p.animal,active:p.active};})};
  }
}

import {Game,TICK} from './game.js';
import {clothesFor, disguiseSignature, isDisguised} from './wardrobe.js';
import {dist,lineOfSight} from './util.js';
import {makeKeepers} from './staff.js';
import {compromiseUniform} from './uniforms.js';
import {stepDances} from './dance.js';

const AUTOPILOT=['Set the route to San Diego','Set cruise mode','Engage autopilot'];
const DOOR_HOLD=1.5;
const at=(p,o,range=1.65)=>dist(p.x,p.y,o.x+.5,o.y+.5)<range;
const center=([x,y])=>[x+.5,y+.5];
const moveIntent=input=>Math.hypot(input.mx||0,input.my||0)>.15;

export class AirborneGame extends Game {
  constructor(args){
    super({...args,zooId:'airborne',options:{...args.options,staff:false}});
    this.npcs=[];
    this.autopilot=0;
    this.doorProgress=0;
    this.outcome=null;
    this.pockets=0;
    this.wanted=new Set();
    this.alerted=false;
    this.passengers=this.zoo.seats.filter(s=>(s.row+s.column)%3!==1).map(s=>({
      ...s,id:'passenger-'+s.index,x:s.x+.5,y:s.y+.5,alert:s.index%4===2,picked:false,color:s.index%4,
    }));
    this.marshalSeat=this.passengers[Math.floor(this.rng()*this.passengers.length)].index;
    for(const passenger of this.passengers)this.obj('cabin-seat-'+passenger.index).walkable=false;
    for(const p of this.activePlayers())this.initAirbornePlayer(p);
    this.openGate(this.gate('cargo-cage'));
    this.drainEvents();
  }

  initAirbornePlayer(p){
    const used=new Set(this.activePlayers().filter(q=>q!==p).map(q=>q.airSeat));
    p.airSeat=this.zoo.cockpitSeats.findIndex((_,index)=>!used.has(index));
    Object.assign(p,{location:'upper',hiddenSeat:null,hidden:false,caged:false,capturedT:0,escaped:true,
      airSupplies:false,replica:false,decoy:false,parachute:false,wearingChute:false,grace:0,
      money:p.money||0,owned:p.owned||[],outfit:p.outfit||{},tools:p.tools||[],food:p.food||{}});
    if(!Object.keys(p.outfit).length){
      for(const item of clothesFor(p.animal).filter(c=>c.style===0)){
        p.outfit[item.slot]=item.id;
        if(!p.owned.includes(item.id))p.owned.push(item.id);
      }
    }
    this._place(p,'upper',this.zoo.cockpitSeats[p.airSeat]);
  }

  removePlayer(id){
    super.removePlayer(id);
    const p=this.players.get(id);
    if(p){p.hiddenSeat=null;p.caged=false;}
    if(!this.activePlayers().some(q=>q.caged))this.openGate(this.gate('cargo-cage'));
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
    if(this.outcome){this._animateExit(dt);return;}
    for(const id of this.order){
      this._stepPlayer(this.players.get(id),dt);
      if(this.outcome)return;
    }
    stepDances(this);
    this._stepSideDoor(dt);
    if(this.outcome)return;
    for(const marshal of this.staff)this._stepMarshal(marshal,dt);
  }

  inOwnEnclosure(p){return !!p.caged;}
  abilityTarget(){return null;}
  _postMove(p){p.hidden=p.hiddenSeat!==null&&!p.moving;p.safe=[p.x,p.y];}
  _stepPlayer(p,dt){
    if(p.active&&p.connected&&p.hiddenSeat!==null&&moveIntent(p.input)){
      p.hiddenSeat=null;p.hidden=false;
    }
    super._stepPlayer(p,dt);
  }
  detectable(p){
    return this.alerted&&!p.caged&&(!isDisguised(p)||this.wanted.has(disguiseSignature(p)))&&super.detectable(p);
  }
  canSee(s,p){return s.scene===(p.location||s.scene)&&super.canSee(s,p);}
  _fireDart(){}
  _canSteal(){return false;}

  get pocketGoal(){return Math.min(12,Math.max(3,this.activePlayers().length+2));}
  get readyToJump(){
    const crew=this.activePlayers();
    return crew.length>0&&this.pockets>=this.pocketGoal&&this.autopilot===AUTOPILOT.length&&
      crew.every(p=>p.decoy&&p.wearingChute);
  }

  interactTarget(p){
    if(this.outcome||!p?.active||p.capturedT>0||p.dragging!=null)return null;
    if(p.hiddenSeat!==null)return {text:'Stand up',run:()=>{p.hiddenSeat=null;p.hidden=false;}};
    if(p.caged){
      const latch=this.obj('cage-release');
      return at(p,latch,2.7)?this._airHold(latch,'Hold E: open the emergency latch from inside',3.5,p):
        {text:'Move toward the emergency latch at the front of the cage',idle:true};
    }
    const nearby=this.objects.filter(o=>at(p,o)).sort((a,b)=>dist(p.x,p.y,a.x+.5,a.y+.5)-dist(p.x,p.y,b.x+.5,b.y+.5));
    let hint=null;
    for(const o of nearby){
      if(o.kind==='airSeat')continue;
      const target=this._airTarget(p,o);
      if(target?.run)return target;
      hint??=target;
    }
    const door=this.obj('side-door');
    if(p.location==='upper'&&at(p,door,this.readyToJump?5:1.65))return this._airTarget(p,door);
    for(const o of nearby){
      if(o.kind!=='airSeat')continue;
      const target=this._airTarget(p,o);
      if(target?.run)return target;
      hint??=target;
    }
    return hint;
  }

  _airHold(o,text,need,p){
    return {text,run:()=>{p.hold={kind:'airborne',obj:o.id,btn:'e',t:0,need};}};
  }

  _airTarget(p,o){
    const hold=(text,seconds)=>this._airHold(o,text,seconds,p);
    const hint=text=>({text,idle:true});
    switch(o.kind){
      case 'airStairs': return {text:o.label,run:()=>{
        if(o.id==='cargo-stairs')this._place(p,'cargo',[5,45]);
        else this._place(p,'upper',[5,35]);
      }};
      case 'airSeat': {
        const passenger=this.passengers.find(n=>n.index===o.index&&(n.index!==this.marshalSeat||!this.alerted));
        if(passenger)return passenger.picked?hint('This passenger has already been pickpocketed'):
          hold(passenger.alert?'Hold E: pickpocket a watchful passenger':'Hold E: pickpocket passenger',1.35);
        if(this.activePlayers().some(q=>q.hiddenSeat===o.index))return hint('Seat occupied');
        return {text:'Sit in the empty seat to hide',run:()=>{
          [p.x,p.y]=center([o.x,o.y]);p.hiddenSeat=o.index;p.hidden=true;
        }};
      }
      case 'airSupplies':
        if(p.airSupplies||p.replica||p.decoy)return hint('You already have your replica materials');
        return this.pockets>=this.pocketGoal?hold('Hold E: take replica supplies',1):
          hint(`Pickpocket ${this.pocketGoal-this.pockets} more passengers to get supplies`);
      case 'airBench':
        return p.airSupplies?hold('Hold E: build your animal replica',2.5):hint('Bring your own replica supplies');
      case 'airCockpitSeat':
        if(o.index!==p.airSeat)return null;
        return p.replica?hold('Hold E: leave your replica in your seat',1.25):
          hint(p.decoy?'Your replica is in place':'Bring your own replica to this seat');
      case 'airParachute':
        if(p.wearingChute)return hint('Your parachute is on');
        return p.parachute?hold('Hold E: put on your parachute',1):hold('Hold E: take a parachute',1);
      case 'airLuggage':return hold('Hold E: rummage for a new disguise',1.7);
      case 'airAutopilot':
        if(o.index<this.autopilot)return hint(`${AUTOPILOT[o.index]} — done`);
        return o.index===this.autopilot?hold(`Hold E: ${AUTOPILOT[o.index]}`,1.3):
          hint(`First: ${AUTOPILOT[this.autopilot]}`);
      case 'airLatch':
        return this.activePlayers().some(q=>q.caged)?hold('Hold E: release the captured animals',1.2):hint('The cargo cage is empty');
      case 'airExit':
        return hold(this.readyToJump?'Everyone hold E here to open the side door and jump':'DANGER: opening now will end the round in a loss',this.readyToJump?Infinity:DOOR_HOLD);
      default:return null;
    }
  }

  _continueHold(p,inp,dt){
    const h=p.hold;
    if(h.kind!=='airborne'){super._continueHold(p,inp,dt);return;}
    const o=this.obj(h.obj),door=o.kind==='airExit';
    const range=door&&this.readyToJump?5:o.kind==='airRelease'?2.7:1.65;
    if(!inp.e||!p.connected||moveIntent(inp)||p.caged&&o.kind!=='airRelease'||!at(p,o,range)){
      p.hold=null;return;
    }
    if(door&&this.readyToJump)return;
    if(door&&h.need===Infinity){p.hold=null;return;}
    h.t+=dt;
    if(h.t<h.need)return;
    p.hold=null;
    this._finishAirAction(p,o);
  }

  _finishAirAction(p,o){
    if(o.kind==='airExit'){this._finish('early');return;}
    if(o.kind==='airRelease'||o.kind==='airLatch'){this._freeCage();return;}
    if(!this._airTarget(p,o)?.run)return;
    switch(o.kind){
      case 'airSeat':this._pickPassenger(p,o);return;
      case 'airSupplies':p.airSupplies=true;break;
      case 'airBench':p.airSupplies=false;p.replica=true;break;
      case 'airCockpitSeat':p.replica=false;p.decoy=true;break;
      case 'airParachute':if(p.parachute)p.wearingChute=true;else p.parachute=true;break;
      case 'airAutopilot':this.autopilot++;o.state=1;break;
      case 'airLuggage':this._changeClothes(p);break;
    }
  }

  _pickPassenger(p,o){
    const passenger=this.passengers.find(n=>n.index===o.index);
    if(!passenger||passenger.picked||this.alerted&&passenger.index===this.marshalSeat)return;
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
    const [marshal]=makeKeepers([{route:[[6,14],[6,34],[12,34],[12,14],[9,9]],start:0}],1);
    Object.assign(marshal,{id:this.nid++,scene:'upper',police:true,x:from.x+.5,y:from.y+.5,
      state:'investigate',goal:[Math.floor(p.x),Math.floor(p.y)],path:null,sweepAt:this.time+18});
    this.staff.push(marshal);
    this.emit({k:'airMarshal',pid:p.id});
  }

  _changeClothes(p){
    const styles=[0,1,2].map(style=>clothesFor(p.animal).filter(c=>c.style===style));
    const options=styles.filter(set=>set.some(c=>p.outfit[c.slot]!==c.id));
    const signature=set=>disguiseSignature({...p,uniform:null,outfit:Object.fromEntries(set.map(c=>[c.slot,c.id]))});
    const chosen=options.find(set=>!this.wanted.has(signature(set)))||options[0];
    this.wanted.delete(signature(chosen));
    p.uniform=null;p.disguiseBlown=false;
    for(const item of chosen){p.outfit[item.slot]=item.id;if(!p.owned.includes(item.id))p.owned.push(item.id);}
    this.msg(p,'New disguise on.');
  }

  _stepMarshal(s,dt){
    if(s.state==='patrol'&&this.time>=s.sweepAt){
      const headingDown=s.scene==='upper';
      const stairs=headingDown?[4,36]:[4,44];
      if(dist(s.x,s.y,...center(stairs))<.3){
        const dest=headingDown?[5,45]:[5,35];
        [s.x,s.y]=center(dest);
        s.scene=headingDown?'cargo':'upper';
        s.route=headingDown?[[5,47],[9,54],[5,59],[4,44]]:[[6,14],[6,34],[12,34],[12,14],[9,9]];
        s.wp=0;s.path=null;s.sweepAt=this.time+18;
      }else if(s.route[s.wp]!==s.stairGoal){
        s.stairGoal=stairs;s.route=[stairs];s.wp=0;s.path=null;
      }
    }
    super._stepStaff(s,dt);
  }

  _capture(s,p){
    if(p.caged)return;
    this.stats.captures++;
    this.emit({k:'capture',pid:p.id,x:p.x,y:p.y});
    this._place(p,'cargo',[12+p.airSeat%4,59+Math.floor(p.airSeat/4)]);
    p.caged=true;p.grace=2;p.capturedT=0;p.shell=false;p.dance=null;
    this.closeGate(this.gate('cargo-cage'));
    s.state='return';s.target=null;s.path=null;
    this.msg(p,'The air marshal locked you in the cargo cage.');
  }

  _freeCage(){
    for(const p of this.activePlayers().filter(q=>q.caged)){
      p.caged=false;p.grace=6;p.hold=null;
    }
    this.openGate(this.gate('cargo-cage'));
    this.emit({k:'airCageOpen'});
  }

  _stepSideDoor(dt){
    const crew=this.activePlayers();
    const ready=this.readyToJump&&crew.every(p=>p.connected&&!p.caged&&p.location==='upper'&&
      p.hold?.obj==='side-door'&&p.input.e&&at(p,this.obj('side-door'),5));
    this.doorProgress=ready?this.doorProgress+dt:0;
    if(this.doorProgress>=DOOR_HOLD-1e-8)this._finish('escaped');
  }

  _finish(outcome){
    this.outcome=outcome;
    this.openGate(this.gate('air-exit'));
    this.exitAnimation=0;
    for(const [i,p] of this.activePlayers().entries()){
      if(p.location==='cargo'){p.x=5.5;p.y=35.5;}
      p.jumpOrigin=[p.x,p.y];
      p.jumpLane=i;
      p.location='upper';p.hidden=false;p.caged=false;p.face='right';p.hold=null;
    }
    this.emit({k:outcome==='escaped'?'airJump':'airLoss'});
  }

  _animateExit(dt){
    this.exitAnimation+=dt;
    for(const p of this.activePlayers()){
      const t=Math.min(1,this.exitAnimation/1.2);
      const approach=Math.min(1,t*2);
      if(!p.jumpOrigin)continue;
      const [x,y]=p.jumpOrigin;
      p.x=x+(17.5-x)*approach+Math.max(0,t-.5)*9;
      p.y=y+(36.5-y)*approach+Math.max(0,t-.5)*(p.jumpLane%4-1.5)*2;
      p.moving=true;
    }
    if(this.exitAnimation>=1.2)this.phase='complete';
  }

  objectives(){
    const crew=this.activePlayers(),door=this.obj('side-door');
    return {stage:'airborne',keys:{active:false,need:0},exit:{open:!!this.outcome,done:this.outcome==='escaped'},
      airborne:{pockets:this.pockets,pocketGoal:this.pocketGoal,autopilot:this.autopilot,autopilotGoal:AUTOPILOT.length,
        ready:this.readyToJump,outcome:this.outcome,alerted:this.alerted,doorProgress:this.doorProgress/DOOR_HOLD,
        atDoor:crew.filter(p=>p.connected&&!p.caged&&at(p,door,5)).length,
        crew:crew.map(p=>({id:p.id,name:p.name,animal:p.animal,seat:p.airSeat,supplies:p.airSupplies,
          replica:p.replica,decoy:p.decoy,parachute:p.parachute,wearing:p.wearingChute,caged:!!p.caged}))}};
  }

  snapshot(){
    const snap=super.snapshot();
    snap.humans=this.passengers.filter(n=>n.index!==this.marshalSeat||!this.alerted).map(n=>({
      id:n.id,scene:'upper',x:n.x,y:n.y,d:Math.PI/2,color:n.color,empty:n.picked,
    }));
    snap.pl=snap.pl.map(q=>{
      const p=this.players.get(q.id);
      return {...q,location:p.location,outfit:p.outfit,caged:p.caged,airChute:p.wearingChute,airReplica:p.replica,airJump:this.outcome==='escaped'&&p.x>=17.5};
    });
    snap.st=snap.st.map(q=>({...q,scene:this.staff[0].scene,police:true}));
    return snap;
  }

  personal(pid){
    const me=super.personal(pid);
    if(me?.hold&&this.players.get(pid).hold?.obj==='side-door'&&this.readyToJump)me.hold.p=this.doorProgress/DOOR_HOLD;
    return me;
  }

  results(){
    return {stage:'airborne',outcome:this.outcome,zoo:this.zoo.name,time:Math.round(this.time),captures:this.stats.captures,
      players:this.order.map(id=>{const p=this.players.get(id);return {name:p.name,animal:p.animal,active:p.active};})};
  }
}

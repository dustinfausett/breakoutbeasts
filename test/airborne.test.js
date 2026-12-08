import assert from 'node:assert/strict';
import {test} from 'node:test';
import {AirborneGame} from '../shared/airborne-game.js';
import {ANIMAL_IDS} from '../shared/animals.js';
import {encodeCheckpoint,decodeCheckpoint,captureCheckpoint} from '../shared/checkpoints.js';
import {TICK} from '../shared/game.js';
import {canOccupy} from '../shared/physics.js';
import {Room} from '../shared/room.js';
import {bfs} from '../shared/util.js';
import {flightPilotActions} from '../shared/runway.js';

function crew(n=2){
 return new AirborneGame({players:ANIMAL_IDS.slice(0,n).map((animal,index)=>({id:'p'+index,name:'Crew '+index,animal})),seed:55});
}
function place(g,p,id){
 const o=g.obj(id);
 g._place(p,o.y>=42?'cargo':'upper',[o.x,o.y]);
 if(o.kind==='airSeat'){p.y+=1;p.safe=[p.x,p.y];}
 return o;
}
function use(g,p,id){
 place(g,p,id);g._interact(p);
 if(p.hold)g._continueHold(p,{e:true},4);
}
function ticks(g,n){for(let i=0;i<n;i++)g.step(TICK);}
function room(){
 const r=new Room({code:'PLANE',send:()=>{},options:{staff:false}});
 for(const [i,animal] of ['beaver','elephant'].entries()){
  const p=r.addPlayer('Pilot '+i).player;
  r.handle(p.id,{t:'pick',animal});r.handle(p.id,{t:'ready',ready:true});
 }
 return r;
}

test('upper deck has a reachable 2–3–2 cabin and eight assigned cockpit seats',()=>{
 const g=crew(8);
 const rows=Array.from({length:8},(_,row)=>g.zoo.seats.filter(s=>s.row===row).map(s=>s.x));
 assert.equal(rows.length,8);
 for(const row of rows)assert.deepEqual(row,[3,4,8,9,10,14,15]);
 assert.equal(new Set(g.activePlayers().map(p=>p.airSeat)).size,8);
 for(const p of g.activePlayers()){
  const [x,y]=g.zoo.cockpitSeats[p.airSeat];
  const walk=(tx,ty)=>canOccupy(g,p.animal,tx+.5,ty+.5,null);
  for(const id of ['side-door','cargo-stairs','autopilot-0']){
   const spot=g.obj(id);
   assert.ok(bfs(g.w,g.h,x,y,[spot.x,spot.y],walk),p.animal+' '+id);
  }
  use(g,p,'cargo-stairs');
  assert.equal(p.location,'cargo');
  for(const id of ['replica-supplies','replica-bench','parachutes','cage-latch']){
   const o=g.obj(id);
   assert.ok(bfs(g.w,g.h,Math.floor(p.x),Math.floor(p.y),[o.x,o.y],walk),p.animal+' '+id);
  }
 }
});

test('quiet theft keeps the marshal hidden, a report reveals them, and hiding and luggage work',()=>{
 const g=crew(2),[p,q]=g.activePlayers();
 const quiet=g.passengers.find(n=>!n.alert&&n.index!==g.marshalSeat);
 const watchful=g.passengers.find(n=>n.alert&&n.index!==g.marshalSeat);
 const empty=g.zoo.seats.find(s=>!g.passengers.some(n=>n.index===s.index));
 assert.equal(g.snapshot().st.length,0);
 use(g,p,'cabin-seat-'+quiet.index);
 assert.equal(g.pockets,1);
 assert.equal(g.alerted,false);
 use(g,p,'cabin-seat-'+quiet.index);
 assert.equal(g.pockets,1);
 use(g,p,'cabin-seat-'+watchful.index);
 assert.equal(g.alerted,true);
 assert.equal(g.staff.length,1);
 assert.equal(g.snapshot().humans.length,g.passengers.length-1);
 assert.equal(g.obj('cabin-seat-'+g.marshalSeat).walkable,true);
 assert.ok(g.detectable(p));
 use(g,p,'cabin-seat-'+empty.index);
 assert.equal(p.hidden,true);
 assert.equal(g.detectable(p),false);
 g.setInput(p.id,{mx:1});g._stepPlayer(p,TICK);
 assert.equal(p.hidden,false);
 const original=JSON.stringify(p.outfit);
 use(g,p,'luggage-west');
 assert.notEqual(JSON.stringify(p.outfit),original);
 assert.equal(g.detectable(p),false);

 g._capture(g.staff[0],p);
 assert.equal(p.location,'cargo');
 assert.equal(p.caged,true);
 assert.equal(g.gate('cargo-cage').state,0);
 use(g,q,'cage-latch');
 assert.equal(p.caged,false);
 g._capture(g.staff[0],p);
 g._capture(g.staff[0],q);
 use(g,p,'cage-release');
 assert.ok(g.activePlayers().every(animal=>!animal.caged));
});

test('each crew member must make and place a replica, wear a chute and hold the jump door together',()=>{
 const g=crew(2),[p,q]=g.activePlayers();
 use(g,p,'replica-supplies');assert.equal(p.airSupplies,false);
 use(g,p,'autopilot-2');assert.equal(g.autopilot,0);
 for(const n of g.passengers.filter(n=>!n.alert&&n.index!==g.marshalSeat).slice(0,g.pocketGoal))use(g,p,'cabin-seat-'+n.index);
 assert.equal(g.pockets,g.pocketGoal);
 for(let i=0;i<3;i++)use(g,p,'autopilot-'+i);
 for(const member of [p,q]){
  use(g,member,'replica-supplies');
  use(g,member,'replica-bench');
  use(g,member,'cockpit-seat-'+(1-member.airSeat));assert.equal(member.decoy,false);
  use(g,member,'cockpit-seat-'+member.airSeat);
  use(g,member,'parachutes');assert.equal(member.wearingChute,false);
  use(g,member,'parachutes');
 }
 assert.ok(g.readyToJump);
 for(const member of [p,q])place(g,member,'side-door');
 g.setInput(p.id,{e:true});ticks(g,40);
 assert.equal(g.outcome,null);assert.equal(g.doorProgress,0);
 g.setInput(q.id,{e:true});ticks(g,31);
 assert.equal(g.outcome,'escaped');
 assert.equal(g.gate('air-exit').state,1);
 ticks(g,25);assert.equal(g.phase,'complete');
 assert.equal(g.snapshot().pl.filter(member=>member.airJump).length,2);
});

test('opening the door early ends the round for everyone, and host retry resets cabin progress',()=>{
 const r=room();
 r.handle(r.hostId,{t:'start',startAt:'airborne'});
 const g=r.game,[p,q]=g.activePlayers();
 place(g,q,'cargo-stairs');
 use(g,p,'side-door');assert.equal(g.outcome,'early');
 assert.equal(q.location,'upper');
 for(let i=0;i<25;i++)r.tick(TICK);
 assert.equal(r.results.outcome,'early');
 assert.equal(r.results.next,null);
 assert.equal(decodeCheckpoint(encodeCheckpoint(captureCheckpoint(g,p.id))).stage,'airborne');
 r.handle(q.id,{t:'replay'});assert.equal(r.game,g);
 r.handle(r.hostId,{t:'replay'});
 assert.notEqual(r.game,g);
 assert.equal(r.game.phase,'play');
 assert.equal(r.game.pockets,0);
 assert.equal(r.game.staff.length,0);
 assert.equal(r.game.gate('air-exit').state,0);
 assert.ok(r.game.activePlayers().every(animal=>animal.location==='upper'&&!animal.parachute));
});

test('successful takeoff offers Continue into the in-flight chapter',()=>{
 const r=room();
 r.handle(r.hostId,{t:'start',startAt:'takeoff'});
 const g=r.game;
 for(let i=0;i<8000&&g.phase==='play';i++){
  r.tick(TICK);
  for(const p of g.activePlayers())for(const action of flightPilotActions(g,p.id))g.rescueAction(p.id,action);
 }
 assert.equal(r.results.next,'airborne');
 r.handle(r.hostId,{t:'continue'});
 assert.equal(r.game.zooId,'airborne');
 assert.equal(r.game.activePlayers().length,2);
});

test('the revealed marshal can actually chase and capture an animal in a reported outfit',()=>{
 const g=crew(1),[p]=g.activePlayers();
 const watchful=g.passengers.find(passenger=>passenger.alert&&passenger.index!==g.marshalSeat);
 use(g,p,'cabin-seat-'+watchful.index);
 const [marshal]=g.staff;
 Object.assign(marshal,{x:6.5,y:16.5,dir:Math.PI/2,scene:'upper'});
 g._place(p,'upper',[6,17]);
 ticks(g,45);
 assert.ok(p.caged);
 assert.equal(p.location,'cargo');
 assert.equal(g.stats.captures,1);
});

test('late crew arrivals get a free cockpit seat and still need their own escape gear',()=>{
 const r=room();
 r.handle(r.hostId,{t:'start',startAt:'airborne'});
 const g=r.game;
 const newcomer=r.addPlayer('Extra crew').player;
 r.handle(newcomer.id,{t:'pick',animal:'monkey'});
 const p=g.players.get(newcomer.id);
 assert.equal(p.location,'upper');
 assert.equal(new Set(g.activePlayers().map(animal=>animal.airSeat)).size,3);
 assert.equal(p.decoy,false);
 assert.equal(p.wearingChute,false);
});

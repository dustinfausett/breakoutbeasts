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
 g._place(p,o.y>=42?'cargo':o.y<=9?'cockpit':'upper',[o.x,o.y]);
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

test('cockpit and cabin are separate walkable decks with 2–3–2 seating',()=>{
 const g=crew(8),[p]=g.activePlayers();
 for(let row=0;row<8;row++){
  assert.deepEqual(g.zoo.seats.filter(s=>s.row===row).map(s=>s.x),[3,4,8,9,10,14,15]);
 }
 assert.equal(new Set(g.activePlayers().map(p=>p.airSeat)).size,8);
 const walk=(tx,ty)=>canOccupy(g,p.animal,tx+.5,ty+.5,null);
 const path=(x,y,id)=>{
  const o=g.obj(id);
  return bfs(g.w,g.h,x,y,[o.x,o.y],walk);
 };
 assert.ok(path(4,6,'cabin-door'));
 assert.equal(path(4,6,'side-door'),null);
 use(g,p,'cabin-door');assert.equal(p.location,'upper');
 for(const id of ['side-door','cargo-stairs','cockpit-door'])assert.ok(path(9,12,id));
 use(g,p,'cargo-stairs');assert.equal(p.location,'cargo');
 assert.ok(path(5,45,'parachutes'));
 use(g,p,'cabin-stairs');assert.equal(p.location,'upper');
 use(g,p,'cockpit-door');assert.equal(p.location,'cockpit');
});

test('pickpocket wording keeps the marshal hidden and animal-specific bags can provide disguises',()=>{
 const g=crew(2),[p,q]=g.activePlayers();
 const quiet=g.passengers.find(n=>!n.alert&&n.index!==g.marshalSeat);
 const watchful=g.passengers.find(n=>n.alert&&n.index!==g.marshalSeat);
 for(const passenger of [quiet,watchful,g.passengers.find(n=>n.index===g.marshalSeat)]){
  const o=place(g,p,'cabin-seat-'+passenger.index);
  assert.equal(g._airTarget(p,o).text,'Hold E to pickpocket');
 }
 use(g,p,'cabin-seat-'+quiet.index);
 assert.equal(g.pockets,1);assert.equal(g.alerted,false);
 use(g,p,'cabin-seat-'+watchful.index);
 assert.equal(g.alerted,true);assert.equal(g.staff.length,1);
 assert.equal(g.snapshot().humans.length,g.passengers.length-1);
 assert.ok(g.detectable(p));
 const empty=g.zoo.seats.find(s=>!g.passengers.some(n=>n.index===s.index));
 use(g,p,'cabin-seat-'+empty.index);assert.ok(p.hidden);assert.equal(g.detectable(p),false);
 g.setInput(p.id,{mx:1});g._stepPlayer(p,TICK);assert.equal(p.hidden,false);
 const bag=[...g.disguises.get(p.animal).keys()].find(id=>!g.disguises.get(q.animal).has(id)&&id!==g.flashlightBag);
 const before=JSON.stringify(q.outfit);
 use(g,q,bag);assert.equal(JSON.stringify(q.outfit),before);
 const original=JSON.stringify(p.outfit);
 use(g,p,bag);assert.notEqual(JSON.stringify(p.outfit),original);
 use(g,p,g.flashlightBag);assert.ok(p.flashlight);
 g.setInput(p.id,{sp:true});g.step(TICK);assert.ok(p.lightOn);
 g.setInput(p.id,{});g.step(TICK);
 g.setInput(p.id,{sp:true});g.step(TICK);assert.equal(p.lightOn,false);
});

test('replica and cage limits match every party size',()=>{
 for(let n=1;n<=8;n++){
  const g=crew(n);
  assert.equal(g.kits.length,Math.ceil(n/3));
  assert.equal(g.cages.length,Math.ceil(n/2));
 }
});

test('only randomized passengers, bags and seats contain parts',()=>{
 const g=crew(1),[p]=g.activePlayers(),[kit]=g.kits;
 const [pockets,bags,seats]=g.replicaSources;
 const empty=g.passengers.find(n=>!n.alert&&n.index!==g.marshalSeat&&!pockets.has(n.id));
 use(g,p,'cabin-seat-'+empty.index);
 assert.equal(g.pockets,1);
 const emptyBag=g.objects.find(o=>o.kind==='airLuggage'&&!bags.has(o.id));
 use(g,p,emptyBag.id);
 const emptySeat=g.objects.find(o=>o.kind==='airUnderSeat'&&!seats.has(o.id));
 use(g,p,emptySeat.id);
 assert.equal(emptySeat.state,0);
 assert.deepEqual(kit.parts,[null,null,null]);
 const another=new AirborneGame({players:[{id:'p0',animal:p.animal}],seed:56});
 for(let i=0;i<3;i++)assert.notDeepEqual(g.replicaSources[i],another.replicaSources[i]);
});

test('searching a seat reveals a shared pickup that requires a separate hold',()=>{
 const g=crew(3),[p,q]=g.activePlayers(),[kit]=g.kits;
 const spot=place(g,p,[...g.replicaSources[2]][0]);
 g.setInput(p.id,{e:true});ticks(g,60);
 assert.equal(spot.state,1);
 assert.equal(kit.parts[2],null);
 g.setInput(p.id,{});ticks(g,1);
 place(g,q,spot.id);
 for(const player of [p,q])g.setInput(player.id,{e:true});
 ticks(g,35);
 assert.equal(spot.state,0);
 assert.equal(kit.parts[2],p.id);
 assert.equal(kit.replica,null);
});

test('holding rummage after finding the last part does not assemble the zebra replica',()=>{
 const g=new AirborneGame({players:[{id:'z',animal:'zebra'}],seed:55}),[p]=g.activePlayers();
 const [kit]=g.kits;
 const passenger=g.passengers.find(n=>g.replicaSources[0].has(n.id)&&!n.alert);
 use(g,p,'cabin-seat-'+passenger.index);
 use(g,p,[...g.replicaSources[2]][0]);use(g,p,[...g.replicaSources[2]][0]);

 assert.deepEqual(kit.parts,[p.id,null,p.id]);
 place(g,p,[...g.replicaSources[1]][0]);
 g.setInput(p.id,{e:true});ticks(g,120);
 assert.deepEqual(kit.parts,[p.id,p.id,p.id]);
 assert.equal(kit.replica,null);
 assert.equal(g.snapshot().obj.airborne.replicas.length,0);
 g.setInput(p.id,{});ticks(g,1);
 g._place(p,'cargo',[9,57]);
 assert.match(g.personal(p.id).pe.t,/build the replica/);
 g.setInput(p.id,{e:true});ticks(g,50);
 assert.equal(kit.replica.animal,'zebra');
});

test('solo finds three separate components, crafts anywhere, and bites the replica to move it',()=>{
 const g=crew(1),[p]=g.activePlayers();
 const passenger=g.passengers.find(n=>g.replicaSources[0].has(n.id)&&!n.alert);
 use(g,p,'cabin-seat-'+passenger.index);
 use(g,p,[...g.replicaSources[1]][0]);use(g,p,[...g.replicaSources[2]][0]);use(g,p,[...g.replicaSources[2]][0]);
 const [kit]=g.kits;
 assert.deepEqual(kit.parts,[p.id,p.id,p.id]);
 g._place(p,'upper',[6,15]);
 g.setInput(p.id,{e:true});ticks(g,50);
 const replica=kit.replica;
 assert.ok(replica);assert.equal(replica.x,6.5);
 ticks(g,10);assert.equal(replica.x,6.5);
 g.setInput(p.id,{b:true,my:1});ticks(g,10);
 assert.equal(p.airDrag,replica.id);assert.ok(replica.y>15.5);
 const door=g.obj('cockpit-door');
 Object.assign(replica,{x:door.x+.5,y:door.y+.5});
 place(g,p,'cockpit-door');
 g.setInput(p.id,{b:true,e:true});ticks(g,2);
 assert.equal(p.location,'cockpit');assert.equal(replica.location,'cockpit');
 const [x,y]=g.zoo.cockpitSeats[p.airSeat];
 replica.x=x+.5;replica.y=y+.5;
 ticks(g,1);assert.equal(p.decoy,true);assert.equal(g.kits.length,0);
});

test('multiplayer requires different collectors and a synchronized hold in the same room',()=>{
 const g=crew(3),[p,q,r]=g.activePlayers();
 assert.ok(g.collectPart(p,0));assert.equal(g.collectPart(p,1),false);
 assert.ok(g.collectPart(q,1));assert.equal(g.collectPart(q,2),false);assert.ok(g.collectPart(r,2));
 for(const player of [p,q])g._place(player,'cargo',[9,57]);
 g._place(r,'cockpit',[9,5]);
 for(const player of [p,q,r])g.setInput(player.id,{e:true});
 ticks(g,60);assert.equal(g.kits[0].replica,null);
 g._place(r,'cargo',[9,57]);
 for(const player of [p,q,r])g.setInput(player.id,{});
 ticks(g,1);
 for(const player of [p,r])g.setInput(player.id,{e:true});
 ticks(g,60);assert.equal(g.kits[0].replica,null);
 g.setInput(q.id,{e:true});ticks(g,50);assert.ok(g.kits[0].replica);
 const two=crew(2),[a,b]=two.activePlayers();
 assert.ok(two.collectPart(a,0));assert.ok(two.collectPart(a,1));
 assert.equal(two.collectPart(a,2),false);assert.ok(two.collectPart(b,2));
});

test('cage parachutes are permanent, helpers drag faster and the open door pulls cages out',()=>{
 const g=crew(4),[p,q]=g.activePlayers(),[c,d]=g.cages;
 use(g,p,'parachutes');
 g._place(p,'cargo',[5,56]);g._interact(p);assert.ok(c.chute);assert.equal(p.parachute,false);
 g._interact(p);assert.ok(c.chute);
 g.setInput(p.id,{b:true,my:1});ticks(g,8);
 const one=c.y-56.5;
 g._place(q,'cargo',[5,Math.floor(c.y)]);
 g.setInput(q.id,{b:true,my:1});const y=c.y;ticks(g,8);
 assert.ok(c.y-y>one);
 Object.assign(c,{x:4.5,y:44.5});
 for(const player of [p,q])g._place(player,'cargo',[4,44]);
 g.setInput(p.id,{b:true,e:true});ticks(g,1);
 assert.equal(c.location,'upper');assert.equal(q.location,'upper');
 use(g,p,'side-door');
 Object.assign(c,{x:16.5,y:36.5});Object.assign(d,{x:16.5,y:36.5,location:'upper'});
 ticks(g,1);assert.equal(c.status,'saved');assert.equal(d.status,'lost');
});

test('all four cages can be carried from cargo to the jump door by a geared player',()=>{
 const g=crew(8),[p]=g.activePlayers();
 use(g,p,'parachutes');use(g,p,'parachutes');assert.ok(p.wearingChute);
 use(g,p,'side-door');
 const walk=(x,y)=>canOccupy(g,p.animal,x+.5,y+.5,null);
 function dragTo(id,cage){
  const dest=g.obj(id);
  const path=bfs(g.w,g.h,Math.floor(p.x),Math.floor(p.y),[dest.x,dest.y],walk);
  assert.ok(path,'reachable '+id);
  for(const [x,y] of path){
   for(let i=0;i<40;i++){
    const dx=x+.5-p.x,dy=y+.5-p.y,distance=Math.hypot(dx,dy);
    if(distance<.08||cage.status!=='aboard')break;
    g.setInput(p.id,{b:true,mx:dx/distance,my:dy/distance});ticks(g,1);
   }
   if(cage.status==='aboard')assert.ok(Math.hypot(x+.5-p.x,y+.5-p.y)<.08,'cleared each aisle waypoint');
  }
 }
 for(const cage of g.cages){
  use(g,p,'parachutes');
  g._place(p,'cargo',[Math.floor(cage.x),Math.floor(cage.y)]);
  g._interact(p);assert.equal(cage.chute,true);
  g.setInput(p.id,{});ticks(g,1);
  dragTo('cabin-stairs',cage);
  g.setInput(p.id,{b:true,e:true,my:-1});ticks(g,1);
  assert.equal(cage.location,'upper');
  assert.equal(p.location,cage.location);
  assert.ok(Math.abs(p.y-cage.y)<.5,'the player lands beside the cage while holding movement');
  assert.equal(p.airDrag,cage.id);
  dragTo('side-door',cage);assert.equal(cage.status,'saved');
 }
});

test('the plain door prompt opens safely, jumps are individual, and dead players can rejoin',()=>{
 const r=room();r.handle(r.hostId,{t:'start',startAt:'airborne'});
 const g=r.game,[p,q]=g.activePlayers();
 place(g,q,'cargo-stairs');
 const door=place(g,p,'side-door');
 assert.equal(g._airTarget(p,door).text,'Hold E to open the side door');
 use(g,p,door.id);
 assert.equal(g.outcome,null);assert.equal(g.gate('air-exit').state,1);
 assert.equal(p.airStatus,'aboard');assert.equal(q.location,'upper');
 use(g,p,door.id);assert.equal(p.airStatus,'dead');assert.match(g.personal(p.id).airDeath,/died on impact/i);
 r.handle(p.id,{t:'pick',animal:q.animal});
 assert.equal(g.players.get(p.id),p);
 r.handle(p.id,{t:'pick',animal:'monkey'});
 const rejoined=g.players.get(p.id);
 assert.equal(rejoined.airStatus,'aboard');assert.equal(rejoined.animal,'monkey');
 assert.equal(rejoined.location,'cockpit');assert.equal(rejoined.airSeat,p.airSeat);
 assert.equal(decodeCheckpoint(encodeCheckpoint(captureCheckpoint(g,p.id))).stage,'airborne');
});

test('separate prepared jumps complete the flight after all objectives and cage rescues',()=>{
 const g=crew(2),[p,q]=g.activePlayers();
 g.pockets=g.pocketGoal;g.autopilot=3;
 g.cages[0].status='saved';
 for(const player of [p,q])Object.assign(player,{decoy:true,parachute:true,wearingChute:true});
 assert.ok(g.readyToJump);
 use(g,p,'side-door');use(g,p,'side-door');ticks(g,1);
 assert.equal(p.airStatus,'jumped');assert.equal(q.airStatus,'aboard');assert.equal(g.phase,'play');
 use(g,q,'side-door');ticks(g,20);
 assert.equal(g.phase,'complete');assert.equal(g.outcome,'escaped');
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
 assert.equal(p.location,'cockpit');
 assert.equal(new Set(g.activePlayers().map(animal=>animal.airSeat)).size,3);
 assert.equal(p.decoy,false);
 assert.equal(p.wearingChute,false);
});

test('a crew member must open the cargo cage once when available',()=>{
 const g=crew(2),[a,b]=g.activePlayers(),s={};
 g._capture(s,a);const cage=g.cages.find(c=>c.id===a.caged);
 a.input={e:true};g._stepPlayer(a,4);assert.equal(a.caged,cage.id);
 g._place(b,cage.location,[Math.floor(cage.x),Math.floor(cage.y)]);
 g.interactTarget(b).run();assert.equal(a.caged,false);
 g._capture(s,a);assert.equal(a.caged,false);
});

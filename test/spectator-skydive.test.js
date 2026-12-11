import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Room} from '../shared/room.js';
import {ANIMAL_IDS} from '../shared/animals.js';
import {SkydivingGame,diveDuration} from '../shared/skydiving-game.js';
import {DIVE_CRATE_HALF_WIDTH,divePawOffset} from '../shared/dive-grips.js';

test('a ninth visitor watches without a slot or private data and can join after a departure',()=>{
  const out=[];
  const room=new Room({code:'WATCH',options:{staff:false},send:(id,msg)=>out.push({id,msg})});
  const crew=ANIMAL_IDS.slice(0,8).map(animal=>{
    const p=room.addPlayer(animal).player;
    room.handle(p.id,{t:'pick',animal});room.handle(p.id,{t:'ready',ready:true});return p;
  });
  room.handle(room.hostId,{t:'start',startAt:'airborne'});
  const viewer=room.addPlayer('Viewer',true).player;
  assert.equal(room.roster().length,8);
  room.handle(crew[1].id,{t:'viewMode',hard:true});
  room.handle(viewer.id,{t:'watch',pid:crew[1].id});
  room.handle(viewer.id,{t:'in',mx:1});
  assert.equal(room.queues.has(viewer.id),false);
  const current=()=>out.filter(x=>x.id===viewer.id&&x.msg.t==='snap').at(-1).msg;
  assert.deepEqual(current().watch,{id:crew[1].id,hard:true});
  assert.equal(current().me,null);
  room.handle(crew[0].id,{t:'chat',text:'private'});
  room.tick();
  assert.equal(current().ev.some(e=>e.k==='chat'),false);
  room.handle(viewer.id,{t:'pick',animal:ANIMAL_IDS[8]});
  assert.ok(viewer.observer);
  room.leave(crew[1].id);
  room.tick();
  assert.equal(current().watch.id,crew[0].id);
  room.handle(viewer.id,{t:'pick',animal:ANIMAL_IDS[8]});
  assert.equal(viewer.observer,false);
  assert.equal(room.game.activePlayers().length,8);
});

function skydive(n){
 return new SkydivingGame({players:ANIMAL_IDS.slice(0,n).map((animal,i)=>({id:'p'+i,animal})),seed:1});
}
test('opposing limb controls spin a diver in place while matched controls steer',()=>{
  const g=skydive(1),[p]=g.activePlayers(),startX=p.x;
  const setPads=xs=>g.diveAction(p.id,{op:'pads',changes:xs.map((x,index)=>({index,x,y:0}))});
  const advance=n=>{for(let i=0;i<n;i++)g.step(.02);};
  setPads([1,1,-1,-1]);
  advance(70);
  assert.ok(g.objectives().dive.crew[0].angle>Math.PI);
  assert.equal(p.x,startX);
  setPads([0,0,0,0]);
  advance(100);
  assert.ok(Math.abs(p.spin)<.001);
  const settled=p.angle;
  setPads([1,1,1,1]);
  advance(25);
  assert.ok(p.x>startX);
  assert.ok(Math.abs(p.angle-settled)<.001);
  setPads([-1,-1,1,1]);
  advance(25);
  assert.ok(p.angle<settled);
});
test('one crew member can secure multiple crates with independent four-second holds',()=>{
  const g=skydive(1),[p]=g.activePlayers();
  const crate=g.diveCrates[0];
  g.diveCrates.push({...crate,id:'extra',x:crate.x+2});
  for(const c of g.diveCrates){
    p.x=c.x;p.y=c.y;
    g.diveAction(p.id,{op:'grab',hand:0});
    g.setInput(p.id,{e:true});
    g.step(3.9);assert.ok(p.hold);
    g.step(.1);assert.equal(p.hold,null);
    assert.equal(p.grabs[0],c.id);
    g.diveAction(p.id,{op:'grab',hand:0});
    assert.equal(p.grabs[0],null);
  }
  assert.ok(g.cratesReady([p]));
  g.diveAction(p.id,{op:'deploy'});assert.equal(g.outcome,'landed');
});
test('a crate stays against the grabbing paw as the diver steers and turns',()=>{
  const g=skydive(1),[p]=g.activePlayers(),[crate]=g.diveCrates;
  p.x=crate.x-1.5;p.y=crate.y;
  const initialX=crate.x;
  g.diveAction(p.id,{op:'grab',hand:1});
  assert.equal(p.grabs[1],crate.id);
  const side=p.grabSides[1];
  g.diveAction(p.id,{op:'pads',changes:[{index:0,x:-1,y:0},{index:1,x:-1,y:0}]});
  for(let i=0;i<35;i++){
    g.step(.05);
    const paw=divePawOffset(p,1);
    assert.ok(Math.hypot(p.x+paw.x-crate.x-side*DIVE_CRATE_HALF_WIDTH,p.y+paw.y-crate.y)<.351);
    assert.equal(p.grabSides[1],side);
  }
  assert.ok(crate.x<initialX-.5);
  assert.ok(Math.abs(p.angle)>1);
  g.diveAction(p.id,{op:'grab',hand:1});
  assert.equal(p.grabSides[1],null);
  for(let i=0;i<30;i++)g.step(.05);
  assert.ok(crate.x-p.x>2);
});

test('linked divers pull on each other and either diver can release the same pair of paws',()=>{
  const g=skydive(2),[a,b]=g.activePlayers();
  [a.x,b.x,a.y,b.y]=[12,13.5,12,12];
  g.diveAction(a.id,{op:'grab',hand:1});
  assert.deepEqual(g.links,[{a:a.id,ah:1,b:b.id,bh:0}]);
  g.diveAction(a.id,{op:'pads',changes:[{index:0,x:-1,y:0},{index:1,x:-1,y:0}]});
  for(let i=0;i<40;i++){
    g.step(.05);
    const pa=divePawOffset(a,1),pb=divePawOffset(b,0);
    assert.ok(Math.hypot(a.x+pa.x-b.x-pb.x,a.y+pa.y-b.y-pb.y)<.701);
  }
  assert.ok(b.x<13);
  g.diveAction(b.id,{op:'grab',hand:0});
  assert.equal(g.links.length,0);
  for(let i=0;i<35;i++)g.step(.05);
  assert.ok(b.x-a.x>2);
});
test('a complete single circle is required, each player deploys, and timeout opens no chutes',()=>{
  const failed=skydive(3),[first]=failed.activePlayers();
  failed.diveAction(first.id,{op:'deploy'});
  assert.equal(failed.cut.survivor,first.id);
  const g=skydive(2),crew=g.activePlayers();
  const [a,b]=crew;
  b.x=a.x;b.y=a.y;
  g.diveAction(a.id,{op:'grab',hand:0});assert.equal(g.circleReady(crew),false);
  g.diveAction(a.id,{op:'grab',hand:1});assert.equal(g.circleReady(crew),true);
  g.step(.05);
  assert.ok(Math.hypot(a.x-b.x,a.y-b.y)>=1.19);
  g.tethers=crew.map(p=>({pid:p.id,crate:g.diveCrates[0].id}));
  g.diveAction(a.id,{op:'deploy'});assert.equal(g.cut,null);
  g.diveAction(b.id,{op:'deploy'});assert.equal(g.outcome,'landed');
  const timeout=skydive(8);timeout.step(timeout.limit);
  assert.equal(timeout.outcome,'timeout');assert.equal(timeout.cut.survivor,null);
  assert.deepEqual([1,2,8].map(diveDuration),[180,300,750]);
});

test('the skydive carries only rescued crates forward and retries the same crates',()=>{
  const room=new Room({code:'JUMP',solo:true,send:()=>{},options:{staff:false}});
  const p=room.addPlayer('Pilot').player;
  room.handle(p.id,{t:'pick',animal:'monkey'});
  room.handle(p.id,{t:'start',startAt:'airborne'});
  const flight=room.game;
  const [saved]=flight.cages;saved.status='saved';
  flight.cages.push({id:'lost',status:'lost'});
  flight.outcome='escaped';
  flight.phase='complete';
  room.tick();
  assert.equal(room.results.next,'skydiving');
  room.handle(p.id,{t:'continue'});
  assert.deepEqual(room.game.diveCrates.map(c=>c.id),[saved.id]);
  room.game.finish('timeout');
  room.tick(4);
  room.handle(p.id,{t:'replay'});
  assert.equal(room.game.outcome,null);
  assert.deepEqual(room.game.diveCrates.map(c=>c.id),[saved.id]);
});

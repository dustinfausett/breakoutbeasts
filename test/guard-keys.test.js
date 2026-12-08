import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CityGame} from '../shared/city-game.js';
import {hasStaffKey} from '../shared/staff.js';

const players=[{id:'a',animal:'beaver'},{id:'b',animal:'elephant'}];
function setup(){
 const g=new CityGame({players,options:{staff:true}});
 const [p,q]=g.activePlayers();
 g.humans=[];
 g.staff=[];
 g.visionBlocked=()=>false;
 return {g,p,q};
}
function place(p,scene,x,y){
 Object.assign(p,{inVehicle:false,location:scene,x,y,face:'right',grace:100});
}
function use(g,p){
 g._interact(p);
 if(p.hold)g._continueHold(p,{e:true},2);
}
test('awake guards give one keyring before any cash, even when two players start stealing it',()=>{
 for(const police of [false,true]){
  const {g,p,q}=setup(),scene=police?'police':'zoo';
  const guard={id:500,scene,x:40.5,y:40.5,dir:0,state:'patrol',police};
  g.staff=[guard];
  place(p,scene,41.7,40.5);
  assert.doesNotMatch(g.interactTarget(p)?.text||'',/pickpocket/);
  place(p,scene,39.3,40.5);
  place(q,scene,39.3,40.5);
  assert.match(g.interactTarget(p).text,/keys from behind/);
  g._interact(p);
  g._interact(q);
  g._continueHold(p,{e:true},1);
  g._continueHold(q,{e:true},1);
  assert.equal(p.money,0);
  assert.equal(q.money,0);
  assert.deepEqual(p.staffKeys,[scene]);
  assert.equal(q.staffKeys,undefined);
  assert.match(g.interactTarget(q).text,/pickpocket/);
  use(g,q);
  assert.equal(q.money,1);
  g.time+=90;
  assert.equal(g._canSteal(q,guard),false);
 }
});
test('bitten guards yield keys first and keys stay local across zoo floors, shelter and airport locks',()=>{
 const {g,p,q}=setup();
 const guard={id:500,scene:'control',x:118.5,y:147.5,dir:0,state:'patrol'};
 g.staff=[guard];
 place(p,'control',117.7,147.5);
 p.staffKeys=['zoo'];
 g._bite(p);
 assert.ok(guard.downUntil>g.time);
 use(g,p);
 assert.deepEqual(p.staffKeys,['zoo','control']);
 assert.equal(p.money,0);
 use(g,p);
 assert.equal(p.money,20);

 const shelter=g.obj('release-control-dog');
 place(q,'control',shelter.x+.5,shelter.y+.5);
 q.staffKeys=['zoo'];
 assert.equal(g._objectInteraction(q,shelter).idle,true);
 place(p,'control',shelter.x+.5,shelter.y+.5);
 g._objectInteraction(p,shelter).run();
 g._continueHold(p,{e:true},2);
 assert.equal(g.rescue.animals.find(a=>a.id==='control-dog').state,'running');
 assert.ok(hasStaffKey(p,'zooUpper'));
 assert.ok(hasStaffKey(p,'zooPavilion'));
 assert.equal(hasStaffKey(p,'petstore'),false);
 assert.equal(hasStaffKey(p,'airport'),false);

 g._capture(guard,p);
 assert.deepEqual(p.staffKeys,[]);
 assert.equal(guard.keysLooted,false);
});

test('only a matching local key bypasses a prison lock puzzle',()=>{
 const {g,p,q}=setup();
 p.captureOrigin='airportPolice';
 g._returnToEnclosure(p);
 const lock=g.obj('airport-lock-0');
 place(q,'airport',lock.x+.5,lock.y+.5);
 q.staffKeys=['police','zoo','control'];
 g._objectInteraction(q,lock).run();
 g._continueHold(q,{e:true},2);
 assert.equal(q.prisonGame,0);
 assert.equal(p.caged,true);
 g.prisonAction(q.id,{op:'cancel'});
 q.staffKeys.push('airport');
 g._objectInteraction(q,lock).run();
 g._continueHold(q,{e:true},2);
 assert.equal(p.caged,false);
});

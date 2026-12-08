import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CityGame} from '../shared/city-game.js';
import {TICK} from '../shared/game.js';
function fixture(){const g=new CityGame({players:[{id:'a',animal:'beaver'},{id:'b',animal:'elephant'}],options:{staff:false},seed:8}),p=g.players.get('a'),n=g.humans.find(n=>n.scene==='bank');for(const q of g.activePlayers())q.grace=99999;p.inVehicle=false;p.location='bank';p.x=14.7;p.y=145.5;p.face='right';n.x=15.5;n.y=145.5;n.carId=null;n.wait=999;g.humans=[n];g.staff=[];return {g,p,n};}
function advance(g,seconds){for(let i=0;i<Math.round(seconds/TICK);i++)g.step(TICK);}
const inside=g=>g.staff.filter(s=>s.scene==='bank');
test('a bank bite gives the full two minutes with no staff entering through the neighborhood response',()=>{const {g,p,n}=fixture();g._bite(p);assert.equal(n.asleep,true);assert.equal(g.controlAlarm,120);assert.equal(g.controlLimit,120);assert.equal(g.localControl.length,0);advance(g,13);assert.equal(inside(g).length,0);assert.equal(p.capturedT,0);advance(g,106.9);assert.equal(inside(g).length,0);assert.equal(g.controlArrived,false);assert.ok(g.controlAlarm>0);advance(g,.2);assert.equal(g.controlArrived,true);assert.ok(p.capturedT>0);});
test('repeated bites do not reset the bank countdown or schedule early local staff',()=>{const {g,p,n}=fixture();g._bite(p);advance(g,50);g.humans.push({...n,id:'second',asleep:false});g._bite(p);assert.ok(g.controlAlarm<70.1&&g.controlAlarm>69.9);assert.equal(g.localControl.length,0);advance(g,69.9);assert.equal(inside(g).length,0);assert.equal(g.controlArrived,false);});
test('a stale neighborhood bank dispatch cannot bypass either bank countdown',()=>{for(const kind of ['animal','police']){const {g,p}=fixture();g._bite(p);if(kind==='police'){g.bankAlarmTriggered=true;g.openGate(g.gate('city-vault'));g._callControl(30,'police');}g.localControl.push({scene:'bank',x:15.5,y:145.5,at:g.time+1});advance(g,13);assert.equal(inside(g).length,0,kind);assert.equal(g.controlArrived,false,kind);assert.ok(g.localControl.every(r=>r.scene!=='bank'||r.done));}});
test('opening the vault replaces the bite alarm with a full thirty seconds and cancels early keeper entry',()=>{const {g,p}=fixture();g._bite(p);advance(g,5);for(const [i,q]of g.activePlayers().entries()){q.inVehicle=false;q.location='bank';q.x=20.5+i*2;q.y=141.5;q.hold={kind:'cityVault',need:Infinity,t:0};q.input={e:true};}for(let i=0;i<65&&!g.gate('city-vault').state;i++)g.step(TICK);assert.equal(g.gate('city-vault').state,1);assert.equal(g.controlKind,'police');assert.equal(g.controlLimit,30);assert.equal(g.controlAlarm,30);for(const q of g.activePlayers())q.input={};p.x=27.5;p.y=138.5;advance(g,29.9);assert.equal(inside(g).length,0);assert.equal(g.controlArrived,false);assert.ok(g.controlAlarm>0);advance(g,.2);assert.equal(g.controlArrived,true);assert.equal(inside(g).filter(s=>s.police).length,2);assert.ok(inside(g).every(s=>s.police));});
test('a later bank bite cannot restart or lengthen an active vault response',()=>{const {g,p}=fixture();g.bankAlarmTriggered=true;g.openGate(g.gate('city-vault'));g._callControl(30,'police');advance(g,12);g._bite(p);assert.ok(g.controlAlarm<18.1&&g.controlAlarm>17.9);assert.equal(g.controlKind,'police');assert.equal(g.localControl.length,0);advance(g,17.9);assert.equal(inside(g).length,0);});
test('the bank gets its own full bite timer rather than inheriting an older alarm from elsewhere',()=>{const {g,p}=fixture();g._callControl(8);g._bite(p);assert.equal(g.controlAlarm,120);advance(g,13);assert.equal(inside(g).length,0);assert.equal(g.controlArrived,false);});
test('other locations keep their existing neighborhood response',()=>{const {g,p,n}=fixture();p.location='hardware';p.x=42.7;p.y=153.5;n.scene='hardware';n.x=43.5;n.y=153.5;g._bite(p);assert.equal(g.localControl.length,1);advance(g,12.1);assert.ok(g.staff.some(s=>s.animalControl&&s.scene==='hardware'));assert.equal(inside(g).length,0);});

test('two uninterrupted minutes of vacancy clear the bank and rearm the open vault for repeat visits',()=>{
 const {g,p}=fixture();
 g.humans=[];
 g.openGate(g.gate('city-vault'));
 g.bankAlarmTriggered=true;
 g._callControl(30,'police');
 g._stepCity(30);
 assert.equal(inside(g).length,2);
 p.location='street';
 g._stepCity(119);
 p.location='bank';
 g._stepCity(1);
 assert.equal(inside(g).length,2);
 p.location='street';
 g._stepCity(119.95);
 assert.equal(inside(g).length,2);
 g._stepCity(.05);
 assert.equal(inside(g).length,0);
 assert.equal(g.gate('city-vault').state,1);
 assert.equal(g.controlAlarm,null);
 for(let visit=0;visit<2;visit++){
  p.location='bank';p.x=20.5;p.y=143.5;
  g._stepCity(.05);
  assert.equal(g.controlAlarm,null);
  p.x=27.5;p.y=138.5;
  g._stepCity(.05);
  assert.equal(g.controlAlarm,20);
  assert.equal(g.controlLimit,20);
  g._stepCity(19.95);
  assert.equal(inside(g).length,0);
  g._stepCity(.05);
  const [x,y]=g.zoo.interiors.bank.exit;
  assert.deepEqual(inside(g).map(s=>[Math.floor(s.x),Math.floor(s.y)]),[[x,y],[x+1,y]]);
  assert.ok(inside(g).every(s=>g._staffPass(Math.floor(s.x),Math.floor(s.y))));
  p.location='street';
  g._stepCity(120);
  assert.equal(inside(g).length,0);
  assert.equal(g.gate('city-vault').state,1);
 }
});

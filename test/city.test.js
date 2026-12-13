import {take,pay,at} from './shop-helpers.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CityGame} from '../shared/city-game.js';
import {ParkingGame} from '../shared/parking-game.js';
import {ANIMAL_IDS} from '../shared/animals.js';
import {CLOTHES,clothesFor,isDisguised} from '../shared/wardrobe.js';
import {canOccupy} from '../shared/physics.js';
import {bfs} from '../shared/util.js';
import {TICK} from '../shared/game.js';
const make=(n=2)=>new CityGame({players:ANIMAL_IDS.slice(0,n).map((animal,i)=>({id:'p'+i,animal})),options:{staff:false}});
const foot=(g,p,scene='bank')=>{p.inVehicle=false;g._enter(p,scene);p.shopping=false;p.grace=100;};
const hold=(g,p,seconds)=>{p.input={e:true};for(let i=0;i<Math.ceil(seconds/TICK);i++){if(!p.hold)break;g._continueHold(p,{e:true},TICK);}};
test('city and airport garments are unique and city racks retain three fitted pieces per category',()=>{assert.equal(CLOTHES.length,120);assert.equal(new Set(CLOTHES.map(c=>c.id)).size,120);for(const animal of ANIMAL_IDS){const items=clothesFor(animal);assert.equal(items.length,9);for(const slot of ['shirt','hat','pants'])assert.equal(items.filter(c=>c.slot===slot).length,3);}});
test('animals may enter a stopped, unlocked car from all four sides; walls and range block entry',()=>{const g=make(1),p=g.activePlayers()[0];for(const angle of [0,Math.PI/2,.7]){g.vehicle.x=12;g.vehicle.y=12;g.vehicle.angle=angle;g.rebuildBlock();for(const [u,v] of [[3,0],[-3,0],[0,2.5],[0,-2.5]]){p.inVehicle=false;p.x=12+u*Math.cos(angle)-v*Math.sin(angle);p.y=12+u*Math.sin(angle)+v*Math.cos(angle);assert.ok(g._nearCar(p));g._objectInteraction(p,g.obj('getaway')).run();assert.equal(p.inVehicle,true);}}p.inVehicle=false;p.x=20;p.y=12;assert.equal(g._nearCar(p),false);g.vehicle.angle=0;p.x=15;p.y=12;g.setTile(14,12,3);assert.equal(g._nearCar(p),false);g.setTile(14,12,1);g.rebuildBlock();g.vehicle.speed=2;assert.equal(g._objectInteraction(p,g.obj('getaway')).idle,true);});
test('only the navigator receives a GPS and selecting a destination changes the route',()=>{const g=make(8),nav=g.vehicle.owners.navigation;for(const p of g.activePlayers())assert.equal(!!g.personal(p.id).gps,p.id===nav);const a=g.personal(nav).gps;assert.ok(a.route.length>5);g.vehicleAction(nav,{control:'navigation',value:'Second Paw Thrift'});const b=g.personal(nav).gps;assert.equal(b.destination,'Second Paw Thrift');assert.notDeepEqual(a.target,b.target);assert.match(b.instruction,/Turn|Continue|Arrived/);});
test('the city has paved streets, connected parking lots, and three accessible interiors',()=>{const g=make(1);assert.ok(g.zoo.themes.includes('roadHorizontal'));assert.equal(g.zoo.decor.filter(d=>d.kind==='parkingBay').length,45);for(const name of ['bank','thrift','control']){const o=g.obj('enter-'+name);assert.ok(bfs(g.w,g.h,9,12,o.stand,(x,y)=>canOccupy(g,'redpanda',x+.5,y+.5,null)));assert.equal(g.defs().objects.find(q=>q.id===o.id).walkable,true);}});
test('holding the action near an awake human steals a finite amount and leaving range cancels theft',()=>{const g=make(),p=g.activePlayers()[0],n=g.humans[0];foot(g,p);g.humans=[n];n.x=15.5;n.y=145.5;p.x=n.x-1;p.y=n.y;const wallet=n.wallet;g._interact(p);hold(g,p,1.6);assert.equal(p.money,3);assert.equal(n.wallet,wallet-3);g._interact(p);assert.notEqual(p.hold?.kind,'citySteal');n.picked=false;g._interact(p);p.x+=5;hold(g,p,2);assert.equal(p.money,3);});
test('biting a bank customer puts them to sleep and allows taking their entire remaining wallet',()=>{const g=make(),p=g.activePlayers()[0],n=g.humans[0];foot(g,p);g.humans=[n];n.x=15.5;n.y=145.5;p.x=n.x-1;p.y=n.y;p.face='right';const amount=n.wallet;g._bite(p);assert.equal(n.asleep,true);assert.equal(g.controlAlarm,120);g._interact(p);hold(g,p,1);assert.equal(n.wallet,0);assert.equal(p.money,amount);g._interact(p);assert.notEqual(p.hold?.kind,'citySteal');});
test('the vault requires every connected, uncaptured animal to take a turn on the wheel',()=>{for(const count of [1,2,8]){const g=make(count);for(const [i,p] of g.activePlayers().entries()){foot(g,p);p.x=g.zoo.bankLayout.wheel[0]+.5+Math.cos(i*Math.PI*2/count)*1.4;p.y=g.zoo.bankLayout.wheel[1]+.5+Math.sin(i*Math.PI*2/count)*1.4;p.input={e:true};g._objectInteraction(p,g.obj('vault-wheel')).run();}if(count>1){g.activePlayers()[0].input.e=false;g._stepCity(4);assert.equal(g.gate('city-vault').state,0);for(const p of g.activePlayers().slice(1)){p.input.e=false;p.location='street';}g.activePlayers()[0].input.e=true;}for(let i=0;i<62;i++)g._stepCity(TICK);assert.equal(g.gate('city-vault').state,1);const p=g.activePlayers()[0];p.x=g.zoo.bankLayout.cash[0]+.5;p.y=g.zoo.bankLayout.cash[1]+.5;const before=g.vaultCash;g._interact(p);hold(g,p,5.1);assert.equal(p.money,500);assert.equal(g.vaultCash,before-500);}});
test('animal-control countdown runs with everyone outside the car and only traps animals still in the bank',()=>{const g=make(),[a,b]=g.activePlayers();foot(g,a);foot(g,b,'street');g._callControl();for(let i=0;i<2401;i++)g.step(TICK);for(let i=0;i<26;i++)g.step(TICK);assert.equal(g.controlArrived,true);assert.equal(a.caged,true);assert.equal(a.location,'control');assert.equal(b.caged,undefined);assert.equal(g.staff.filter(s=>s.reinforcement).length,2);assert.equal(g.controlAlarm,null);});
test('any free teammate may rescue a captured animal without a key',()=>{const g=make(),[a,b]=g.activePlayers();g._returnToEnclosure(a);foot(g,b,'control');b.x=g.obj('control-latch').x+.5;b.y=g.obj('control-latch').y+.5;g._interact(b);assert.equal(a.caged,false);assert.equal(g.gate('city-cage').state,1);assert.ok(canOccupy(g,a.animal,g.zoo.controlLayout.doorTiles[1][0]+.5,g.zoo.controlLayout.doorTiles[1][1]+.5,null));});
test('if everyone is captured, all animals hold separate walls together to escape',()=>{for(const count of [1,2,8]){const g=make(count);for(const [i,p] of g.activePlayers().entries()){g._returnToEnclosure(p);p.x=128.5+i;p.y=150.5;g.setInput(p.id,{e:true});}for(let i=0;i<35;i++)g.step(TICK);assert.ok(g.activePlayers().every(p=>!p.caged));assert.equal(g.gate('city-cage').state,1);}});
test('purchases validate location, funds and species; owned garments can be worn without another charge',()=>{const g=make(1),p=g.activePlayers()[0],items=clothesFor(p.animal);p.money=100;g.cityAction(p.id,{op:'buy',item:items[0].id});assert.equal(p.money,100);foot(g,p,'thrift');p.shopping=true;g.cityAction(p.id,{op:'buy',item:clothesFor('elephant')[0].id});assert.equal(p.money,100);for(const slot of ['shirt','hat','pants'])take(g,p,slot==='hat'?'hats':slot==='shirt'?'shirts':'pants',items.find(c=>c.slot===slot).id);assert.equal(p.money,100);pay(g,p);assert.equal(p.money,30);assert.equal(isDisguised(p),true);assert.equal(g.detectable(p),false);g.cityAction(p.id,{op:'buy',item:items[0].id});assert.equal(p.money,30);assert.equal(p.owned.length,3);p.disguiseBlown=true;assert.equal(isDisguised(p),false);take(g,p,'shirts',items[0].id);assert.equal(isDisguised(p),true);g._returnToEnclosure(p);assert.equal(p.money,30);assert.equal(p.owned.length,3);});

test('a stopped car offers a collision-free climb-out position and can be reentered',()=>{const g=make(1),p=g.activePlayers()[0];g.vehicleAction(p.id,{op:'leave'});assert.equal(p.inVehicle,false);assert.ok(canOccupy(g,p.animal,p.x,p.y,null));g._interact(p);assert.equal(p.inVehicle,true);});
test('releasing the vault wheel or disconnecting an operator resets shared progress',()=>{const g=make(),crew=g.activePlayers();for(const p of crew){foot(g,p);p.x=g.zoo.bankLayout.wheel[0]+.5;p.y=g.zoo.bankLayout.wheel[1]+.5;p.input={e:true};g._objectInteraction(p,g.obj('vault-wheel')).run();}g._stepCity(2);assert.equal(g.vaultProgress,2);crew[1].connected=false;g._stepCity(2);assert.equal(g.vaultProgress,0);assert.equal(g.gate('city-vault').state,0);});
test('city GPS routes follow street center lines and report upcoming turns',()=>{const g=make(1);g.vehicle.values.navigation='Cedar Bank';const gps=g.personal('p0').gps;assert.ok(gps.route.length>10);assert.match(gps.instruction,/turn/i);for(const [x,y] of gps.route.slice(1))assert.ok([12,50,88,126].includes(Math.floor(x))||[12,44,76,108].includes(Math.floor(y)));});
test('removing an unavailable captive cannot strand teammates who already made both door hits',()=>{const g=make();for(const p of g.activePlayers())g._returnToEnclosure(p);g.players.get('p0').cageHits=2;g.removePlayer('p1');g._stepCity(TICK);assert.equal(g.players.get('p0').caged,false);});

test('a usable cage lock wins in range and pickpocketing returns a step outside its reach',()=>{
 const g=make(1),p=g.activePlayers()[0],lock=g.obj('release-rabbit');
 foot(g,p,'petstore');
 p.staffKeys=['petstore'];
 p.y=lock.y+1.5;
 const byLock=lock.x+.5;
 const pedestrian={id:'near-lock',scene:'petstore',x:byLock+1.5,y:p.y,wallet:20};
 g.humans=[pedestrian];

 p.x=byLock+1.5;
 assert.match(g.personal(p.id).pe.t,/pickpocket/);
 g._interact(p);
 assert.equal(p.hold.kind,'citySteal');
 p.hold=null;

 p.x=byLock+.9;
 p.staffKeys=[];
 assert.match(g.personal(p.id).pe.t,/pickpocket/);
 p.staffKeys=['petstore'];
 g._interact(p);
 assert.equal(p.hold.kind,'rescueUnlock');
 hold(g,p,2);
 assert.equal(g.gate('rescue-rabbit').state,1);
 assert.equal(p.money,0);
 assert.equal(pedestrian.wallet,20);
});

test('city doors in both directions, zoo stairs, and an unlocked car take priority over theft',()=>{
 const g=make(1),p=g.activePlayers()[0];
 const setAt=(scene,o)=>{
  foot(g,p,scene);
  p.x=o.x+.5;p.y=o.y+.5;
  g.humans=[{id:'near-activity',scene,x:p.x,y:p.y+.4,wallet:20,carId:'other-car'}];
 };
 setAt('street',g.obj('enter-bank'));
 g._interact(p);
 assert.equal(p.location,'bank');

 setAt('bank',g.obj('leave-bank'));
 g._interact(p);
 assert.equal(p.location,'street');

 setAt('zoo',g.obj('zoo-stairs-up'));
 g._interact(p);
 assert.equal(p.location,'zooUpper');

 p.location='street';
 p.x=g.vehicle.x;
 p.y=g.vehicle.y+2.5;
 g.humans=[{id:'near-car',scene:'street',x:p.x,y:p.y+.3,wallet:20,carId:'other-car'}];
 g.vehicle.speed=1;
 assert.match(g.interactTarget(p).text,/steal car keys/);
 g.vehicle.speed=0;
 g._interact(p);
 assert.ok(p.inVehicle);
 assert.equal(p.money,0);
});

test('keeping E held beside a keeper does not repeatedly activate an overlapping doorway',()=>{
 const g=make(1),p=g.activePlayers()[0],door=g.obj('leave-bank');
 foot(g,p,'bank');
 const x=door.x+.5,y=door.y+.5;
 Object.assign(p,{x,y,prevE:true,input:{e:true}});
 const keeper={id:999,scene:'bank',x:x+1.3,y,dir:0,state:'patrol'};
 g.staff=[keeper];
 g.humans=[];
 assert.ok(g._canSteal(p,keeper));
 assert.match(g.interactTarget(p).text,/Return to city/);
 g._stepPlayer(p,TICK);
 assert.equal(p.location,'bank');
 assert.equal(p.hold,null);
 g.setInput(p.id,{e:false});
 g._stepPlayer(p,TICK);
 g.setInput(p.id,{e:true});
 g._stepPlayer(p,TICK);
 assert.equal(p.location,'street');
});

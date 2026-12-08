import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CityGame} from '../shared/city-game.js';
import {TICK} from '../shared/game.js';

function setup(){
 const g=new CityGame({players:[{id:'a',animal:'beaver'},{id:'b',animal:'elephant'}],options:{staff:false}});
 const p=g.players.get('a');
 Object.assign(p,{inVehicle:false,location:'bank',x:15.5,y:145.5,face:'right',grace:999});
 g.humans=g.humans.filter(n=>n.scene==='bank').slice(0,4);
 for(const [i,n] of g.humans.entries())Object.assign(n,{x:11.5+i,y:151.5,wait:999,panic:null});
 return {g,p};
}
function ticks(g,n){for(let i=0;i<n;i++)g.step(TICK);}

test('holding Bite away from people gathers a circle after three seconds and release ends the distraction',()=>{
 const {g,p}=setup();
 g.setInput(p.id,{b:true});
 ticks(g,60);
 assert.ok(g.snapshot().pl.find(q=>q.id===p.id).da);
 assert.ok(g.humans.every(n=>!n.danceWatch));
 ticks(g,1);
 assert.ok(g.humans.every(n=>n.danceWatch?.dancer===p));
 ticks(g,170);
 assert.equal(new Set(g.humans.map(n=>[n.x,n.y].join(','))).size,g.humans.length);
 for(const n of g.humans){
  assert.ok(Math.abs(Math.hypot(n.x-p.x,n.y-p.y)-3)<1);
  assert.equal(n.angle,Math.atan2(p.y-n.y,p.x-n.x));
 }
 g.setInput(p.id,{b:false});
 ticks(g,1);
 assert.ok(!p.dance&&g.humans.every(n=>!n.danceWatch));
});

test('holding Bite in range bites once instead of turning into a dance',()=>{
 const {g,p}=setup(), [n]=g.humans;
 Object.assign(n,{x:p.x+.8,y:p.y});
 g.setInput(p.id,{b:true});
 ticks(g,65);
 assert.ok(n.asleep);
 assert.equal(p.dance,undefined);
 assert.ok(g.humans.every(q=>!q.danceWatch));
});

test('new pedestrians in view join beyond eight, and guards join only after ten arrive',()=>{
 const {g,p}=setup();
 const [pedestrian]=g.humans;
 for(let i=4;i<11;i++){
  const x=i===10?28.5:10.5+i;
  g.humans.push({...pedestrian,id:'extra'+i,x});
 }
 const keeper={id:999,scene:'bank',x:18.5,y:145.5,dir:0,route:[[18,145]],wp:0,state:'patrol',alert:0};
 const cop={...keeper,id:1000,x:28.5,y:147.5,route:[[28,147]],police:true};
 const late=g.humans.at(-1);
 g.staff=[keeper,cop];
 g.setInput(p.id,{b:true,viewW:16,viewH:16});
 ticks(g,61);
 assert.equal(g.humans.filter(n=>n.danceWatch).length,10);
 assert.ok(!late.danceWatch);
 assert.ok(!keeper.danceWatch);
 ticks(g,8);
 assert.ok(!keeper.danceWatch,'approaching spectators do not count as gathered');
 late.x=20.5;
 ticks(g,10);
 assert.equal(g.humans.filter(n=>n.danceWatch).length,11);
 ticks(g,160);
 assert.ok(g.humans.every(n=>n.danceWatch?.arrived));
 assert.ok(keeper.danceWatch);
 assert.ok(!cop.danceWatch);
 cop.x=19.5;
 ticks(g,10);
 assert.ok(cop.danceWatch,'the police officer joins after entering the camera view');
 g.setInput(p.id,{b:false});
 ticks(g,1);
 assert.ok(g.humans.every(n=>!n.danceWatch));
 assert.ok(g.staff.every(s=>!s.danceWatch));
});

test('after a crowd gathers, a guard can see through a disguise',()=>{
 const {g,p}=setup();
 p.grace=0;
 p.outfit={shirt:'shirt',hat:'hat',pants:'pants'};
 const [pedestrian]=g.humans;
 for(let i=4;i<10;i++)g.humans.push({...pedestrian,id:'extra'+i,x:10.5+i});
 const guard={id:999,scene:'bank',x:18.5,y:145.5,dir:0,route:[[18,145]],wp:0,state:'patrol',alert:0};
 g.staff=[guard];
 g.setInput(p.id,{b:true});
 ticks(g,61);
 assert.equal(p.disguiseBlown,false);
 assert.ok(!guard.danceWatch);
 ticks(g,230);
 assert.equal(p.disguiseBlown,true);
 assert.ok(g.alertUntil>g.time);
});

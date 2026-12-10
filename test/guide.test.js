import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {ANIMAL_IDS} from '../shared/animals.js';
import {ENCLOSURE_GUIDE,enclosureAction} from '../shared/enclosure-guide.js';
import {GUIDE_CHAPTERS,guideFor} from '../shared/guide.js';
import {Game,TICK} from '../shared/game.js';
import {Autopilot,viewFromGame} from '../shared/bot.js';
import {Room} from '../shared/room.js';

function make(animal){
  return new Game({players:[{id:'p',animal}],seed:17,options:{staff:false}});
}
function view(game,p=game.activePlayers()[0]){
  const snapshot=game.snapshot();
  snapshot.me=game.personal(p.id);
  return {zoo:game.zoo,w:game.w,h:game.h,tiles:game.tiles,entSolid:game.entSolid,defs:game.defs(),
    snap:snapshot,me:()=>snapshot.pl.find(q=>q.id===p.id)};
}
function local(enc,x,y){
  return [enc.rect[0]+x+.5,(enc.front==='up'?enc.rect[3]-y:enc.rect[1]+y)+.5];
}

test('monkey guide advances from rope to lever to exit and resets when the cage resets',()=>{
  const game=make('monkey'),[p]=game.activePlayers(),enc=game.zoo.enclosures[p.enc];
  function action(){
    const w=view(game,p);
    return enclosureAction(w,w.me(),enc);
  }
  assert.match(action().text,/rope/);
  [p.x,p.y]=local(enc,7,3);
  assert.match(action().text,/lever/);
  assert.deepEqual(action().target,{x:local(enc,9,9)[0],y:local(enc,9,9)[1]});
  assert.ok(guideFor(view(game,p)).target);
  [p.x,p.y]=local(enc,9,9);p.face=enc.front;
  assert.match(guideFor(view(game,p)).text,/Space.*lever/);
  game._useAbility(p);
  assert.match(action().text,/open gate/);
  game.closeGate(game.gate(enc.sideGate));
  [p.x,p.y]=local(enc,3,3);
  assert.match(action().text,/rope/);
});

test('all enclosure solutions have reachable Guide steps and progress through real play',()=>{
  assert.deepEqual(Object.keys(ENCLOSURE_GUIDE).sort(),[...ANIMAL_IDS].sort());
  for(const animal of ANIMAL_IDS){
    const game=make(animal),[p]=game.activePlayers();
    const bot=new Autopilot(p.id),enc=game.zoo.enclosures[p.enc];
    const first=guideFor(view(game,p));
    assert.ok(first?.target||first?.text===ENCLOSURE_GUIDE[animal][0].use,animal+' has a start direction or action');
    const seen=new Set();
    for(let i=0;i<650&&!p.escaped;i++){
      const w=view(game,p);
      const action=enclosureAction(w,w.me(),enc);
      seen.add(action.text);
      game.setInput(p.id,bot.update(viewFromGame(game,p.id),TICK));
      game.step(TICK);
      game.drainEvents();
    }
    assert.ok(p.escaped,animal+' escapes');
    assert.ok(seen.size>=ENCLOSURE_GUIDE[animal].length,animal+' advances through its actions');
  }
});

function mission(start,animals=['monkey']){
  const room=new Room({code:'GUIDE',send:()=>{},solo:animals.length===1,options:{staff:false}});
  for(const animal of animals){
    const p=room.addPlayer(animal).player;
    room.handle(p.id,{t:'pick',animal});
    room.handle(p.id,{t:'ready',ready:true});
  }
  room.handle(room.hostId,{t:'start',startAt:start});
  return room.game;
}

test('the Guide advances when parking, security and autopilot objectives change',()=>{
  const parking=mission('parking'),[driver]=parking.activePlayers();
  assert.match(guideFor(view(parking)).text,/take the key/);
  driver.cageKeys=1;
  assert.match(guideFor(view(parking)).text,/key fob/);
  parking.vehicleAction(driver.id,{op:'unlock'});
  assert.match(guideFor(view(parking)).text,/get into/i);

  const airport=mission('airport'),[traveler]=airport.activePlayers();
  assert.match(guideFor(view(airport)).text,/security/i);
  traveler.airportCleared=true;
  assert.match(guideFor(view(airport)).text,/board/i);

  const airborne=mission('airborne',['monkey','zebra']);
  const [pilot,helper]=airborne.activePlayers();
  const [,second]=airborne.objects.filter(o=>o.kind==='airAutopilot');
  assert.match(guideFor(view(airborne,helper)).text,/San Diego/i);
  airborne._finishAirAction(pilot,airborne.obj('autopilot-0'));
  assert.match(guideFor(view(airborne,helper)).text,/cruise mode/i);
  airborne._place(helper,'cockpit',[second.x,second.y]);
  assert.match(guideFor(view(airborne,helper)).text,/Hold E.*cruise/i);
  airborne._finishAirAction(pilot,second);
  airborne._finishAirAction(pilot,airborne.obj('autopilot-2'));
  assert.match(guideFor(view(airborne,helper)).text,/passengers/i);
});

test('every selectable mission start resolves to a covered chapter and produces a Guide action',()=>{
  const html=readFileSync(new URL('../client/index.html',import.meta.url),'utf8');
  const select=html.match(/<select id="start-at">([\s\S]*?)<\/select>/)[1];
  for(const [,start] of select.matchAll(/<option value="([^"]+)"/g)){
    const game=mission(start);
    assert.ok(game,start);
    const w=view(game);
    assert.ok(GUIDE_CHAPTERS[w.snap.obj.stage||w.zoo.id],start+' has a Guide provider');
    assert.ok(guideFor(w)?.text,start+' has a starting instruction');
  }
});

test('Guide reuses a walking route between snapshots until an objective changes',()=>{
  const game=make('monkey'),w=view(game);
  const first=guideFor(w);
  assert.ok(first.target);
  let reads=0;
  const tiles=w.tiles;
  w.tiles=new Proxy(tiles,{get(t,k){reads++;return Reflect.get(t,k,t);}});
  guideFor(w); // A changed tile array invalidates the route once.
  w.snap.time+=.3;
  guideFor(w);
  reads=0;
  for(let i=0;i<30;i++){
    w.snap.time+=.1;
    assert.deepEqual(guideFor(w).target,first.target);
  }
  assert.ok(reads<200,'cached arrow only checks its immediate waypoint');
});

test('walking into the next tile keeps the meerkat arrow pointing forward',()=>{
  const w=view(make('meerkat'));
  const player=w.me();
  const start={x:player.x,y:player.y};
  const first=guideFor(w).target;
  assert.ok(first);
  const length=Math.hypot(first.x-start.x,first.y-start.y);
  const dx=(first.x-start.x)/length,dy=(first.y-start.y)/length;
  for(const advance of [.51,.69,.87,1.05,1.35,1.48]){
    player.x=start.x+dx*advance;player.y=start.y+dy*advance;
    w.snap.time+=.1;
    const aim=guideFor(w).target;
    assert.ok(aim);
    assert.ok((aim.x-player.x)*dx+(aim.y-player.y)*dy>0,'keeps pointing along the route at '+advance);
  }
});

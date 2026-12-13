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
    assert.ok(first?.text,animal+' has a starting instruction');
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

test('the skydive Guide advances from a crate grip to tethering, release, and handholding',()=>{
  const g=mission('skydiving',['monkey','zebra']),[p]=g.activePlayers(),[crate]=g.diveCrates;
  p.x=crate.x-3;p.y=crate.y;
  assert.match(guideFor(view(g)).text,/Approach a crate/);
  p.x=crate.x-1;
  g.diveAction(p.id,{op:'grab',hand:1});
  assert.match(guideFor(view(g)).text,/Hold E/);
  g.setInput(p.id,{e:true});
  for(let i=0;i<80;i++)g.step(TICK);
  assert.match(guideFor(view(g)).text,/Tap Release/);
  g.diveAction(p.id,{op:'grab',hand:1});
  assert.match(guideFor(view(g)).text,/Link front paws|Tap Grab to link paws/);
});

test('the Guide points directly through walls and hides at three tiles',()=>{
  const game=make('meerkat'),w=view(game);
  const player=w.me();
  const target=enclosureAction(w,player,game.zoo.enclosures.find(e=>e.animal==='meerkat')).target;
  w.entSolid.fill(1);
  assert.deepEqual(guideFor(w).target,target);
  player.x=target.x+3;
  player.y=target.y;
  assert.equal(guideFor(w).target,null);
  assert.match(guideFor(w).text,/Go to.*soil/);
  player.x=target.x+.5;
  assert.match(guideFor(w).text,/Hold Space/);
  player.x=target.x+3.01;
  assert.deepEqual(guideFor(w).target,target);
});

test('the Guide switches from stairs to the nearest luggage and hides around every eligible bag',()=>{
  const game=mission('airborne'),[p]=game.activePlayers(),[kit]=game.kits;
  game.autopilot=3;
  game.pockets=game.pocketGoal;
  kit.parts[0]=p.id;kit.parts[2]=p.id;
  game._place(p,'upper',[9,16]);
  const stairs=game.obj('cargo-stairs');
  assert.deepEqual(guideFor(view(game)).target,{x:stairs.x+.5,y:stairs.y+.5});
  game._place(p,'cargo',[3,45]);
  const one=game.obj('luggage-0'),two=game.obj('luggage-1');
  assert.deepEqual(guideFor(view(game)).target,{x:one.x+.5,y:one.y+.5});
  game._place(p,'cargo',[5,49]);
  assert.equal(guideFor(view(game)).target,null,'overlapping radii hide the arrow');
  game._place(p,'cargo',[8,49]);
  assert.equal(guideFor(view(game)).target,null,'near the second bag the arrow stays hidden');
  game._place(p,'cargo',[7,45]);
  assert.deepEqual(guideFor(view(game)).target,{x:two.x+.5,y:two.y+.5});
});

test('the zoo Guide switches from a nearby supply chest to a ramp on the same map',()=>{
  const game=make('meerkat'),[p]=game.activePlayers();
  p.escaped=true;
  game.parts.forEach(part=>{part.inserted=true;});
  const w=view(game,p),player=w.me();
  player.s=0;player.x=39.5;player.y=26.5;
  const rank=objects=>objects.sort((a,b)=>Math.hypot(player.x-a.x-.5,player.y-a.y-.5)-Math.hypot(player.x-b.x-.5,player.y-b.y-.5))[0];
  const chest=rank(w.defs.objects.filter(o=>o.kind==='supplies'&&o.public));
  assert.deepEqual(guideFor(w).target,{x:chest.x+.5,y:chest.y+.5});
  player.supplies=2;
  const ramp=rank(w.defs.objects.filter(o=>o.kind==='escapeBuild'&&o.enc!==p.enc));
  assert.deepEqual(guideFor(w).target,{x:ramp.x+.5,y:ramp.y+.5});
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

test('Jude can open the initial gate without the former animal power',()=>{
  const g=make('beaver'),p=g.activePlayers()[0];p.name='Jude';
  assert.match(guideFor(view(g)).text,/fart cloud/);
  g._useAbility(p);
  assert.match(guideFor(view(g)).text,/open gate/);
});

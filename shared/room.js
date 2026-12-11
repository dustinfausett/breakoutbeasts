import {SkydivingGame} from './skydiving-game.js';
import {AirborneGame} from './airborne-game.js';
import {restartPart} from './team-capture.js';
import {transferUniforms} from './uniforms.js';
import {joinLiveGame} from './late-join.js';
import {prepareTakeoff} from './runway.js';
import {completeTasksForTesting as prepareAirport} from './mission-testing.js';
import {CLOTHES} from './wardrobe.js';
import {completeTasksForTesting} from './mission-testing.js';
import {captureCheckpoint,encodeCheckpoint,decodeCheckpoint,applyCheckpoint,checkpointSummary} from './checkpoints.js';
// Transport-agnostic room: lobby, animal picks, readiness, mission lifecycle, reconnection.
// The Node server wraps it with WebSockets; solo play wraps it with a direct in-browser link.

import { CityGame } from './city-game.js';
import { ParkingGame } from './parking-game.js';
import { Game, TICK } from './game.js';
import { ANIMAL_IDS, ANIMALS } from './animals.js';

export const MAX_PLAYERS = 8;
export const GRACE_LOBBY = 20;   // seconds a disconnected player keeps their lobby slot
export const GRACE_PLAY = 45;    // seconds before the team automatically continues without them
export const EMOTES = ['Over here!', 'Help me!', 'Wait!', 'Go go go!', 'Keeper nearby!', 'Thanks!'];

function nextStage(game){
  if(game?.skydiving)return null;
  if(game?.zooId==='airborne')return game.outcome==='escaped'?'skydiving':null;
  if(game?.flightChapter)return game.rescue.flight.phase==='departed'?'airborne':null;
  return {moonleaf:'parking',parking:'city',city:'takeoff'}[game?.zooId]||null;
}

let tokenCounter = 0;
function makeToken(rng) {
  tokenCounter++;
  return Array.from({ length: 4 }, () => Math.floor(rng() * 0xffffffff).toString(36)).join('') + tokenCounter.toString(36);
}

export function cleanName(name, fallback) {
  const s = String(name || '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 14);
  return s || fallback;
}

export class Room {
  constructor({ code, send, solo = false, zooId = 'moonleaf', options = {}, rng = Math.random, onEmpty = null }) {
    this.code = code;
    this.sendFn = send;          // (pid, msg) => void
    this.solo = solo;
    this.zooId = zooId;
    this.options = options;      // passed to Game (e.g. { staff: false } for tests)
    this.rng = rng;
    this.onEmpty = onEmpty;
    this.players = new Map();
    this.hostId = null;
    this.phase = 'lobby';
    this.game = null;
    this.paused = false;
    this.loadedCheckpoint=null;
    this.queues = new Map();
    this.sent = new Map();       // pid -> { tv, dv }
    this.pid = 1;
    this.results = null;
    this.emptySince = null;
    this.maxPlayers = solo ? 1 : MAX_PLAYERS;
    this._pendingEvents = [];
  }

  send(pid, msg) { const p = this.players.get(pid); if (p && p.connected) this.sendFn(pid, msg); }
  broadcast(msg) { for (const p of this.players.values()) this.send(p.id, msg); }
  notice(text) { this.broadcast({ t: 'notice', text }); }

  roster(){return [...this.players.values()].filter(p=>!p.observer);}

  openSeats(){return Math.max(0,this.maxPlayers-this.roster().filter(p=>p.connected||!p.spectator).length);}

  addPlayer(name,observer=false) {
    if(observer&&(this.solo||this.players.size-this.roster().length>=8))return {error:'room_full',message:'No spectator slots are available.'};
    if(!observer&&this.roster().length>=this.maxPlayers&&this.phase!=='lobby'){const vacant=this.roster().find(p=>!p.connected);if(vacant)this.leave(vacant.id);}
    if (!observer&&this.roster().length >= this.maxPlayers) return { error: 'room_full', message: `This room is full (${this.maxPlayers}/${this.maxPlayers} players).` };

    const id = 'p' + (this.pid++);
    const p = { id, name: cleanName(name, 'Player ' + (this.players.size + 1)), animal: null, ready: false, connected: true, token: makeToken(this.rng), joinedAt: this.pid, dcAt: 0, spectator: false, observer, watching:false, follow:null, hard:false };
    this.players.set(id, p);
    if (!this.hostId&&!observer) this.hostId = id;
    this.emptySince = null;
    this.sendFn(id, { t: 'joined', code: this.code, you: id, token: p.token, solo: this.solo });
    this.broadcastLobby();
    return { player: p };
  }

  resume(token) {
    const p = [...this.players.values()].find((q) => q.token === token);
    if (!p) return { error: 'expired', message: 'Your spot in this room has expired.' };
    p.connected = true; p.dcAt = 0;
    this.emptySince = null;
    if (this.game&&!p.observer){if(this.game.players.get(p.id)&&!this.game.players.get(p.id).active)joinLiveGame(this.game,p);this.game.setConnected(p.id,true);p.spectator=false;}
    this.sent.delete(p.id);
    this.sendFn(p.id, { t: 'joined', code: this.code, you: p.id, token: p.token, solo: this.solo, resumed: true });
    if (!p.observer&&(!this.hostId || !this.players.get(this.hostId)?.connected)) this._migrateHost(p.id);
    this.broadcastLobby();
    if ((this.game?.players.has(p.id)||p.watching) && this.phase !== 'lobby') this._sendStart(p.id);
    if (this.phase === 'complete' && this.results) this.send(p.id, { t: 'end', results: this.results });
    if(p.observer&&p.watching&&this.game)this.sendSnapshot(p,this.game.snapshot());
    if(!p.observer)this.notice(`${p.name} reconnected.`);
    return { player: p };
  }

  disconnect(pid) {
    const p = this.players.get(pid);
    if (!p) return;
    p.connected = false; p.dcAt = 0;
    if (this.game) this.game.setConnected(pid, false);
    if (this.hostId === pid) this._migrateHost();
    this.broadcastLobby();
    if(!p.observer)this.notice(`${p.name} lost connection. Waiting for them to come back…`);
    this._checkEmpty();
  }

  leave(pid) {
    const p = this.players.get(pid);
    if (!p) return;
    this.players.delete(pid);
    this.queues.delete(pid);
    if (this.game && this.game.players.get(pid)?.active) this.game.removePlayer(pid);
    if (this.hostId === pid) this._migrateHost();
    this.broadcastLobby();
    if(!p.observer)this.notice(`${p.name} left the room.`);
    this._checkEmpty();
  }

  _checkEmpty() {
    if (![...this.players.values()].some((p) => p.connected)) { if (!this.emptySince) this.emptySince = 0; }
  }

  _migrateHost(prefer) {
    const old = this.hostId;
    const cands = this.roster().filter((p) => p.connected).sort((a, b) => a.joinedAt - b.joinedAt);
    const next = prefer ? this.players.get(prefer) : cands[0];
    this.hostId = next ? next.id : (this.roster()[0]?.id||null);
    if (this.hostId && this.hostId !== old && next) this.notice(`${next.name} is now the host.`);
  }

  lobbyState() {
    return {
      t: 'lobby', code: this.code, hostId: this.hostId, phase: this.phase, solo: this.solo, max: this.maxPlayers, openSeats:this.openSeats(), zoo: this.zooId, paused:this.paused,checkpoint:this.loadedCheckpoint?checkpointSummary(this.loadedCheckpoint):null,
      players: this.roster().sort((a, b) => a.joinedAt - b.joinedAt).map((p) => ({ id: p.id, name: p.name, animal: p.animal, ready: p.ready, connected: p.connected, host: p.id === this.hostId, spectator: p.spectator })),
    };
  }
  broadcastLobby() { this.broadcast(this.lobbyState()); }

  error(pid, code, message) { this.send(pid, { t: 'error', code, message }); }

  handle(pid, msg) {
    const p = this.players.get(pid);
    if (!p || !msg || typeof msg.t !== 'string') return;
    if(p.observer&&!['pick','watch','leave','ping','viewMode'].includes(msg.t))return;
    if(this.paused&&['in','arcade','prison','testComplete','dig','city','vehicle','rescue','panel','continueWithout','chat','emote'].includes(msg.t))return;
    switch (msg.t) {
      case 'viewMode':p.hard=msg.hard===true;break;
      case 'watch': {
        if(!p.observer)return;
        const target=this.players.get(msg.pid);
        if(!target?.connected||target.observer||!target.animal)return;
        const first=!p.watching;
        p.watching=true;p.follow=target.id;
        if(first){
          this.send(pid,{t:'watching'});
          if(this.game)this._sendStart(pid);
        }
        if(this.game)this.sendSnapshot(p,this.game.snapshot());
        break;
      }
      case 'restartPart':restartPart(this,pid);break;
      case 'name': p.name = cleanName(msg.name, p.name); this.broadcastLobby(); break;
      case 'pick': {
        const a = msg.animal;
        const rejoining=this.phase==='playing'&&this.game?.zooId==='airborne'&&this.game.players.get(pid)?.airStatus==='dead';
        if(this.phase!=='lobby'&&this.game?.players.get(pid)?.active&&!rejoining)return;
        if (a !== null && !ANIMAL_IDS.includes(a)) return this.error(pid, 'bad_animal', 'Unknown animal.');
        if (a && [...this.players.values()].some((q) => q.id !== pid && q.animal === a && !(p.observer&&!q.connected&&q.spectator))) return this.error(pid, 'animal_taken', `${ANIMALS[a].name} is already taken by a teammate. Pick another animal.`);
        if(p.observer){
          if(!a)return;
          if(!this.openSeats())return this.error(pid,'player_slots_full','That slot was taken. You can keep watching.');
          const roster=this.roster(),retired=roster.find(q=>!q.connected&&q.spectator&&q.animal===a)||
            (roster.length>=this.maxPlayers?roster.find(q=>!q.connected&&q.spectator):null);
          if(retired)this.leave(retired.id);
          p.observer=false;p.watching=false;p.follow=null;
          if(!this.hostId)this.hostId=pid;
          this.send(pid,{t:'playing'});
        }
        if(rejoining){
          if(a&&this.game.rejoinAirborne(pid,a)){
            p.animal=a;
            this._sendStart(pid);
            this.broadcastLobby();
          }
          break;
        }
        p.animal = a; p.ready = false;if(this.phase!=='lobby'&&a&&this.game){joinLiveGame(this.game,p);p.spectator=false;this._sendStart(pid);if(this.phase==='complete'&&this.results)this.send(pid,{t:'end',results:this.results});}
        this.broadcastLobby();
        break;
      }
      case 'ready':
        if (this.phase !== 'lobby') return;
        if (!p.animal) return this.error(pid, 'no_animal', 'Choose an animal first.');
        p.ready = !!msg.ready; this.broadcastLobby(); break;
      case 'checkpoint': {
        if(pid!==this.hostId)return this.error(pid,'not_host','Only the host can load group progress.');if(this.phase!=='lobby')return;
        try{this.loadedCheckpoint=msg.code?decodeCheckpoint(msg.code):null;this.broadcastLobby();}catch(e){this.error(pid,'bad_checkpoint',e.message);}break;
      }
      case 'save': {
        if(this.game?.skydiving)return this.error(pid,'save_unavailable','Finish the skydive before saving.');
        if(pid!==this.hostId)return this.error(pid,'not_host','Only the host can pause and save the group.');if(this.phase!=='playing')return;
        this.setPaused(true);try{const data=captureCheckpoint(this.game,pid);this.send(pid,{t:'saved',code:encodeCheckpoint(data),summary:checkpointSummary(data)});}catch(e){this.error(pid,'save_failed',e.message);}break;
      }
      case 'start': {
        if (pid !== this.hostId) return this.error(pid, 'not_host', 'Only the host can start the mission.');
        if (this.phase !== 'lobby') return;
        const list = this.roster();
        const missing = list.filter((q) => !q.animal);
        if (missing.length) return this.error(pid, 'not_ready', `Waiting for ${missing.map((q) => q.name).join(', ')} to choose an animal.`);
        const notReady = list.filter((q) => q.id !== this.hostId && !q.ready);
        if (notReady.length) return this.error(pid, 'not_ready', `Waiting for ${notReady.map((q) => q.name).join(', ')} to be ready.`);
        const offline = list.filter((q) => !q.connected);
        if (offline.length) return this.error(pid, 'not_ready', `Waiting for ${offline.map((q) => q.name).join(', ')} to reconnect.`);
        this.startMission(this.loadedCheckpoint?.stage||(['zoo','control','parking','driving','city','airport','takeoff','airborne','skydiving'].includes(msg.startAt)?msg.startAt:'zoo'),this.loadedCheckpoint);
        break;
      }
      case 'continue': {
        if(pid!==this.hostId)return this.error(pid,'not_host','Only the host can continue to the next chapter.');
        const next=nextStage(this.game);
        if(this.phase!=='complete'||!next)return;
        const remaining=[...this.players.values()].filter(p=>this.game.players.get(p.id)?.active&&!p.spectator);
        if(!remaining.length)return this.error(pid,'no_crew','Return to the lobby to choose a new crew.');
        if(remaining.some(p=>!p.connected))return this.error(pid,'waiting','Wait for your teammates to reconnect before continuing.');
        this.startMission(next);break;
      }
      case 'dive': if(this.phase==='playing'&&!this.paused)this.game?.diveAction?.(pid,msg);break;
      case 'uniform': this.game?.uniformAction?.(pid,msg);break;
      case 'arcade': if(this.phase==='playing')this.game?.arcadeAction?.(pid,msg);break;
      case 'prison': if(this.phase==='playing')this.game?.prisonAction?.(pid,msg);break;
      case 'dig': if(this.phase==='playing')this.game?.digAction(pid,msg);break;
      case 'rescue': if(this.phase==='playing')this.game?.rescueAction?.(pid,msg);break;
      case 'city': if(this.phase==='playing')this.game?.cityAction?.(pid,msg);break;
      case 'vehicle': if(this.phase==='playing')this.game?.vehicleAction?.(pid,msg);break;
      case 'panel': this.game?.controlAction(pid,msg);break;
      case 'chat': {
        const now=Date.now();if(now-(p.lastChat||0)<100)return;p.lastChat=now;
        const text=String(msg.text||'').replace(/[\u0000-\u001f\u007f]/g,'').trim().slice(0,180);
        if(text&&this.game)this._pendingEvents.push({k:'chat',pid,name:p.name,text});
        break;
      }
      case 'testComplete': {
        if(pid!==this.hostId||!p.connected||this.phase!=='playing'||this.paused||msg.code!=='breakoutbeast'||!this.game?.players.get(pid)?.active)return;
        if(completeTasksForTesting(this.game)){this.queues.clear();this.game.drainEvents();}
        break;
      }
      case 'in': {
        if (!this.game || this.phase !== 'playing') return;
        let q = this.queues.get(pid);
        if (!q) { q = []; this.queues.set(pid, q); }
        q.push({ mx: +msg.mx || 0, my: +msg.my || 0, sp: !!msg.sp, e: !!msg.e, b:!!msg.b,run:!!msg.run, seq: +msg.s || 0,viewW:msg.viewW,viewH:msg.viewH,viewHard:msg.viewHard });
        if(q.length>1){const a=q.at(-2),b=q.at(-1);if(a.e===b.e&&a.b===b.b&&a.sp===b.sp)q.splice(q.length-2,1);}
        while (q.length > 4) q.shift();
        break;
      }
      case 'emote': {
        if (!this.game) return;
        const i = msg.i | 0;
        if (i < 0 || i >= EMOTES.length) return;
        const now = Date.now();
        if (p.lastEmote && now - p.lastEmote < 800) return;
        p.lastEmote = now;
        this._pendingEvents.push({ k: 'emote', pid, name: p.name, text: EMOTES[i] });
        break;
      }
      case 'continueWithout': {
        if (!this.game || this.phase !== 'playing') return;
        const target = this.players.get(msg.pid);
        const gp = this.game.players.get(msg.pid);
        if (!target || !gp || !gp.active || target.connected) return;
        this._dropFromMission(target);
        break;
      }
      case 'pause':
        if(pid!==this.hostId)return this.error(pid,'not_host','Only the host can pause or resume the group.');
        if(this.phase==='playing')this.setPaused(!!msg.on);
        break;
      case 'replay':
        if (pid !== this.hostId) return this.error(pid, 'not_host', 'Only the host can restart the mission.');
        if (this.phase === 'lobby') return;
        if(this.game?.skydiving)this.startMission('skydiving');
        else if(this.game?.zooId==='airborne')this.startMission('airborne',this.restartCheckpoint);
        else this.startMission(this.game?.flightChapter?'takeoff':['parking','city'].includes(this.game?.zooId)?this.game.zooId:'zoo');
        break;
      case 'toLobby':
        if (pid !== this.hostId) return this.error(pid, 'not_host', 'Only the host can return everyone to the lobby.');
        this.toLobby();
        break;
      case 'leave': this.leave(pid); break;
      case 'ping': this.send(pid, { t: 'pong', c: msg.c }); break;
    }
  }

  _dropFromMission(target) {
    this.game.removePlayer(target.id);
    target.spectator = true;
    this.notice(`Continuing without ${target.name}. Their finished work is kept and remaining tasks were adjusted.`);
    this.broadcastLobby();
  }

  setPaused(on){
    this.paused=on;this.queues.clear();
    if(this.game){for(const p of this.game.activePlayers()){this.game.setInput(p.id,{mx:0,my:0,e:false,sp:false,b:false});p.hold=null;p.running=false;p.sprintT=0;p.carPush=null;p.prevE=false;p.prevSp=false;p.prevB=false;}for(const car of this.game.cars||[this.game.vehicle].filter(Boolean)){car.speed=0;car.heldAt={};for(const id of ['gas','brake','steering'])car.values[id]=0;}}
    this.broadcast({t:'paused',on,hostId:this.hostId});
  }

  startMission(stage='zoo',saved=null) {
    this.missionStage=stage;
    const checkpoint=stage;stage=stage==='airport'?'city':stage==='control'?'zoo':stage==='driving'?'parking':stage;
    const continuing=(stage==='parking'&&this.game?.zooId==='moonleaf')||(stage==='city'&&this.game?.zooId==='parking')||(stage==='takeoff'&&this.game?.zooId==='city')||(stage==='airborne'&&!!this.game?.flightChapter);
    const previous=this.game;
    const carColor=this.game?.vehicle?.colorIndex;
    const eligible=continuing?new Set(this.game.activePlayers().map(p=>p.id)):null;
    for (const p of this.players.values()) { p.spectator = false; }
    const list = [...this.players.values()].filter((p) => p.animal && p.connected && (!eligible||eligible.has(p.id))).sort((a, b) => a.joinedAt - b.joinedAt);
    const seed = Math.floor(this.rng() * 1e9);
    const diveCrates=stage==='skydiving'?(previous?.sourceCrates??previous?.cages
      ?.filter(c=>c.status==='saved').map(({id,animal,chute,status})=>({id,animal,chute,status}))):undefined;
    this.game = new (stage==='skydiving'?SkydivingGame:stage==='airborne'?AirborneGame:['city','takeoff'].includes(stage)?CityGame:stage==='parking'?ParkingGame:Game)({diveCrates,previousCarSlot:this.lastCarSlot,carColor:stage==='city'?carColor:null,zooId: this.zooId, players: list.map((p) => ({ id: p.id, name: p.name, animal: p.animal })), seed, options: this.options });
    if(continuing){transferUniforms(previous,this.game);for(const p of this.game.activePlayers())p.money=previous.players.get(p.id)?.money||0;}
    if(stage==='airborne'&&continuing)for(const p of this.game.activePlayers()){
      const old=previous.players.get(p.id);
      if(old?.owned?.length)p.owned=[...old.owned];
      if(Object.keys(old?.outfit||{}).length)p.outfit={...old.outfit};
    }
    if(stage==='takeoff'){prepareTakeoff(this.game);if(continuing)for(const p of this.game.activePlayers()){const old=previous.players.get(p.id);if(old)for(const key of ['money','outfit','owned','tools','food','airportPaid'])p[key]=structuredClone(old[key]);}}
    if(checkpoint==='airport'&&!saved){const g=this.game;prepareAirport(g);for(const [i,p] of g.activePlayers().entries()){p.money=100;p.inVehicle=false;p.vehicleId=null;p.location='airport';p.x=68.5+i%3;p.y=410.5+Math.floor(i/3);for(const c of CLOTHES.filter(c=>c.animal===p.animal&&c.style===0)){p.owned.push(c.id);p.outfit[c.slot]=c.id;}}}
    if(checkpoint==='control'&&!saved){
      const g=this.game;for(const part of g.parts)part.inserted=true;for(const n of g.npcs)g.openGate(g.gate(g.zoo.enclosures[n.enc].mainGate));
      for(const o of g.objects)if(o.kind==='socket')o.state=1;
      for(const p of g.activePlayers()){const door=g.objects.find(o=>o.kind==='controlDoor'&&o.index===g.controlRoom.panels[p.id].doorIndex);p.escaped=true;p.x=door.stand[0]+.5;p.y=door.stand[1]+.5;p.safe=[p.x,p.y];p.grace=5;}
    }
    if(checkpoint==='driving'){
      const g=this.game,crew=g.activePlayers();if(crew[0]){crew[0].cageKeys=1;g.vehicleAction(crew[0].id,{op:'unlock'});}for(const p of crew){p.inVehicle=true;p.x=g.vehicle.x;p.y=g.vehicle.y;}
    }
    this.game.scoreLog.practice=checkpoint!=='zoo'&&!continuing&&!saved||!!(continuing&&previous?.scoreLog.practice);
    if(saved)applyCheckpoint(this.game,saved);
    this.loadedCheckpoint=null;
    this.restartCheckpoint=this.game.skydiving?null:captureCheckpoint(this.game,this.hostId);this.partRestarts=new Map();this.capturePart=null;
    for (const p of this.players.values()) if (!list.includes(p)) p.spectator = true;
    if(stage==='parking')this.lastCarSlot=this.game.vehicle.slot;
    this.phase = 'playing';
    this.paused = false;
    this.results = null;
    this.queues.clear();
    this.sent.clear();
    this._pendingEvents = [];
    this.broadcastLobby();
    for (const p of this.players.values()) this._sendStart(p.id);
  }

  _sendStart(pid) {
    const p=this.players.get(pid);
    if(!p?.animal&&!p?.watching)return; // Keep pending live joins on animal selection.
    this.send(pid, { t: 'start', skydiving:!!this.game.skydiving, zoo: this.game.zooId, solo: this.solo, team: this.game.order.length });
    this.send(pid,{t:'paused',on:this.paused,hostId:this.hostId});
    this.sent.delete(pid);
  }

  toLobby() {
    this.phase = 'lobby';
    this.game = null;
    this.paused=false;this.loadedCheckpoint=null;
    this.results = null;
    for (const p of this.players.values()) { p.ready = false; p.spectator = false; if (!p.connected) p.dcAt = 0; }
    this.broadcastLobby();
  }

  sendSnapshot(p,snap,events=[],waiting=[]){
    const versions=this.sent.get(p.id)||{tv:-1,dv:-1};
    const msg={t:'snap',...snap,waiting};
    if(p.observer){
      const eligible=this.roster().filter(q=>q.connected&&this.game.players.get(q.id)?.active);
      const target=eligible.find(q=>q.id===p.follow)||eligible[0];
      p.follow=target?.id||null;
      msg.watch={id:p.follow,hard:!!target?.hard};
      msg.me=null;
      msg.ev=events.filter(e=>!['msg','chat','airDeath'].includes(e.k));
    }else{
      msg.me=this.game.personal(p.id);
      msg.ev=events.filter(e=>e.k!=='msg'||e.pid===p.id);
    }
    if(versions.tv!==this.game.tileVersion){msg.tm=[...this.game.tileMods.entries()];msg.tv=this.game.tileVersion;}
    if(versions.dv!==this.game.defsVersion){msg.defs=this.game.defs();msg.dv=this.game.defsVersion;}
    this.sent.set(p.id,{tv:this.game.tileVersion,dv:this.game.defsVersion});
    this.sendFn(p.id,msg);
  }

  /** Advance one tick: grace timers, simulation, snapshots. */
  tick(dt = TICK) {
    // grace timers
    for (const p of [...this.players.values()]) {
      if (p.connected||(this.paused&&!p.observer)) continue;
      p.dcAt += dt;
      const limit = this.phase === 'playing' ? GRACE_PLAY : GRACE_LOBBY;
      if (p.dcAt >= limit) {
        if (this.phase === 'playing' && this.game?.players.get(p.id)?.active) {
          this._dropFromMission(p);
          p.dcAt = -1e9; // keep slot as spectator until they come back or room ends
        } else if (p.observer||this.phase !== 'playing') {
          this.players.delete(p.id);
          if (this.hostId === p.id) this._migrateHost();
          this.broadcastLobby();
        }
      }
    }
    if (this.emptySince !== null) {
      this.emptySince += dt;
      if (this.emptySince > GRACE_PLAY + 5 && this.onEmpty) this.onEmpty(this);
    }
    if (!this.game || this.phase !== 'playing' || this.paused) return;
    // inputs
    for (const [pid, q] of this.queues) {
      if(q.length){let latest=q.shift();while(q.length&&latest.e===q[0].e&&latest.b===q[0].b&&latest.sp===q[0].sp)latest=q.shift();this.game.setInput(pid,latest);}
    }
    const host=this.game.players.get(this.hostId);if(host&&!host.caged&&host.capturedT<=0){const part=host.location||this.missionStage;if(part!==this.capturePart){this.capturePart=part;if(this.game.zooId==='city'&&!this.game.flightChapter)this.partRestarts.set(part,captureCheckpoint(this.game,this.hostId));}}
    this.game.step(dt);
    const events = this._pendingEvents.concat(this.game.drainEvents());
    this._pendingEvents = [];
    const snap = this.game.snapshot();
    const waiting = [...this.players.values()].filter((p) => !p.connected && this.game.players.get(p.id)?.active)
      .map((p) => ({ id: p.id, name: p.name, left: Math.max(0, Math.ceil(GRACE_PLAY - p.dcAt)) }));
    for(const p of this.players.values())if(p.connected&&(!p.observer||p.watching))this.sendSnapshot(p,snap,events,waiting);
    if (this.game.phase === 'complete') {
      this.phase = 'complete';
      this.results = {...this.game.results(),stage:this.game.skydiving?'skydiving':this.game.flightChapter?'takeoff':this.game.zooId==='moonleaf'?'zoo':this.game.zooId,next:nextStage(this.game)};
      this.broadcast({ t: 'end', results: this.results });
      this.broadcastLobby();
    }
  }
}

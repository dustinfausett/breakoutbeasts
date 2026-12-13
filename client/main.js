import {mountDive,resetDive,diveInput,drawDive,updateDive} from './skydiving.js';
import {signInReach,readSign} from './signs.js';
import {guideFor} from './shared/guide.js';
import {mountArcadeUI,updateArcadeUI} from './arcade-ui.js';
import {showEventCaption} from './event-captions.js';
import {mountPrisonUI,updatePrisonUI} from './prison-ui.js';
import {createMissionCodeTracker,isDesktopComputer} from './secret-code.js';
import {renderRoundScore} from './round-results.js';
import {mountDigPicker,updateDigPicker} from './dig-picker.js';
import {decodeCheckpoint} from './shared/checkpoints.js';
import {mountLiveMap,updateLiveMap} from './live-map.js';
import {mountRescueUI,updateRescueUI} from './rescue-ui.js';
import {mountCityUI,updateCityUI,layoutNavigatorGPS,layoutCityStatus} from './city-ui.js';
import { mountVehiclePanel, updateVehiclePanel, updateKeyFob, releaseVehicleControls } from './vehicle-panel.js';
// Breakout Beasts! client controller: menus, lobby, HUD, game loop, audio and captions.

import { mountControlPanel, updateControlPanel, addPanelChat } from './control-panel.js';
import { IMAGES, loadImages, loadSkydivingArt } from './assets.js';
import { ANIMALS, ANIMAL_IDS } from './shared/animals.js';
import { getZoo } from './shared/zoos/index.js';
import { PF, TICK } from './shared/game.js';
import { EMOTES } from './shared/room.js';
import { Autopilot } from './shared/bot.js';
import { buildSprites, portraitURL } from './sprites.js';
import { Renderer } from './render.js';
import { ClientWorld } from './world.js';
import { Input } from './input.js';
import { Audio } from './audio.js';
import { SoloLink, OnlineLink } from './net.js';

const $ = (s) => document.querySelector(s);
const params = new URLSearchParams(location.search);
const AUTOPILOT = params.get('autopilot') === '1';

// ---------------- settings ----------------
const DEFAULTS = { guide: false, labels: false, music: 40, sfx: 70, mute: false, motion: false, captions: true, bigtext: false, hard: false, touch: 'auto', touchSide:'left' };
function loadSettings() { try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem('bb-settings') || '{}') }; } catch { return { ...DEFAULTS }; } }
function saveSettings() { try { localStorage.setItem('bb-settings', JSON.stringify(settings)); } catch { /* storage unavailable */ } }
const settings = loadSettings();
if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches && localStorage.getItem('bb-settings') === null) settings.motion = true;

// ---------------- app state ----------------
const app = {
  screen: 'loading', overlay: null, link: null, mode: null, myId: null, lobby: null,
  world: null, renderer: null, pickAnimal: null, inGame: false, results: null, paused: false,
  seq: 0, tickAcc: 0, lastFrame: performance.now(), hudT: 0, footT: 0, bot: null, connState: 'open',
  lastNotice: '', hintShown: false, teamClues:{}, lastRelay:0,
};
const input = new Input();
const missionCode=createMissionCodeTracker();
window.addEventListener('keydown',e=>{if(missionCode.push(e,app.inGame&&!app.overlay&&!app.paused&&app.world?.snap?.phase==='play'&&app.myId===app.lobby?.hostId&&isDesktopComputer())){e.preventDefault();e.stopImmediatePropagation();input.releaseAll();releaseVehicleControls();app.link?.send({t:'testComplete',code:'breakoutbeast'});}},true);
window.addEventListener('blur',()=>missionCode.reset());
document.addEventListener('visibilitychange',()=>{if(document.hidden)missionCode.reset();});
const audio = new Audio();
window.addEventListener('beasts-radio',e=>{audio.unlock();audio.station=e.detail;audio.play('click');});
window.__bb = { app, settings };

// ---------------- screens ----------------
const BASE = ['loading', 'title', 'join', 'animals', 'lobby', 'hud'];
function show(id) {
  missionCode.reset();
  for (const s of BASE) $('#' + s).classList.toggle('show', s === id);
  app.screen = id;
  input.enabled = id === 'hud' && !app.overlay&&!app.watching;
  const first = $('#' + id + ' [autofocus], #' + id + ' .btn.primary:not([disabled]), #' + id + ' .btn');
  if (id !== 'hud' && first) setTimeout(() => first.focus({ preventScroll: true }), 30);
}
function overlay(id) {
  missionCode.reset();
  for (const s of ['pause', 'settings', 'help', 'complete', 'conn']) $('#' + s).classList.toggle('show', s === id);
  app.overlay = id;
  input.enabled = app.screen === 'hud' && !id&&!app.watching;
  if (id) { input.releaseAll(); const b = $('#' + id + ' .btn.primary') || $('#' + id + ' .btn'); if (b) setTimeout(() => b.focus({ preventScroll: true }), 30); }
}
let overlayReturn = null;

function setObjectivesOpen(open){
  app.objectivesOpen=!!open;$('#objectives').hidden=!open;$('#objectives').classList.remove('collapsed');
  $('#objectives-toggle').setAttribute('aria-expanded',String(!!open));layoutNavigatorGPS();layoutCityStatus();
}
const guideToggle=$('#guide-toggle');
guideToggle.checked=settings.guide;
guideToggle.addEventListener('keydown',e=>{if(e.code==='Space')e.stopPropagation();});
guideToggle.addEventListener('change',()=>{
  settings.guide=guideToggle.checked;
  saveSettings();
  updateGuide();
});
$('#objectives-toggle').addEventListener('click',()=>setObjectivesOpen(!app.objectivesOpen));
$('#objectives-toggle').addEventListener('keydown',e=>{if(e.code==='Space'||e.code==='Enter'){e.preventDefault();e.stopPropagation();if(!e.repeat)setObjectivesOpen(!app.objectivesOpen);}});
function resizeGame(){
  const viewport=window.visualViewport;
  document.documentElement.style.setProperty('--view-width',(viewport?.width||innerWidth)+'px');
  document.documentElement.style.setProperty('--view-height',(viewport?.height||innerHeight)+'px');
  const landscape=innerWidth>innerHeight;
  if(app.viewportLandscape!==landscape){input.releaseAll();setObjectivesOpen(false);app.viewportLandscape=landscape;}
  app.renderer?.resize();
}

function applySettings() {
  audio.set({ musicVol: settings.music / 100, sfxVol: settings.sfx / 100, muted: settings.mute });
  document.body.classList.toggle('reduced', settings.motion);
  document.body.classList.toggle('bigtext', settings.bigtext);
  const touchOn = settings.touch === 'on' || (settings.touch === 'auto' && (matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window));
  document.body.classList.toggle('touch-on', touchOn);document.body.classList.toggle('touch-swapped',settings.touchSide==='right');
  if (app.renderer) {app.renderer.settings.reducedMotion = settings.motion;app.renderer.settings.hard=settings.hard;if(app.renderer.settings.labels!==settings.labels){
    app.renderer.settings.labels=settings.labels;
    if(app.renderer.world)app.renderer.world.dirtyDecor=true;
  }app.renderer.settings.compactHUD=touchOn;app.renderer.resize();}
  app.link?.send({t:'viewMode',hard:settings.hard});
  $('#title-hard').checked=settings.hard;$('#join-hard').checked=settings.hard;
}

const caption=showCaption;
function showCaption(text, cls = '', sound = false) {
  if (sound && !settings.captions) return;
  const box = $('#captions');
  const d = document.createElement('div');
  d.className = 'cap ' + cls + (sound ? ' sound' : '');
  d.textContent = text;
  box.appendChild(d);
  while (box.children.length > (innerWidth < 760 || innerHeight < 520 ? 2 : 4)) box.firstChild.remove();
  setTimeout(() => d.remove(), sound ? 2200 : 4200);
}

let paradeProgress=0;
// ---------------- title ----------------
function buildTitle() {
  try{$('#use-last-save').hidden=!localStorage.getItem('bb-last-checkpoint');}catch{}
  document.querySelectorAll('.pixel-logo').forEach(img=>img.src=IMAGES.logo.src);
  const parade = $('#title-parade');
  parade.innerHTML = '';
  for (const [index,id] of ANIMAL_IDS.entries()) {
    const b=document.createElement('button');b.type='button';b.className='parade-animal';b.dataset.paradeAnimal=id;b.setAttribute('aria-label',ANIMALS[id].name);
    const img=document.createElement('img');img.src=portraitURL(id);img.alt='';b.append(img);
    b.addEventListener('click',()=>{paradeProgress=index===paradeProgress?paradeProgress+1:index===0?1:0;if(paradeProgress===ANIMAL_IDS.length){$('#chapter-menu').hidden=false;paradeProgress=0;}});parade.append(b);
  }
  try { $('#name').value = localStorage.getItem('bb-name') || '';$('#join-name').value=$('#name').value; } catch { /* */ }
}
function myName(source='#name') {
  const n = $(source).value.trim();
  $('#name').value=n;$('#join-name').value=n;
  try { localStorage.setItem('bb-name', n); } catch { /* */ }
  return n;
}

// ---------------- animal select ----------------
function takenAnimals() {
  if (!app.lobby) return {};
  const t = {};
  for (const p of app.lobby.players) if (p.animal && p.id !== app.myId && (p.connected||!p.spectator)) t[p.animal] = p.name;
  return t;
}
function buildAnimals() {
  $('#spectate-option').hidden=!app.visiting||app.watching;
  const grid = $('#animal-grid');
  grid.innerHTML = '';
  const taken = takenAnimals();
  ANIMAL_IDS.forEach((id, i) => {
    const a = ANIMALS[id];
    const b = document.createElement('button');
    b.className = 'animal-card' + (app.pickAnimal === id ? ' sel' : '') + (taken[id] ? ' taken' : '');
    b.setAttribute('role', 'option');
    b.setAttribute('aria-selected', app.pickAnimal === id ? 'true' : 'false');
    b.dataset.animal = id;
    b.tabIndex = (app.pickAnimal ? app.pickAnimal === id : i === 0) ? 0 : -1;
    b.setAttribute('aria-label', `${a.name}, ${a.difficulty}. ${a.ability}. ${taken[id] ? 'Taken by ' + taken[id] : ''}`);
    b.innerHTML = `${taken[id] ? `<span class="tk">Taken: ${esc(taken[id])}</span>` : ''}<img src="${portraitURL(id)}" alt=""><span class="nm">${a.name}</span><span class="df ${a.difficulty}">${a.difficulty}</span>`;
    b.addEventListener('click', () => selectAnimal(id));
    b.addEventListener('focus', () => showDetail(id));
    grid.appendChild(b);
  });
  showDetail(app.pickAnimal || ANIMAL_IDS[0]);
  $('#animals-go').disabled = ((app.watching||app.visiting)&&!app.lobby?.openSeats) || !app.pickAnimal || !!taken[app.pickAnimal];
  document.querySelector('[data-act="animals-back"]').hidden=!!app.airRejoin;
  $('#animals-go').textContent = app.airRejoin?'Rejoin the flight':app.mode === 'solo' ? 'Start mission' : app.lobby?.phase==='playing'?'Join game':'Continue to lobby';
  $('#animals-sub').textContent = app.airRejoin|| ((app.visiting&&!app.lobby?.openSeats)?'All eight player slots are taken. You can spectate.':null)|| (app.mode === 'solo' ? 'Solo play · Moonleaf Zoo' : `Room ${app.lobby?.code || ''} · each animal can only be picked once`);
}
function showDetail(id) {
  const a = ANIMALS[id];
  const taken = takenAnimals();
  $('#animal-detail').innerHTML = `<img src="${portraitURL(id, 6)}" alt="${a.name}">
    <div><h3 style="margin:0">${a.name} <span class="df ${a.difficulty}" style="font-size:.7em">${a.difficulty}</span>${taken[id] ? ` <span class="pill off">Taken by ${esc(taken[id])}</span>` : ''}</h3>
    <p><span class="tag">Ability — ${a.ability}:</span> ${a.abilityText}</p>
    <p><span class="tag">Limitation:</span> ${a.limitText}</p>
    <p><span class="tag">Controls:</span> ${a.controls}</p></div>`;
}
function selectAnimal(id) {
  if (takenAnimals()[id]) { $('#animals-msg').textContent = `${ANIMALS[id].name} is already taken.`; audio.play('error'); return; }
  app.pickAnimal = id;
  $('#animals-msg').textContent = '';
  audio.play('select');
  buildAnimals();
  const card = $(`.animal-card[data-animal="${id}"]`); if (card) card.focus();
}
$('#animal-grid').addEventListener('keydown', (e) => {
  const cards = [...document.querySelectorAll('.animal-card')];
  const i = cards.indexOf(document.activeElement);
  if (i < 0) return;
  const cols = getComputedStyle($('#animal-grid')).gridTemplateColumns.split(' ').length;
  let j = i;
  if (e.key === 'ArrowRight') j = Math.min(cards.length - 1, i + 1);
  else if (e.key === 'ArrowLeft') j = Math.max(0, i - 1);
  else if (e.key === 'ArrowDown') j = Math.min(cards.length - 1, i + cols);
  else if (e.key === 'ArrowUp') j = Math.max(0, i - cols);
  else return;
  e.preventDefault();
  cards.forEach((c) => (c.tabIndex = -1)); cards[j].tabIndex = 0; cards[j].focus();
});

// ---------------- lobby ----------------
function renderLobby() {
  const L = app.lobby;
  if (!L) return;
  $('#lobby-code').textContent = L.code;
  const ul = $('#lobby-players');
  ul.innerHTML = '';
  for (let i = 0; i < L.max; i++) {
    const p = L.players[i];
    const li = document.createElement('li');
    if (!p) { li.className = 'empty'; li.innerHTML = `<div><b>Open slot</b><div class="st">Share the room code to invite a friend</div></div>`; ul.appendChild(li); continue; }
    const a = p.animal ? ANIMALS[p.animal] : null;
    li.innerHTML = `${a ? `<img src="${portraitURL(p.animal)}" alt="">` : '<div style="width:56px;height:56px;border:2px dashed #2a1d10;border-radius:6px"></div>'}
      <div><b>${esc(p.name)}${p.id === app.myId ? ' (you)' : ''}</b>
      <div class="st">${a ? a.name + ' · ' + a.difficulty : 'Choosing an animal…'}</div>
      <div>${p.host ? '<span class="pill host">Host</span>' : ''}${!p.connected ? '<span class="pill off">Reconnecting…</span>' : p.host ? '' : p.ready ? '<span class="pill ready">Ready ✓</span>' : '<span class="pill notready">Not ready</span>'}</div></div>`;
    ul.appendChild(li);
  }
  const me = L.players.find((p) => p.id === app.myId);
  const isHost = L.hostId === app.myId;
  $('#lobby-ready').hidden = isHost;
  $('#lobby-ready').textContent = me?.ready ? 'Not ready' : "I'm ready";
  $('#lobby-start').hidden = !isHost;
  const n = L.players.length;
  const blockers = L.players.filter((p) => !p.animal || (!p.host && !p.ready) || !p.connected);
  $('#lobby-start').disabled = blockers.length > 0;
  $('#lobby-info').textContent = (isHost ? (blockers.length ? `Waiting for ${blockers.map((p) => p.name).join(', ')}.` : 'Everyone is ready — start when you like!') : 'The host starts the mission when everyone is ready.') +
    (L.checkpoint?' Resuming: '+L.checkpoint+'.':'')+` With ${n} player${n > 1 ? 's' : ''}, the generator needs ${n} fuse${n > 1 ? 's' : ''} and the exit needs ${n} key${n > 1 ? 's' : ''} turned together.`;
}

function watchOptions(select,selected){
  const players=app.lobby?.players.filter(p=>p.connected&&p.animal&&!p.spectator)||[];
  const old=select.value;
  select.replaceChildren(...players.map(p=>new Option(p.name,p.id)));
  const preferred=selected||old;
  if(players.some(p=>p.id===preferred))select.value=preferred;
}

function watchHUD(){
  $('#hud').classList.toggle('watching',!!app.watching);
  $('#spectator-bar').hidden=!app.watching;
  $('#watch-join').hidden=!app.lobby||!app.lobby.openSeats||app.lobby.phase==='complete';
  $('#watch-status').textContent=app.lobby?.phase==='lobby'?'Waiting for the host to start':app.lobby?.phase==='complete'?'Round complete':'';
  watchOptions($('#watch-player'),app.follow);
}

$('#spectate-dialog').addEventListener('close',()=>{
  const picker=$('#spectate-dialog'),pid=$('#spectate-player').value;
  if(picker.returnValue==='watch'&&pid){
    app.follow=pid;
    app.link?.send({t:'watch',pid});
  }
});
$('#watch-player').addEventListener('change',e=>{
  app.follow=e.target.value;
  app.link?.send({t:'watch',pid:app.follow});
});

// ---------------- messages ----------------
function onMessage(msg) {
  switch (msg.t) {
    case 'watching':
      app.watching=true;show('hud');input.releaseAll();watchHUD();break;
    case 'playing':
      app.watching=false;app.visiting=false;app.renderer.settings.hard=settings.hard;
      overlay(null);watchHUD();show('lobby');break;
    case 'joined':
      app.myId = msg.you;
      app.link?.send({t:'viewMode',hard:settings.hard});
      if(app.resumeCode&&app.mode!=='solo'&&!msg.resumed){app.link?.send({t:'checkpoint',code:app.resumeCode});app.resumeCode='';}
      if (msg.resumed) { overlay(app.inGame ? null : app.overlay === 'conn' ? null : app.overlay); caption('Reconnected!', 'good'); }
      break;
    case 'lobby': {
      const prev = app.lobby;
      app.lobby = msg;
      if(app.watching){
        if(msg.phase==='lobby'){app.world=null;app.inGame=false;$('#skydive').hidden=true;show('hud');}
        watchHUD();
        if(app.screen==='animals')buildAnimals();
        break;
      }
      if(app.overlay==='pause')renderPauseMenu();
      if(app.overlay==='complete'&&app.results)onEnd(app.results);
      if (app.screen === 'animals') buildAnimals();
      if (app.screen === 'lobby') renderLobby();
      if (msg.phase === 'lobby' && app.inGame) leaveGameView(true);
      if (!prev && app.mode !== 'solo') {
        const me = msg.players.find((p) => p.id === app.myId);
        if (me && me.animal) { show('lobby'); renderLobby(); } else { show('animals'); buildAnimals(); }
      }
      if (app.mode === 'solo' && msg.phase === 'lobby' && app.screen !== 'animals' && !app.inGame) { show('animals'); buildAnimals(); }
      break;
    }
    case 'paused': if(app.watching)break; app.groupPaused=!!msg.on;app.paused=!!msg.on;input.releaseAll();releaseVehicleControls();if(msg.on&&app.inGame){overlay('pause');renderPauseMenu();}else if(app.inGame&&app.overlay==='pause'){overlay(null);}break;
    case 'saved': finishSave(msg);break;
    case 'start': enterGame(msg); break;
    case 'snap': onSnap(msg); break;
    case 'end': if(app.watching){watchHUD();break;} onEnd(msg.results); break;
    case 'notice': if (msg.text !== app.lastNotice) { caption(msg.text); app.lastNotice = msg.text; setTimeout(() => (app.lastNotice = ''), 2000); } if (app.screen === 'lobby') $('#lobby-msg').textContent = ''; break;
    case 'error': onError(msg); break;
  }
}

function onError(msg) {
  if(msg.code==='player_slots_full'&&app.watching){
    show('hud');watchHUD();caption(msg.message,'alert');return;
  }
  audio.play('error');
  if (['room_full', 'not_found', 'in_progress', 'expired'].includes(msg.code)) {
    if (app.link) { app.link.closedByUser = true; try { app.link.ws?.close(); } catch { /* */ } }
    app.link = null;
    if (msg.code === 'expired' && app.screen !== 'join') { show('title'); $('#title-msg').textContent = msg.message; overlay(null); return; }
    show('join');
    $('#join-msg').textContent = msg.message;
    return;
  }
  const where = { animals: '#animals-msg', lobby: '#lobby-msg', join: '#join-msg', title: '#title-msg' }[app.screen];
  if (where) $(where).textContent = msg.message; else caption(msg.message, 'alert');
}

function connStatus(state, info) {
  app.connState = state;
  if (state === 'reconnecting') { overlay('conn'); $('#conn-h').textContent = 'Connection lost'; $('#conn-text').textContent = `Reconnecting… (${info.left}s left). Your teammates are waiting for you.`; }
  else if (state === 'lost') { overlay('conn'); $('#conn-h').textContent = 'Connection lost'; $('#conn-text').textContent = 'We could not reach the game server. Check your internet connection and try again.'; }
  else if (state === 'open' && app.overlay === 'conn') overlay(null);
}

// ---------------- game ----------------
function enterGame(msg) {
  app.skydiving=!!msg.skydiving;
  $('#hud').classList.toggle('diving',app.skydiving);
  $('#skydive').hidden=!app.skydiving;
  if(app.skydiving)resetDive();
  if(msg.zoo==='airborne')loadSkydivingArt().catch(()=>{
    if(app.skydiving)caption('Could not load the skydive artwork.','alert');
  });
  app.guide=null;
  app.readingSign=null;app.signPress=false;app.signConsumes=false;
  $('#sign-notice').hidden=true;
  app.airRejoin=null;
  updateArcadeUI(null);updatePrisonUI(null,0);updateDigPicker(null,null);updateLiveMap(null);updateRescueUI(null,null);updateCityUI(null,null,null);
  setObjectivesOpen(false);
  app.wasInCar=false;
  updateKeyFob(false);
  updateVehiclePanel(null);
  app.world = new ClientWorld(msg.zoo);
  app.world.myId = app.watching?app.follow:app.myId;
  app.renderer.setWorld(app.world);
  app.results = null; app.paused = false; app.groupPaused=false;app.savedProgress=null;$('#save-result').hidden=true; app.hintShown = false;
  app.inGame = true;
  app.bot = AUTOPILOT&&!app.watching ? new Autopilot(app.myId) : null;
  buildEmotes();
  overlay(null);
  show('hud');
  watchHUD();
  $('#captions').innerHTML = '';
  audio.startMusic();
  caption(app.world.zoo.intro);
}

function leaveGameView(toLobby) {
  updateArcadeUI(null);updatePrisonUI(null,0);updateDigPicker(null,null);updateLiveMap(null);updateRescueUI(null,null);updateCityUI(null,null,null);
  updateKeyFob(false);
  updateVehiclePanel(null);
  app.inGame = false;
  updateControlPanel(null);
  app.world = null;
  overlay(null);
  input.releaseAll();
  if (toLobby) { if (app.mode === 'solo') { show('animals'); buildAnimals(); } else { show('lobby'); renderLobby(); } }
}

function onSnap(msg) {
  const w = app.world;
  if (!w) return;
  if(msg.watch){
    if(w.myId!==msg.watch.id){w.myId=msg.watch.id;w.buffer=[];}
    if(app.follow!==msg.watch.id){app.follow=msg.watch.id;watchHUD();}
    app.renderer.settings.hard=msg.watch.hard;
  }
  const first = !w.snap;
  w.applySnap(msg, performance.now());
  if (first) app.renderer.redrawAll();
  if (AUTOPILOT || params.get('test') === '1') {
    // test hook: digest of shared (non-personal) state per tick, for cross-client consistency checks
    const h = window.__bb.history || (window.__bb.history = {});
    h[msg.tick] = JSON.stringify([msg.g, msg.os, msg.cr, msg.pl.map((p) => [p.id, p.x, p.y, p.s]), msg.st, msg.obj.rescue, msg.obj.power?.parts.map((p) => p.step)]);
    const ks = Object.keys(h); if (ks.length > 200) delete h[ks[0]];
  }
  for (const ev of msg.ev || []) handleEvent(ev);
  if(msg.me?.airDeath&&!app.airRejoin&&msg.phase==='play'){
    app.airRejoin=msg.me.airDeath;
    app.pickAnimal=null;
    input.releaseAll();
    overlay(null);
    show('animals');
    buildAnimals();
  }

}

function nameOf(pid) { return app.world?.snap?.pl.find((p) => p.id === pid)?.n || 'Someone'; }
function nearMe(x, y, r = 12) { const me = app.world?.me(); return me && Math.hypot(me.x - x, me.y - y) < r; }

function handleEvent(ev) {
  if(ev.k==='msg'&&ev.pid===app.myId&&app.world?.snap?.me?.digChoice)$('#dig-feedback').textContent=ev.text;
  if(ev.k==='chat'){addPanelChat(ev);if(AUTOPILOT){const m=/^@panel (p[0-9]+) ([0-9]+) ([0-9]+) ([0-9]+)$/.exec(ev.text);if(m)app.teamClues[m[1]]={target:m[1],index:Number(m[2]),control:Number(m[3]),value:Number(m[4])};}return;}
  const r = app.renderer;
  r.addEvent(ev);
  const mine = ev.pid === app.myId;
  const airborne=app.world?.zoo.id==='airborne';
  const caption=(...args)=>{if(showEventCaption(ev.k))showCaption(...args);};
  switch (ev.k) {
    case 'msg': caption(ev.text); break;
    case 'gate': if (nearMe(ev.x, ev.y)) { audio.play(ev.open ? 'gate' : 'gateClose'); caption(ev.open ? '[Clank] A gate swings open' : '[Clang] A gate slams shut', '', true); } break;
    case 'airMarshal': audio.play('alert');caption('A theft was noticed. The air marshal is searching. Hide in an empty seat or change clothes in cargo.','alert');break;
    case 'airCageOpen': caption('The cargo cage is open.','good');break;
    case 'airJump': caption(mine?'Parachute deployed. You made it out!':`${nameOf(ev.pid)} parachuted out.`,'good');break;
    case 'airReplica': caption(`Replica built for seat ${ev.seat}. Hold bite to drag it to the cockpit.`,'good');break;
    case 'airCageExit': caption(ev.saved?'A cage parachuted to safety.':'A cage went out without a parachute.',ev.saved?'good':'alert');break;
    case 'alert': audio.play('alert'); caption(`[Whistle!] ${airborne?'The air marshal':'A keeper'} spotted ${mine?'you':nameOf(ev.pid)}! Run and hide!`, 'alert'); break;
    case 'panelraid': caption('The keepers broke in! Everyone was captured. Your generator and rescues are still complete.', 'alert');break;
    case 'panelready': caption('All operators ready. Power on your panels!', 'good');break;
    case 'bitten': audio.play('crunch');caption(airborne?'The air marshal is unconscious. Move before they wake up.':'Keeper knocked out! High alert and tranquilizer darts are enabled for the rest of this escape.', 'alert');break;
    case 'muzzleoff': audio.play('rescue');caption(`${ev.name} is free of their muzzle!`, 'good');break;
    case 'tranquilized': audio.play('capture');caption(`${ev.name} was tranquilized and muzzled. A teammate can bite off the muzzle with B.`, 'alert');break;
    case 'fart': if(nearMe(ev.x,ev.y,12)){audio.play('fart');caption('[BRRRAAP!] Jude’s knockout cloud!');}break;
    case 'dartfired': if(nearMe(ev.x,ev.y,10))caption('[Pfft!] Tranquilizer dart!', 'alert');break;
    case 'nip': audio.play('chew');break;
    case 'gatehit': audio.play('clang'); caption(`[Bang!] ${ev.object||'Gate'} hit ${ev.hits}/${ev.needed}. Keepers are coming to check!`, 'alert'); break;
    case 'securityalert': caption(app.world?.snap?.permanent?'HIGH ALERT: keepers are armed for the rest of this escape!':'Zoo alert for 3 minutes: keepers see farther and walk faster!', 'alert'); break;
    case 'damagefound': caption('A keeper found a broken gate and raised the alarm!', 'alert'); break;
    case 'radio': if(airborne)break;caption('[Radio] Loose animal spotted! All keepers are converging. Break line of sight before hiding.', 'alert'); break;
    case 'suspicious': if (app.world && nearMe(app.world.snap.st[ev.id]?.x || 0, app.world.snap.st[ev.id]?.y || 0, 9)) { audio.play('suspicious'); caption('[Hmm?] A keeper noticed something…', '', true); } break;
    case 'investigate': break;
    case 'capture': audio.play('capture'); if(airborne){caption(mine?'The air marshal took you to the cargo cage.':`${nameOf(ev.pid)} is locked in the cargo cage.`,'alert');break;}if(app.world?.zoo.id==='city'){caption(mine?'You were captured!':`${ev.name||nameOf(ev.pid)} was captured!`,'alert');break;}caption(mine ? 'You were caught! Back to your enclosure…' : `${ev.name} was caught! Steal a key for their cage or build an escape ramp.`, 'alert'); break;
    case 'rescue': audio.play('rescue'); { const o = app.world?.snap?.obj.rescue; caption(`${ANIMALS[ev.animal].name} is free!${o ? ` (${o.n}/${o.need} needed)` : ''}`, 'good'); } break;
    case 'escaped': audio.play('rescue'); caption(mine ? 'You escaped your enclosure!' : `${ev.name} escaped!`, 'good'); break;
    case 'chewed': audio.play('crunch'); caption('[Crunch] Wood chewed through', '', true); break;
    case 'chew': audio.play('chew'); break;
    case 'kick': audio.play('kick'); caption('[Crash!] Planks kicked down — that was loud', '', true); break;
    case 'climb': audio.play('climb'); break;
    case 'push': audio.play('push'); break;
    case 'reach': audio.play('reach'); break;
    case 'slide': audio.play('slide'); break;
    case 'splash': audio.play('splash'); caption('[Splash]', '', true); break;
    case 'dig': audio.play('dig'); break;
    case 'dug': audio.play('crunch'); break;
    case 'tunnel': audio.play('tunnel'); break;
    case 'shell': audio.play('shell'); break;
    case 'jam': audio.play('gate'); caption('Gate jammed open by a shell!', 'good'); break;
    case 'lookout': audio.play('lookout'); caption(`${mine ? 'You are' : ev.name + ' is'} on lookout — watch for keepers and tell your team what you see!`, 'good'); break;
    case 'sprint': audio.play('sprint'); break;
    case 'pickup': if (mine) audio.play('pickup'); break;
    case 'socket': audio.play('power'); { const o = app.world?.snap?.obj.power; if (o) caption(`Fuse plugged in! (${o.parts.filter((p) => p.done).length}/${o.parts.length})`, 'good'); } break;
    case 'fusepassage': if(ev.pid===app.myId)caption(ev.wing, 'good');break;
    case 'power': audio.play('power'); caption('Power restored! Head to the control house in the Exit Plaza.', 'good'); break;
    case 'exitOpen': audio.play('complete'); caption('The Moonleaf Gate is open! Everyone to the exit!', 'good'); break;
    case 'bayopen': caption(`Bay ${ev.bay + 1} is open!`, 'good'); break;
    case 'rattle': audio.play('clang'); caption('[Clang clang] A bin rattles — keepers will investigate', '', true); break;
    case 'ventriloquism': if(nearMe(ev.x,ev.y,25))audio.play('lookout');break;
    case 'noise': if (nearMe(ev.x, ev.y, 10)) caption('[Noise] Keepers nearby can hear that', '', true); break;
    case 'emote': audio.play('emote'); caption(`${ev.name}: “${ev.text}”`); break;
    case 'adapt': caption('Tasks adjusted for the remaining team. Finished work was kept.', 'good'); break;
    case 'unlock': audio.play('pickup'); break;
    case 'keyturn': audio.play('click'); break;
    case 'districtrescue': caption(`The ${ev.species} is running free!`,'good');audio.play('rescue');break;
    case 'visitorcalling': caption('A visitor saw the release and is calling the guards!','alert');break;
    case 'visitordescription': caption('Guard lookout: '+ev.description,'alert');break;
    case 'districtsignal': caption('All habitat signal consoles complete. Release the remaining animals!','good');break;
    case 'districtpanelraid': caption('The signal-house guards broke in. Rescue the team and try the consoles again.','alert');break;
    case 'districtcagerescue': caption('The zoo rescue cage is open!','good');break;
    case 'flightjoke': if(ev.pid!==app.myId)audio.play(['flightquack','flightbanana','flightburp'][ev.sound%3]);break;
    case 'flightcrash': audio.play('capture');caption('Runway attempt failed. Retry from the cockpit.','alert');break;
    case 'flightdeparted': caption('All animals rescued. Wildwing crew is airborne!','good');break;
    case 'shopPaid': if(ev.pid===app.myId)caption(`Paid $${ev.amount}. Thank you!`,'good');break;
    case 'shopTheft': caption(`${ev.name} left without paying. Police are coming!`,'alert');break;
    case 'securitypaid': caption('Team security fee paid. Everyone is cleared!','good');break;
    case 'cash': if(ev.pid===app.myId)caption(`Collected $${ev.amount}.`,'good');break;
    case 'policeidentified': caption(`${ev.name} has been identified! Change clothes to lose the description.`,'alert');break;
    case 'prisonunlock': caption('A prison lock clicked open!','good');break;
    case 'prisonescape': caption('Police alerted! You have 20 seconds to get away.','alert');break;
    case 'prisonopen': caption('The police prison door is open!','good');break;
    case 'controlcalled': caption(ev.kind==='police'?`Vault alarm! Police arrive in ${Math.ceil(ev.seconds||30)} seconds.`:'Animal control called! Get out of the bank within 2 minutes.','alert');break;
    case 'controlarrived': caption(ev.kind==='police'?(ev.repeat?'Police returned through the bank entrance!':'Police arrived! They are searching the bank and streets.'):'Animal control arrived! Anyone still in the bank is captured.','alert');break;
    case 'bankpoliceleft': caption('Police left. The vault is still open.','good');break;
    case 'vaultopen': caption('The vault is open — grab the money!','good');break;
    case 'cityrescue': caption('The animal-control cage is open!','good');break;
    case 'cityvisit': caption(`Discovered ${ev.name}!`, 'good');break;
    case 'cartaser': caption(ev.stopped?'Car disabled! Police are surrounding it.':`Car tasered: ${ev.hits}/5`,'alert');audio.play('capture');break;
    case 'policereset': caption('Everyone is jailed. Police presence is back to normal.');break;
    case 'policerunover': caption('Police alerted! Two officers arrive in 15 seconds.','alert');break;
    case 'policebackup': caption('Two more police officers have arrived.','alert');break;
    case 'runover': audio.play('capture');caption('Keeper knocked out for this chapter.', 'good');break;
    case 'cagerescue': caption(`${ev.name} opened the holding cage!`, 'good');break;
    case 'carunlock': audio.play('fob');caption(`${ev.name} pressed Unlock. Look for the flashing headlights!`, 'good');break;
    case 'caralarm': audio.play('caralarm');if(performance.now()-(app.lastAlarmCaption||-10000)>6000){caption('A car alarm is sounding. Keepers will investigate!', 'alert');app.lastAlarmCaption=performance.now();}break;
    case 'carbump': audio.play('carbump');caption('Bump! Check your steering and reverse if needed.', 'alert');break;
    case 'carstolen': caption('Getaway wagon stolen! The crew is ready for its next adventure.', 'good');break;
    case 'complete': audio.play('complete'); break;
    case 'blocked': caption('A keeper bumped into a shell and turned around!', 'good'); break;
    case 'fusereturn': caption('The dropped fuse went back to its bay.', ''); break;
    case 'plate': break;
  }
}

function onEnd(res) {
  updateArcadeUI(null);updatePrisonUI(null,0);
  updateLiveMap(null);updateCityUI(null,null,null);updateRescueUI(null,null);
  updateVehiclePanel(null);
  updateControlPanel(null);
  app.results = res;
  input.releaseAll();
  const mins = Math.floor(res.time / 60), secs = String(res.time % 60).padStart(2, '0');
  $('#complete-h').textContent=res.stage==='skydiving'?(res.outcome==='landed'?'Everyone landed safely!':'Skydive failed'):res.stage==='airborne'?(res.outcome==='escaped'?'The crew jumped clear!':'The flight escape is incomplete'):res.stage==='takeoff'?'Takeoff complete!':res.stage==='city'?(res.flightEscaped?'All animals free — plane escaped!':'Everyone aboard!'):res.stage==='parking'?'Parking lot escaped!':'Zoo escaped!';
  $('#complete .tagline').textContent=res.stage==='skydiving'?(res.outcome==='early'?'A chute opened before everyone linked hands.':res.outcome==='timeout'?'Time ran out before every chute opened.':'The crew and crates are safe.'):res.next==='skydiving'?'Continue to the skydive.':res.stage==='airborne'?(res.outcome==='escaped'?'Your replicas are in the cockpit. Wildwing continues to San Diego while the crew parachutes to safety.':'Some objectives were left unfinished. Retry from the cockpit.'):res.next==='airborne'?'Wildwing is bound for San Diego. Continue to the in-flight breakout.':res.next==='takeoff'?'City chapter complete. Continue to the runway takeoff challenge.':res.flightEscaped?'The rescue crew is airborne. Every animal is free!':res.stage==='parking'?'The crew drove through the exit. Continue into Breakout City.':'You escaped the zoo. The parking lot is next.';
  const continueButton=document.querySelector('[data-act="continue"]');continueButton.hidden=!['parking','city','takeoff','airborne','skydiving'].includes(res.next);continueButton.disabled=app.lobby?.hostId!==app.myId;
  $('#complete-stats').innerHTML = `<p><b>${esc(res.zoo)}</b> · <b>${mins}:${secs}</b></p>
    ${['airborne','skydiving'].includes(res.stage)?'':res.stage==='city'?`<p>All ${res.districtRescued}/${res.districtTotal} animals rescued. Everyone is aboard the plane.</p>`:res.flightEscaped?`<p>All ${res.districtTotal} zoo, pet-store and Animal Control animals rescued. The whole crew flew away!</p>`:res.stage==='parking'?'<p>Getaway wagon stolen · every animal has a car responsibility.</p>':`<p>Animals freed: <b>${res.rescued}/${res.total}</b>${res.rescued === res.total ? ' — every animal is free! ★' : ''}</p>`}
    ${res.score||res.stage==='skydiving'?'':`<p>Times caught: <b>${res.captures}</b>${res.captures === 0 ? ' — perfectly sneaky! ★' : ''}</p>`}
    ${res.score?renderRoundScore(res.score,portraitURL):`<div class="players">${res.players.map((p) => `<span><img src="${portraitURL(p.animal)}" alt="">${esc(p.name)}${p.active ? '' : ' (left)'}</span>`).join('')}</div>`}`;
  const isHost = app.lobby?.hostId === app.myId;
  const solo = app.mode === 'solo';
  document.querySelector('[data-act="replay"]').hidden = !isHost;
  document.querySelector('[data-act="replay"]').textContent=res.stage==='skydiving'?'Retry skydive':res.stage==='airborne'&&res.outcome!=='escaped'?'Retry in-flight breakout':'Play again';
  document.querySelector('[data-act="to-lobby"]').hidden = !isHost;
  document.querySelector('[data-act="to-lobby"]').textContent = solo ? 'Choose another animal' : 'Return to lobby';
  $('#complete-msg').textContent = isHost ? '' : 'Waiting for the host to continue, play again, or return to the lobby…';
  overlay('complete');
}

// ---------------- HUD ----------------
function updateHUD() {
  const dive=app.world?.snap?.obj.dive;
  if(dive){
    updateDive(dive,app.watching?app.follow:app.myId,app.watching);
    if(!app.watching)$('#objectives-content').innerHTML='<h4>Skydive</h4><p>Secure every crate and link the crew. Deploy your own parachute before time runs out.</p>';
    return;
  }
  if(app.watching)return;
  const w = app.world; if (!w || !w.snap) return;
  const s = w.snap, o = s.obj, me = w.me();
  const ck = (d) => `<span class="mark">${d ? '✓' : '○'}</span>`;
  let h='';
  if(o.stage==='airborne'){
    const flight=o.airborne,mine=flight.crew.find(p=>p.id===app.myId),count=flight.crew.length;
    const decoys=flight.crew.filter(p=>p.decoy).length,chutes=flight.crew.filter(p=>p.wearing||p.status==='jumped').length;
    const saved=flight.cages.filter(c=>c.status==='saved').length,lost=flight.cages.filter(c=>c.status==='lost').length;
    const parts=['Fasteners','Stuffing','Fabric'];
    h=`<h4 id="obj-h">Wildwing to San Diego</h4><div class="detail">
      <div class="o">${ck(flight.pockets>=flight.pocketGoal)}Passengers pickpocketed: ${flight.pockets}/${flight.pocketGoal}</div>
      <div class="o">${ck(flight.autopilot===flight.autopilotGoal)}Cockpit autopilot: ${flight.autopilot}/${flight.autopilotGoal}</div>
      <div class="o">${ck(decoys===count)}Replicas in cockpit seats: ${decoys}/${count}</div>
      ${flight.kits.map(k=>`<div class="sub">Seat ${k.seat+1} · ${k.built?'hold bite to drag to the cockpit':parts.map((part,i)=>`${part} ${k.parts[i]?esc(flight.crew.find(p=>p.id===k.parts[i])?.name||'✓'):'○'}`).join(' · ')}</div>`).join('')}
      <p>Find materials in pockets, luggage, and under seats. Gather the collectors and hold E to build.</p>
      <div class="o">${ck(chutes===count)}Crew parachutes: ${chutes}/${count}</div>
      <div class="o">${ck(saved===flight.cages.length)}Cages rescued: ${saved}/${flight.cages.length}${lost?` · ${lost} lost`:''}</div>
      ${mine?`<div class="sub">Your seat: ${mine.seat+1} · ${mine.status==='jumped'?'jumped safely':mine.wearing?(mine.parachute?'chute on, spare in hand':'chute on'):mine.parachute?'put on your chute or attach it to a cage':'find a chute in cargo'}</div>`:''}
      <p>${flight.alerted?'Air marshal searching. Hide in an empty seat or try cargo luggage for a disguise.':'Sit in an empty passenger seat to hide.'}</p>
      <div class="now">${o.exit.open?'Side door open. Drag the cages to the door and jump when you’re ready.':'The jump door is at the rear of the passenger cabin.'}</div></div>`;
  }else if(o.stage==='city'){const city=o.parking.city;h=`<h4>Breakout City</h4><div class="detail"><div class="o">Explore stores and zoos: ${city.visited}/${city.destinations.length}</div><p>Selected destination: ${esc(city.selected)}</p>${city.destinations.map(d=>`<div class="sub">${d.visited?'✓':'○'} ${esc(d.name)}</div>`).join('')}<p>Park and climb out. Enter Cedar Bank for money, Second Paw Thrift for disguises, or Animal Control to rescue teammates.</p><p>Hold E near customers to pickpocket. Bite calls animal control: leave the bank before two minutes are up. Each player takes a 3-second turn at the vault wheel to open it.</p></div>`;}else if(o.stage==='parking'){
    const lot=o.parking;
    h=`<h4 tabindex="0" id="obj-h">Parking Lot — Steal a car</h4><div class="detail"><div class="o">${ck(lot.keys.length>0||lot.unlocked)}Sneak behind a keeper and hold E to steal car keys.</div><div class="o">${ck(lot.unlocked)}Use the key fob to unlock and flash your car.</div><div class="o">${ck(lot.inCar===lot.need)}Get the whole crew aboard: ${lot.inCar}/${lot.need}</div><div class="o">${ck(o.exit.done)}Drive through the exit together.</div><div class="now">${lot.inCar===lot.need?'Drive through the bottom-right opening.':lot.unlocked?'Find the flashing car and get the crew aboard.':'Steal a key fob. Unlock flashes the lights; Panic sounds the alarm.'}</div><div class="sub">${lot.keepers} keepers are searching the lot.</div></div>`;
  }else{
  h = `<h4 tabindex="0" id="obj-h">Moonleaf Zoo — Objectives</h4><div class="detail">`;
  if(s.permanent) h += '<div class="o">⚠ HIGH ALERT · tranquilizers enabled until the zoo escape ends</div>';
  if(s.security>0) h += `<div class="o">⚠ Zoo alert: ${Math.floor(s.security/60)}:${String(s.security%60).padStart(2,'0')} · wider vision, faster keepers</div>`;
  const myEnc = me ? w.zoo.enclosures.find((e) => e.animal === me.a) : null;
  h += `<div class="o ${o.escape.done ? 'done' : ''}">${ck(o.escape.done)}Escape your enclosures${o.escape.done ? ' — done' : ''}</div>`;
  if (!o.escape.done) for (const p of o.escape.players) h += `<div class="sub ${p.escaped ? 'done' : ''} ${p.name === me?.n ? 'me' : ''}">${p.escaped ? '✓' : '·'} ${esc(p.name)} (${ANIMALS[p.animal].name})${p.escaped ? ' is out' : ''}</div>`;
  h += `<div class="o ${o.rescue.done ? 'done' : ''}">${ck(o.rescue.done)}Free every caged animal: ${o.rescue.n}/${o.rescue.need}${o.rescue.done ? ' — done' : ' (steal guard keys for locks, or build escape ramps)'}</div>`;
  const pd = o.power.parts.filter((p) => p.done).length;
  h += `<div class="o ${o.power.done ? 'done' : ''}">${ck(o.power.done)}Restore power in the Maintenance Yard: ${pd}/${o.power.parts.length} fuses · ${o.power.rooms||o.power.parts.length} assigned bays</div>`;
  if(!o.power.done&&o.power.passageHint)h+=`<div class="sub">${esc(o.power.passageHint)}</div>`;
  if (!o.power.done) for (const p of o.power.parts) {
    const mine = p.pid === app.myId;
    const who = p.who ? `${esc(p.who)} (${ANIMALS[p.animal].name})` : 'Anyone';
    const step = p.steps[p.step];
    h += `<div class="sub ${p.done ? 'done' : ''} ${mine ? 'me' : ''}">${p.done ? '✓' : mine ? '➤' : '·'} Bay ${p.bay} · ${esc(p.location||'Main yard')} · ${who}: ${p.done ? 'done' : p.waiting ? 'waiting for them to reconnect' : esc(step?.label || '')}${!p.done ? ` <small>(step ${p.step + 1}/${p.steps.length})</small>` : ''}</div>`;
  }
  h += `<div class="o ${o.keys.done?'done':''}">${ck(o.keys.done)}Control house: five tasks per operator${o.keys.active?'':' (needs power and rescued animals)'}</div>`;
  if(o.control)for(const p of o.control.team)h+=`<div class="sub">${esc(p.name)}: ${p.done}/5 ${p.inside?'· at station':''}</div>`;
  h += `<div class="o ${o.exit.done ? 'done' : ''}">${ck(o.exit.done)}Everyone through the Moonleaf Gate${o.exit.open ? `: ${o.exit.inZone}/${o.exit.need} there` : ''}</div>`;
  h += '</div>';
  let now = '';
  const myPart = o.power.parts.find((p) => p.pid === app.myId && !p.done);
  if (me && (me.s & PF.IN_ENC) && myEnc) now = myEnc.hint;
  else if (o.exit.open) now = 'Everyone to the Moonleaf Gate!';
  else if (o.keys.active) { const station=o.control?.team.find(p=>p.id===app.myId); now = 'Enter any free control-house room. One animal per room.'; }
  else if (myPart) now = `${myPart.location||'Main yard'} · ${myPart.steps[myPart.step]?.label||''}`;
  else if (!o.rescue.done) now = `Free every caged animal (${o.rescue.n}/${o.rescue.need})`;
  else if (!o.power.done) now = 'Help teammates restore power';
  h += `<div class="now">➤ ${esc(now)}</div>`;
  }
  if(o.parking?.holding?.captured)h+=`<p class="o">${o.parking.holding.captured} animals in the holding cage. ${o.parking.holding.allCaptured?'Take turns holding E beside a wall.':'An uncaptured animal can open its door.'}</p>`;
  if(o.stage==='city'&&s.rescue){const r=s.rescue,mine=r.power.team.find(p=>p.id===app.myId),zoo=r.animals.filter(a=>a.scene.startsWith('zoo')&&a.state==='escaped').length,pets=r.animals.filter(a=>a.scene==='petstore'&&a.state==='escaped').length,control=r.animals.filter(a=>a.scene==='control'&&a.state==='escaped').length;h=`<h4 id="obj-h">City rescue — objectives</h4><div class="detail"><p>Find cash at Cedar Bank. Each teammate needs a tool from Beaver Hardware for the gorilla habitat. Buy disguises at Second Paw Thrift.</p><div class="o">${ck(r.power.done)}Habitat relays: ${r.power.inserted}/${r.power.need}</div>${mine?`<div class="sub">Your fuse: ${mine.index+1} · ${mine.index<4?'zoo gardens':mine.index<6?'upper terrace':'wetlands & bird house'} · ${mine.inserted?'connected':mine.collected?'bring it to the garden generator':'find and collect it'}</div>`:''}<div class="o">${ck(r.signal)}Habitat signal house: five tasks per player</div><div class="o">${ck(zoo===12)}Zoo animals safely free: ${zoo}/12</div><div class="o">${ck(pets===4)}Pet-store animals safely free: ${pets}/4</div><div class="o">${ck(control===3)}Animal Control rescues: ${control}/3</div><div class="now">${r.freed===r.total?'All animals free and roaming the city! Enter Wildwing Airport, board the plane and operate your flight controls.':'Use stairs and animal houses to reach every habitat. Each numbered team handle needs its own operator.'}</div><p>Keepers can identify a reported outfit. Change clothes or break sight and hide in bushes.</p></div>`;}
  const box = $('#objectives-content');
  if (box.dataset.h !== h) { box.innerHTML = h; box.dataset.h = h;  }

  // team
  let t = '';
  for (const p of s.pl) {
    let st = 'Free';
    if (!p.act) st = 'Left the mission';
    else if (!p.con) st = 'Offline — reconnecting';
    else if (p.s & PF.CAUGHT) st = 'Caught!';
    else if (p.s & PF.EXIT) st = 'At the exit';
    else if (p.s & PF.IN_ENC) st = p.s & PF.ESCAPED ? 'Back in enclosure' : 'In enclosure';
    else if (p.s & PF.HIDDEN) st = 'Hidden';
    else if (p.s & PF.SHELL) st = 'In shell';
    if(o.stage==='parking'&&(p.s&PF.IN_ENC))st='At service exit';
    if(p.car)st='Aboard getaway wagon';if(p.caged)st='In holding cage';
    if(p.mu)st+=' · MUZZLED';
    if (p.c) st += p.c === 'wood' ? ' · log' : ' · fuse';
    if (p.s & PF.GRACE) st += ' · safe';
    t += `<div class="tm ${p.id === app.myId ? 'me' : ''}"><img src="${portraitURL(p.skin||p.a)}" alt=""><div><b>${esc(p.n)}</b><small>${st}</small><progress class="tag-stamina" data-stamina-pid="${p.id}" aria-label="${esc(p.n)} stamina" max="1" value="1"></progress></div></div>`;
  }
  if ($('#team').dataset.h !== t) { $('#team').innerHTML = t; $('#team').dataset.h = t; }
  for(const p of s.pl){const bar=$('#team').querySelector(`[data-stamina-pid="${p.id}"]`);if(bar){bar.value=p.stamina??1;bar.classList.toggle('yellow',!!p.staminaYellow);}}

  // waiting for reconnect
  const wt = $('#waiting');
  if (s.waiting && s.waiting.length) {
    const html = s.waiting.map((p) => `<div>Waiting for <b>${esc(p.name)}</b> to reconnect (${p.left}s). Their puzzle part is paused.</div><button class="btn small" data-cw="${p.id}">Continue without ${esc(p.name)}</button>`).join('');
    if (wt.dataset.h !== html) { wt.innerHTML = html; wt.dataset.h = html; }
    wt.hidden = false;
  } else wt.hidden = true;

  // prompts
  const pm = s.me;
  $('#tbtn-b small').textContent=pm?.dragging!=null||pm?.airDrag?'Dragging':'Bite / Dance';$('#tbtn-run').classList.toggle('unavailable',pm?.dragging!=null);$('#tbtn-run').setAttribute('aria-disabled',String(pm?.dragging!=null));
  updatePrisonUI(app.overlay?null:pm?.prison,s.time);updateArcadeUI(app.overlay?null:pm);
  const showingResults=app.overlay==='complete';
  updateLiveMap(showingResults?null:w);updateRescueUI(showingResults?null:s.rescue,showingResults?null:pm);
  updateCityUI(showingResults?null:pm,o.parking?.city,w.zoo);updateDigPicker(app.overlay||app.paused?null:pm,w);
  $('#stamina').hidden=!!(pm?.vehicle||pm?.control||pm?.flight);$('#stamina-fill').value=pm?.stamina??1;$('#stamina').classList.toggle('yellow',!!pm?.staminaYellow);$('#tbtn-run').hidden=!!(pm?.vehicle||pm?.control||pm?.flight);
  updateControlPanel(pm?.control||null);
  const inCar=s.phase==='play'&&!!pm?.vehicle;
  if(app.wasInCar!==inCar){input.releaseAll();app.wasInCar=inCar;}
  updateVehiclePanel(inCar?pm.vehicle:null);
  updateKeyFob(['parking','city'].includes(o.stage)&&!!pm?.fob&&s.phase==='play');
  document.body.classList.toggle('pushing-car',s.phase==='play'&&!!pm?.carPush);
  const signPrompt=pm&&!pm.pe?.ok&&!pm.hold&&!pm.carPush&&signInReach(w);
  let ph = '';
  if (pm) {
    if(pm.carPush){const h=pm.carPush;ph+=`<div class="prompt action car-push-prompt">${h.blocked?'Car blocked — push from another side':h.ready?'Keep walking to shove the car':'Keep walking against the car to push it'}<progress aria-label="Car push effort" max="${h.need}" value="${h.elapsed}"></progress><span>${h.elapsed.toFixed(1)} / ${h.need}s</span></div>`;}
    if(signPrompt)ph+='<div class="prompt action"><kbd>E</kbd> Read sign</div>';
    else if (pm.pe&&!pm.carPush) ph += `<div class="prompt ${pm.pe.ok ? 'action' : 'no'}"><kbd>E</kbd> ${esc(pm.pe.t)}</div>`;
    if (pm.ps && (pm.ps.ok || !pm.pe)) ph += `<div class="prompt ${pm.ps.ok ? 'action' : 'no'}"><kbd>Space</kbd> ${esc(pm.ps.t)}</div>`;
    if(!pm.carPush){if(me?.mu)ph+='<div class="prompt no">Muzzled: hold B with a teammate to remove it, or rattle a garbage can three times.</div>';
    else if(o.stage==='airborne')ph+=pm.airDrag?'<div class="prompt"><kbd>B</kbd> Keep holding and move to drag · release to let go</div>':'<div class="prompt"><kbd>B</kbd> Hold to drag a replica or cage</div>';
    else ph+=pm?.dragging!=null?'<div class="prompt"><kbd>B</kbd> Hold and move to drag · half speed · release to let go</div>':'<div class="prompt"><kbd>B</kbd> Bite nearby · hold away from people to dance</div>';
    if (pm.grace > 0 && o.stage!=='airborne') ph += `<div class="prompt">Keepers ignore you for ${Math.ceil(pm.grace)}s</div>`;}
  } else if (app.inGame) ph = '<div class="prompt">You are watching the mission</div>';
  if ($('#prompts').dataset.h !== ph) { $('#prompts').innerHTML = ph; $('#prompts').dataset.h = ph; }
  $('#ability').hidden=o.stage==='airborne';$('#tbtn-sp').hidden=o.stage==='airborne'&&!pm?.flashlight;
  $('#tbtn-sp small').textContent=o.stage==='airborne'?'Flashlight':'Ability';
  if (me) {
    const a = ANIMALS[me.a];
    $('#ab-name').textContent = me.skin==='monster_jude'?'Fart cloud':a.ability;
    const cd = pm ? pm.cd : 0;
    $('#ab-fill').style.height = Math.round((1 - cd) * 100) + '%';
    $('#ab-state').textContent = cd > 0 ? 'Recharging…' : 'Ready · Space';
    $('#tbtn-sp').style.background = cd > 0 ? `conic-gradient(rgba(255,227,106,0.95) ${Math.round((1 - cd) * 360)}deg, rgba(120,110,90,0.85) 0)` : '';
  }
}


function buildEmotes() {
  const box = $('#emotes'); box.innerHTML = '';
  const tog = document.createElement('button'); tog.className = 'btn small emote-toggle'; tog.textContent = '💬 Say'; tog.tabIndex = -1;
  tog.addEventListener('click', () => box.classList.toggle('open')); box.appendChild(tog);

  EMOTES.forEach((t, i) => { const b = document.createElement('button'); b.className = 'btn small'; b.textContent = `${i + 1} ${t}`; b.tabIndex = -1; b.addEventListener('click', () => { app.link?.send({ t: 'emote', i }); box.classList.remove('open'); }); box.appendChild(b); });
}

// ---------------- loop ----------------
function frame(now) {
  const dt = Math.min(0.1, (now - app.lastFrame) / 1000);
  app.lastFrame = now;
  if (app.inGame && app.world) {
    app.tickAcc += dt;
    while (app.tickAcc >= TICK) { app.tickAcc -= TICK; gameTick(); }
    const local = app.world.localPos(now);
    const dive=app.world.snap?.obj.dive;
    if(dive)drawDive($('#dive-view'),dive,app.overlay?null:app.guide,settings.motion);
    else if(!app.skydiving)app.renderer.draw(now, dt, { local, guide: app.overlay||app.paused?null:app.guide });
    app.hudT -= dt;
    if (app.hudT <= 0) { app.hudT = 0.1; updateHUD(); updateGuide(); }
    // footsteps
    const me = app.world.me();
    if (me && me.mv) { app.footT -= dt; if (app.footT <= 0) { audio.play('foot'); app.footT = me.a === 'tortoise' ? 0.6 : 0.3; } }
  }
  requestAnimationFrame(frame);
}

function updateGuide(){
  app.guide=!app.watching&&settings.guide&&!app.paused&&!app.overlay&&app.world?.snap?guideFor(app.world):null;
  const instruction=$('#guide-instruction');
  const text=app.guide?.text||'';
  if(instruction.textContent!==text)instruction.textContent=text;
  instruction.hidden=!text;
  $('#hud').classList.toggle('guide-visible',!!text);
}

function updateSign(w,inp){
  if(app.readingSign&&!signInReach(w,app.readingSign))app.readingSign=null;
  if(inp.e&&!app.signPress&&!app.overlay&&!w.snap.me?.pe?.ok&&!w.snap.me?.hold&&!w.snap.me?.carPush){
    const sign=signInReach(w);
    if(sign){app.readingSign=sign;app.signConsumes=true;}
  }
  app.signPress=!!inp.e;
  if(!inp.e)app.signConsumes=false;
  if(app.signConsumes)inp.e=false;
  const notice=$('#sign-notice');
  const text=app.readingSign?readSign(app.readingSign):'';
  if(notice.textContent!==text)notice.textContent=text;
  notice.hidden=!text||!!app.overlay;
}

function gameTick() {
  const w = app.world;
  if (!w.snap || app.paused || app.watching) return;
  let inp;
  if (app.bot && w.snap.me && w.zoo.id!=='airborne') inp = app.bot.update(clientView(), TICK);
  else inp = (app.overlay && app.overlay !== 'complete') ? { mx: 0, my: 0, sp: false, e: false } : input.state();
  if (app.overlay === 'complete') inp = { mx: 0, my: 0, sp: false, e: false };
  if(app.skydiving)inp.e=diveInput(!!app.overlay)||inp.e;
  else if(!app.bot)updateSign(w,inp);
  if(inp.city)app.link?.send({t:'city',...inp.city});
  if(inp.prison)app.link?.send({t:'prison',...inp.prison});
  if(inp.rescue)app.link?.send({t:'rescue',...inp.rescue});
  if(inp.vehicle)app.link?.send({t:'vehicle',...inp.vehicle});
  if(inp.panel)app.link?.send({t:'panel',...inp.panel});
  if(AUTOPILOT&&w.snap.me?.control?.instruction&&performance.now()-app.lastRelay>500){
    const c=w.snap.me.control.instruction;app.lastRelay=performance.now();
    app.link?.send({t:'chat',text:`@panel ${c.target} ${c.index} ${c.control} ${c.value}`});
    if(c.target===app.myId)app.teamClues[c.target]=c;
  }
  app.seq++;
  const msg = { t: 'in', s: app.seq, mx: Math.round(inp.mx * 100) / 100, my: Math.round(inp.my * 100) / 100, sp: inp.sp ? 1 : 0, e: inp.e ? 1 : 0, b:inp.b?1:0,run:inp.run?1:0 };
  if(inp.b)Object.assign(msg,app.renderer.danceView());
  app.link?.send(msg);
  w.predictStep({ seq: app.seq, mx: msg.mx, my: msg.my,run:msg.run });
}

function clientView() {
  const w = app.world, s = w.snap, d = w.defs, me = w.me();
  return {
    panel:s.me?.control,teamClues:Object.values(app.teamClues),
    world: w, zoo: w.zoo, staff:s.st,
    prison:s.me?.prison,rescue:s.rescue,flight:s.me?.flight,
    vehicle:s.me?.vehicle,
    me: { skin:me.skin,wallTurn:s.me?.wallTurn,wallDone:s.me?.wallDone,outfit:s.me?.city?.outfit||{},airportCleared:s.me?.airportCleared,airportPaid:s.me?.airportPaid,holding:!!me.hk,stamina:s.me?.stamina,exhausted:s.me?.exhausted,money:s.me?.city?.money||0,tools:s.me?.city?.tools||[],shopping:!!s.me?.city?.shopping,shopCategory:s.me?.city?.category,cart:s.me?.city?.cart||[],food:s.me?.city?.food||{},location:me.location,cageDistrict:me.cageDistrict,caged:!!me.caged,keys:me.ck,staffKeys:s.me?.city?.keys,id: app.myId, x: s.me.x, y: s.me.y, animal: me.a, face: me.f, flags: me.s, carry: me.c, materials: me.supplies, enc: w.zoo.enclosures.findIndex((e) => e.animal === me.a) },
    obj: s.obj,
    objects: d.objects.map((o, i) => ({ ...o, state: s.os[i] })),
    gates: d.gates.map((g, i) => ({ ...g, state: Number(s.g[i]) })),
    npcs: s.np.map((n) => ({ enc: w.zoo.enclosures.findIndex((e) => e.animal === n.a), state: n.s })),
    activeIds: s.pl.filter((p) => p.act).map((p) => p.id),
    bays: d.bays,
  };
}

// ---------------- actions ----------------
// Opened as a downloaded file (no server): solo works, online rooms need the hosted game.
const OFFLINE_FILE = location.protocol === 'file:' && !params.get('server');
const OFFLINE_MSG = 'Online rooms need the game server. This downloaded copy plays solo; open the game\'s web link to play with friends.';

async function startOnline(kind, code) {
  if (OFFLINE_FILE) { const where = kind === 'create' ? '#title-msg' : '#join-msg'; show(kind === 'create' ? 'title' : 'join'); $(where).textContent = OFFLINE_MSG; return; }
  const resumeCode=kind==='create'?await readProgressCode():'';if(resumeCode===null)return;app.resumeCode=resumeCode;
  const name = myName(kind==='join'?'#join-name':'#name');
  if (app.link) { try { app.link.close(); } catch { /* */ } }
  app.visiting=kind==='join';app.watching=false;watchHUD();
  app.mode = 'online'; app.lobby = null; app.pickAnimal = null;app.startAt=kind==='create'?$('#start-at').value:'zoo';
  const link = new OnlineLink(onMessage, connStatus);
  app.link = link;
  $('#loading-text').textContent = kind === 'create' ? 'Creating a room…' : 'Joining room…';
  show('loading');
  try {
    if (kind === 'create') await link.create(name);
    else await link.join(code, name);
  } catch {
    app.link = null;
    show(kind === 'create' ? 'title' : 'join');
    $(kind === 'create' ? '#title-msg' : '#join-msg').textContent = 'Could not reach the game server. Online play needs the Breakout Beasts! server running — solo play works offline.';
  }
}

async function startSolo() {
  const code=await readProgressCode();if(code===null)return;app.resumeCode=code;
  if (app.link) { try { app.link.close(); } catch { /* */ } }
  app.mode = 'solo'; app.lobby = null;app.startAt=$('#start-at').value;
  app.link = null;
  app.pickAnimal = app.pickAnimal || null;
  show('animals'); buildAnimals();
}

function toTitle() {
  app.watching=false;app.visiting=false;app.skydiving=false;$('#hud').classList.remove('diving');$('#skydive').hidden=true;watchHUD();
  updateArcadeUI(null);updatePrisonUI(null,0);updateDigPicker(null,null);updateLiveMap(null);updateRescueUI(null,null);updateCityUI(null,null,null);updateVehiclePanel(null);updateKeyFob(false);updateControlPanel(null);
  if (app.link) { try { app.link.close(); } catch { /* */ } }
  app.link = null; app.mode = null; app.lobby = null; app.inGame = false; app.world = null;
  audio.stopMusic();
  overlay(null);
  show('title');
}

function act(name, el) {
  audio.unlock();
  audio.play('click');
  switch (name) {
    case 'last-save': try{$('#progress-code').value=localStorage.getItem('bb-last-checkpoint')||'';}catch{}break;
    case 'solo': $('#title-msg').textContent = ''; startSolo(); break;
    case 'create': $('#title-msg').textContent = ''; startOnline('create'); break;
    case 'join': $('#join-msg').textContent = ''; $('#join-name').value=$('#name').value; show('join'); break;
    case 'join-go': {
      const code = $('#join-code').value.trim().toUpperCase();
      if (code.length < 4) { $('#join-msg').textContent = 'Enter the 5-letter room code.'; return; }
      startOnline('join', code); break;
    }
    case 'back': show('title'); break;
    case 'help': overlayReturn = app.overlay; overlay('help'); break;
    case 'help-close': overlay(overlayReturn === 'pause' ? 'pause' : null); overlayReturn = null; break;
    case 'settings': overlayReturn = app.overlay; syncSettingsUI(); overlay('settings'); break;
    case 'settings-close': overlay(overlayReturn === 'pause' ? 'pause' : null); overlayReturn = null; break;
    case 'watch-leave': toTitle();break;
    case 'watch-join': app.pickAnimal=null;show('animals');buildAnimals();break;
    case 'spectate':
      watchOptions($('#spectate-player'));
      $('#spectate-dialog').returnValue='';
      $('#spectate-dialog').showModal();
      break;
    case 'animals-back':
      if(app.watching){show('hud');break;}
      if(app.airRejoin)break;
      if (app.mode === 'solo') { if (app.link) { app.link.close(); app.link = null; } show('title'); }
      else if (app.lobby?.players.find((p) => p.id === app.myId)?.animal) { show('lobby'); renderLobby(); }
      else { toTitle(); }
      break;
    case 'animals-go': {
      if (!app.pickAnimal) return;
      if(app.visiting||app.watching){app.link?.send({t:'pick',animal:app.pickAnimal});break;}
      if(app.airRejoin){app.link?.send({t:'pick',animal:app.pickAnimal});break;}
      if (app.mode === 'solo') {
        if (!app.link) { app.link = new SoloLink(onMessage); app.link.create(myName()); }
        if(app.resumeCode){app.link.send({t:'checkpoint',code:app.resumeCode});app.resumeCode='';}
        app.link.send({ t: 'pick', animal: app.pickAnimal });
        app.link.send({ t: 'start',startAt:app.startAt||'zoo' });
      } else {
        app.link?.send({ t: 'pick', animal: app.pickAnimal });
        show('lobby'); renderLobby();
      }
      break;
    }
    case 'copy': {
      const url = `${location.origin}${location.pathname}?room=${app.lobby?.code}`;
      (navigator.clipboard?.writeText(url) || Promise.reject()).then(() => { $('#lobby-msg').textContent = ''; caption('Invite link copied!', 'good'); }, () => { $('#lobby-msg').textContent = 'Share this link: ' + url; });
      break;
    }
    case 'lobby-ready': { const me = app.lobby.players.find((p) => p.id === app.myId); app.link.send({ t: 'ready', ready: !me?.ready }); break; }
    case 'lobby-start': app.link.send({ t: 'start',startAt:app.startAt||'zoo' }); break;
    case 'lobby-animal': show('animals'); buildAnimals(); break;
    case 'lobby-leave': toTitle(); break;
    case 'part-menu':$('#host-part-choices').hidden=!$('#host-part-choices').hidden;break;
    case 'restart-part':app.link?.send({t:'restartPart'});break;
    case 'uniform-wear':app.link?.send({t:'uniform',op:'wear',uniform:el.dataset.uniform||null});closePause();break;
    case 'pause': openPause(); break;
    case 'resume': closePause(); break;
    case 'save': app.link?.send({t:'save'});break;
    case 'copy-save': {const code=app.savedProgress?.code;if(code)(navigator.clipboard?.writeText(code)||Promise.reject()).then(()=>caption('Progress code copied!','good'),()=>{$('#saved-progress-code').focus();$('#saved-progress-code').select();caption('Select and copy the complete code above.');});break;}
    case 'download-save': {if(!app.savedProgress)return;const url=URL.createObjectURL(new Blob([(app.savedProgress.backupCode||app.savedProgress.code)+'\n'],{type:'text/plain'})),a=document.createElement('a');a.href=url;a.download='breakout-beasts-progress.txt';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);break;}
    case 'quit': toTitle(); break;
    case 'continue': app.link?.send({t:'continue'});break;
    case 'replay': app.link?.send({ t: 'replay' }); break;
    case 'to-lobby': app.link?.send({ t: 'toLobby' }); break;
    case 'to-title': toTitle(); break;
  }
  void el;
}

async function finishSave(msg){
 const backup=msg.code;let code='',durable=false,serverSaved=false,localSaved=false;
 try{const response=await fetch('api/checkpoints',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({backup})}),result=await response.json();if(!response.ok)throw new Error(result.error);code=result.code;durable=result.durable;serverSaved=true;}catch{code=Array.from(crypto.getRandomValues(new Uint8Array(10)),n=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[n%32]).join('');}
 try{localStorage.setItem('bb-checkpoint-'+code,backup);localStorage.setItem('bb-last-checkpoint',code);localSaved=true;$('#use-last-save').hidden=false;}catch{}
 if(!serverSaved&&!localSaved)code='';
 app.savedProgress={...msg,code,backupCode:backup};$('#saved-progress-code').value=code;$('#save-summary').textContent=msg.summary+(code?(!durable?' · Download a backup to keep this save safe across updates.':''):' · Download your backup: code storage is unavailable.');$('#save-result').hidden=false;
 renderPauseMenu();
}
async function readProgressCode(){const raw=$('#progress-code').value.trim();if(!raw)return '';try{let code=raw;if(/^[A-HJ-NP-Z2-9]{10}$/i.test(raw)){const short=raw.toUpperCase();code='';try{code=localStorage.getItem('bb-checkpoint-'+short)||'';}catch{}if(!code){const response=await fetch('api/checkpoints/'+short),result=await response.json();if(!response.ok)throw new Error(result.error);code=result.backup;}}decodeCheckpoint(code);return code.replace(/\s/g,'');}catch(e){$('#title-msg').textContent=e.message||'Could not load progress.';return null;}}

function renderPauseMenu(){
  const host=app.mode==='solo'||app.lobby?.hostId===app.myId;
  const uniforms=app.world?.snap?.me?.uniforms;$('#uniform-options').hidden=!uniforms?.owned.length;$('#uniform-options').innerHTML=uniforms?.owned.length?`<p>Stolen uniforms</p>${uniforms.owned.map(u=>`<button class="btn small" data-act="uniform-wear" data-uniform="${u.type}" ${uniforms.wearing===u.type?'disabled':''}>Wear ${esc(u.label.toLowerCase())}${u.compromised?' · compromised':''}</button>`).join('')}<button class="btn small" data-act="uniform-wear" data-uniform="" ${uniforms.wearing?'':'disabled'}>Wear own clothes</button>`:'';
  $('#pause-part').hidden=!host;$('#host-part-choices').hidden=true;
  $('#pause-h').textContent=app.paused?'Group paused':'Menu';
  $('#pause-copy-room').hidden=app.mode==='solo';$('#pause-room-code').textContent=app.mode==='solo'?'Solo game':`Room code: ${app.lobby?.code||''}`;
  $('#pause-note').textContent=app.paused?(host?'The whole group is paused. Save a checkpoint or resume when ready.':'The host paused the whole group. Wait for the host to resume.'):(host?'Choose Pause & Save Group to freeze play for everyone and generate a progress code.':'The game keeps moving while your menu is open. Only the host can pause and save.');
  $('#pause-save').hidden=!host||app.skydiving;$('#pause-resume').disabled=app.groupPaused&&!host;$('#pause-resume').textContent=app.groupPaused&&!host?'Waiting for host':'Resume';$('#quit-btn').textContent=app.mode==='solo'?'Quit to title':'Leave room';
}
function openPause(){if(!app.inGame)return;overlay('pause');releaseVehicleControls();renderPauseMenu();if(app.mode==='solo'){app.paused=true;app.link?.send({t:'pause',on:true});}}
function closePause(){const host=app.mode==='solo'||app.lobby?.hostId===app.myId;if(app.groupPaused&&!host)return;if(app.paused){app.link?.send({t:'pause',on:false});}else overlay(null);}

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (b) { act(b.dataset.act, b); return; }
  const cw = e.target.closest('[data-cw]');
  if (cw) app.link?.send({ t: 'continueWithout', pid: cw.dataset.cw });
});
$('#join-code').addEventListener('keydown', (e) => { if (e.key === 'Enter') act('join-go'); });
document.addEventListener('pointerdown', () => audio.unlock(), { once: false });

input.onKey = (code, e) => {
  if (code === 'Escape') {
    if(!app.overlay&&!app.paused&&app.world?.snap?.me?.digChoice){app.link?.send({t:'dig',op:'cancel'});return true;}
    if (app.overlay === 'settings' || app.overlay === 'help') { act(app.overlay + '-close'); return true; }
    if (app.overlay === 'pause') { closePause(); return true; }
    if (app.inGame && !app.overlay && app.objectivesOpen) {setObjectivesOpen(false);return true;}
    if (app.inGame && !app.overlay) { openPause(); return true; }
    if (app.screen === 'join' || app.screen === 'animals') { act(app.screen === 'join' ? 'back' : 'animals-back'); return true; }
    return false;
  }
  if (app.inGame && !app.overlay && e.target?.tagName !== 'INPUT') {
    if (/^Digit[1-6]$/.test(code)) { app.link?.send({ t: 'emote', i: Number(code.slice(5)) - 1 }); return true; }
  }
  if (!app.inGame) audio.unlock();
  return false;
};

// settings UI
for(const id of ['#title-hard','#join-hard'])$(id).addEventListener('input',e=>{settings.hard=e.target.checked;applySettings();saveSettings();});
function syncSettingsUI() {
  $('#set-hard').checked=settings.hard;
  $('#set-labels').checked=settings.labels;
  $('#set-music').value = settings.music; $('#set-sfx').value = settings.sfx; $('#set-mute').checked = settings.mute;
  $('#set-motion').checked = settings.motion; $('#set-captions').checked = settings.captions; $('#set-bigtext').checked = settings.bigtext; $('#set-touch').value = settings.touch;$('#set-touch-side').value=settings.touchSide;
}
for (const [id, key, type] of [['#set-hard','hard','b'], ['#set-music', 'music', 'n'], ['#set-sfx', 'sfx', 'n'], ['#set-mute', 'mute', 'b'], ['#set-motion', 'motion', 'b'], ['#set-captions', 'captions', 'b'], ['#set-bigtext', 'bigtext', 'b'], ['#set-labels','labels','b'], ['#set-touch', 'touch', 's'],['#set-touch-side','touchSide','s']]) {
  $(id).addEventListener('input', (e) => { if(key==='touchSide')input.releaseAll();settings[key] = type === 'n' ? Number(e.target.value) : type === 'b' ? e.target.checked : e.target.value; applySettings(); saveSettings(); if (key === 'sfx') audio.play('click'); });
}

function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

// ---------------- boot ----------------
async function boot() {
  try {
    mountDive(msg=>app.link?.send(msg));
    mountLiveMap();mountRescueUI(msg=>app.link?.send(msg));
    mountCityUI(msg=>app.link?.send(msg));mountPrisonUI(msg=>app.link?.send(msg));mountArcadeUI(msg=>app.link?.send(msg));mountDigPicker(msg=>app.link?.send(msg));
    mountControlPanel(msg=>app.link?.send(msg));
    mountVehiclePanel(msg=>app.link?.send(msg));
    await loadImages();
    buildSprites();
    getZoo('moonleaf');
    app.renderer = new Renderer($('#game'));
    applySettings();
    input.attachTouch($('#touch'));
    window.addEventListener('resize',resizeGame);
    window.visualViewport?.addEventListener('resize',resizeGame);
    resizeGame();
    buildTitle();
    if (OFFLINE_FILE) {
      for (const a of ['create', 'join']) { const b = document.querySelector(`#title [data-act="${a}"]`); b.disabled = true; b.title = OFFLINE_MSG; }
      const note = document.createElement('p'); note.className = 'info'; note.id = 'offline-note'; note.textContent = 'Downloaded copy: solo play works offline. ' + OFFLINE_MSG.split('. ')[0] + '.';
      $('#title .menu').after(note);
    }
    const room = params.get('room');
    const reloaded = performance.getEntriesByType('navigation')[0]?.type === 'reload';
    if (room && !reloaded) {
      show('join');
      $('#join-code').value = room.toUpperCase().slice(0, 5);
    } else show('title');
    requestAnimationFrame(frame);
  } catch (err) {
    console.error(err);
    $('#loading-text').textContent = 'Something went wrong while loading the zoo. Please refresh the page.';
  }
}

window.__bb.dropConnection = () => app.link?.dropForTest?.();
window.__bb.input = input;
window.__bb.botState = () => app.bot ? {script:app.bot.scriptName,step:app.bot.si,current:app.bot.script?.[app.bot.si],recent:app.bot.log.slice(-4)} : null;
window.__bb.state = () => ({ screen: app.screen, overlay: app.overlay, inGame: app.inGame, myId: app.myId, lobby: app.lobby, snap: app.world?.snap ? { tick: app.world.snap.tick, phase: app.world.snap.phase, obj: app.world.snap.obj, pl: app.world.snap.pl, st: app.world.snap.st, g: app.world.snap.g, tv: app.world.snap.tv } : null, results: app.results, conn: app.connState });
boot();

if('serviceWorker' in navigator&&!globalThis.__BB_ASSETS__&&['http:','https:'].includes(location.protocol))navigator.serviceWorker.register('sw.js').catch(()=>{});

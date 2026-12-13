import {cellTarget,allTeamCaptive} from './team-capture.js';
import {uniformHold,uniformCrime,uniformHoldCrime,compromiseUniform} from './uniforms.js';
import {initAirport,airportObject,airportCrime,stepAirport} from './airport.js';
import {arcadeObject,arcadeHold,arcadeAction,arcadePersonal} from './arcade.js';
import {stepRunway} from './runway.js';
import {moveCarPursuit} from './vehicle-police.js';
import {ANIMAL_IDS} from './animals.js';
import {initPolice,alertPrisonEscape,policeRunOver,policeRecognized,policeExpose,policeRecognition,stealPoliceCar,startPolicePatrols,stepPolice,policePersonal} from './police.js';
import {initPrison,prisonObject,prisonHold,prisonAction,prisonPersonal,stepPrison,policeImprison,cancelPrisonGame} from './prison.js';
import {vehicleCells} from './driving.js';
import {shopObject,shopHold,shopAction,shopPersonal,reportShoplifting} from './shops.js';
import {pushPersonal} from './car-pushing.js';
import {safeArrival,recoverCityPlayer} from './city-movement.js';
import {Game} from './game.js';
import {initFleet,rebuildFleet,crewFor,carTarget,fleetAction,fleetFits,stepFleet,fleetPersonal,publicCar,assignCrew} from './city-fleet.js';
import {initCrowds,stepCrowds,panicCrowd} from './crowds.js';
import {initRescue,isRescueScene,rescueTarget,rescueObject,rescueHold,rescueReturn,stepRescue,rescuePublic,rescuePersonal,rescueAction,wantedInRescue,exposeRescue,allRescued} from './rescue-chapter.js';
import {ParkingGame,CAR_CONTROLS} from './parking-game.js';
import {dist,lineOfSight} from './util.js';
import {DIRS,tileBlocksVision} from './tiles.js';
import {isDisguised} from './wardrobe.js';
import {gpsFor} from './navigation.js';
import {makeKeepers,streetResponseCount,staffKeyScope,staffKeyLabel} from './staff.js';
export class CityGame extends ParkingGame{
 constructor(args){
  super({...args,worldId:'city',options:{...args.options,staff:false}});this.visited=new Set();this.scoreLog.staffEnabled=args.options?.staff!==false;this.vaultCash=12000;this.vaultProgress=0;this.controlAlarm=null;this.controlArrived=false;this.controlKind='animal';this.controlLimit=120;this.bankBiteReported=false;
  for(const gate of this.zoo.gates)this._addGate({...gate,tiles:gate.tiles.map(t=>[...t])});
  this.humans=[];
  for(const p of this.activePlayers()){p.money=0;p.tools=[];p.food={};p.cart=[];p.carKeys=[];p.owned=[];p.outfit={};p.location='street';p.disguiseBlown=false;p.cageHits=0;p.shopping=false;p.inVehicle=true;p.x=this.vehicle.x;p.y=this.vehicle.y;}
  initPolice(this);initPrison(this);this._ensureNavigator();this.vehicle.unlocked=true;this.vehicle.values.navigation=this.zoo.destinations[0].name;initRescue(this,this.scoreLog.staffEnabled);
  if(this.scoreLog.staffEnabled){
   const route=[[117,153],[123,153],[123,147],[115,147]];
   const [guard]=makeKeepers([{route,start:0}],1);
   this.staff.push(Object.assign(guard,{id:this.nid++,scene:'control'}));
  }
  initFleet(this);initCrowds(this);initAirport(this,args.options?.staff!==false);this.rebuildBlock();
 }
 _ensureNavigator(){const ids=this.activePlayers().map(p=>p.id);if(ids.length&&!this.vehicle.owners.navigation)this.vehicle.owners.navigation=ids.at(-1);}
 removePlayer(id){Game.prototype.removePlayer.call(this,id);for(const car of this.cars)assignCrew(this,car);}
 rebuildBlock(){if(this.cars)rebuildFleet(this);else super.rebuildBlock();}
 _vehicleCrew(){return this.cars?crewFor(this,this.vehicle):this.activePlayers();}
 _carFits(x,y,angle){return this.cars?fleetFits(this,x,y,angle):super._carFits(x,y,angle);}
 vehicleAction(pid,msg){if(this.players.get(pid)?.sleepUntil>this.time)return;return fleetAction(this,pid,msg);}

 _hitKeepers(){const before=new Set(this.staff.filter(s=>s.permanentDown).map(s=>s.id));super._hitKeepers();for(const s of this.staff)if(s.police&&s.permanentDown&&!before.has(s.id))policeRunOver(this,s);}
 _carControls(){return CAR_CONTROLS.map(c=>c.id==='navigation'?{...c,choices:this.zoo.destinations.map(d=>d.name),goal:this.zoo.destinations[0].name,hint:'Choose a destination. Read your GPS turns aloud to the driver.'}:c);}
 detectable(p){return !(p.policeEscapeUntil>this.time)&&!p.caged&&p.chapterStation==null&&!p.inPlane&&(p.location==='street'||isRescueScene(p.location)||!!this.zoo.interiors[p.location]||p.location==='bank'&&this.controlArrived&&this.controlKind==='police')&&(!isDisguised(p)||this.police?.active||this.policeWanted?.has(p.id)||policeRecognized(this,p)||wantedInRescue(this,p))&&super.detectable(p);}
 _policeVisible(s,p){const car=s.inCar?this.cars.find(c=>c.id===s.carId):null;if(!car)return Game.prototype.canSee.call(this,s,p);const cells=new Set(vehicleCells(car,this.w,this.h)),view=Object.create(this);view.visionBlocked=(x,y)=>cells.has(y*this.w+x)?tileBlocksVision(this.tileAt(x,y)):this.visionBlocked(x,y);return Game.prototype.canSee.call(view,s,p);}
 canSee(s,p){if(p.id&&(s.scene||'street')!==(p.location||'street'))return false;if(p.id){if(s.police&&!policeRecognized(this,p))return false;if(!s.police&&isDisguised(p)&&!wantedInRescue(this,p))return false;}return s.inCar?this._policeVisible(s,p):super.canSee(s,p);}
 _stepStaff(s,dt){if(this.flightChapter)return;if(s.disperseExit&&!(s.downUntil>this.time)){if(dist(s.x,s.y,s.disperseExit[0]+.5,s.disperseExit[1]+.5)<1.5){const door=this.obj('enter-'+s.scene),tile=door&&this._nearestStaffTile(...door.stand);if(tile){s.scene='street';s.x=tile[0]+.5;s.y=tile[1]+.5;s.route=[[50,44],[88,44],[88,76],[50,76]];s.wp=0;s.path=null;s.state='return';delete s.disperseExit;}}return Game.prototype._stepStaff.call(this,s,dt);}if(s.downUntil>this.time||s.draggedBy)return Game.prototype._stepStaff.call(this,s,dt);if(moveCarPursuit(this,s,dt))return;if(s.stationResponseUntil!=null&&s.police&&!(s.downUntil>this.time)&&s.scene==='street'){const door=this.obj('enter-police'),goal=door.stand;if(dist(s.x,s.y,goal[0]+.5,goal[1]+.5)<2){if(this.time<s.stationResponseUntil)return;const spawn=this.zoo.interiors.police.spawn;s.scene='police';s.x=spawn[0]+.5;s.y=spawn[1]+.5;s.goal=[60,184];s.route=[[60,187],[83,187],[83,166],[37,166],[37,187]];s.wp=0;s.path=null;s.state='investigate';delete s.stationResponseUntil;}else if(s.state!=='chase'){s.state='investigate';s.goal=[...goal];}}if(!s.police)return super._stepStaff(s,dt);policeRecognition(this,s,dt,(guard,p)=>this._policeVisible(guard,p));if(s.inCar){const seen=this.activePlayers().find(p=>this.detectable(p)&&this.canSee(s,p));if(seen&&s.state!=='chase')this._radio(s,seen);return;}const zoo=this.zoo;this.zoo={...zoo,staff:{...zoo.staff,patrolSpeed:2.8,alertSpeed:3.1,investigateSpeed:3.2,chaseSpeed:3.8}};try{return super._stepStaff(s,dt);}finally{this.zoo=zoo;}}
 _takeStaffKeys(p,s){
  if(s.keysLooted)return;
  const scope=staffKeyScope(s.police&&(!s.scene||s.scene==='street')?'police':s.scene||'street');
  const keys=p.staffKeys??=[];
  if(!keys.includes(scope))keys.push(scope);
  s.keysLooted=true;
  s.keyHolder=p.id;
  this.emit({k:'keystolen',pid:p.id,staff:s.id});
  this.msg(p,`Keys stolen: ${staffKeyLabel(scope)}.`);
  if(s.police&&s.carId&&!p.carKeys.includes(s.carId))stealPoliceCar(this,p,s);
 }

 arcadeAction(pid,msg){arcadeAction(this,pid,msg);}
 prisonAction(pid,msg){prisonAction(this,pid,msg);}
 _radio(s,p){const all=this.staff;this.staff=all.filter(q=>(q.scene||'street')===(s.scene||'street'));super._radio(s,p);this.staff=all;}
 controlAction(pid,msg){if(this.players.get(pid)?.chapterStation!=null)return rescueAction(this,pid,msg);return super.controlAction(pid,msg);}
 rescueAction(pid,msg){return rescueAction(this,pid,msg);}
 abilityTarget(p){if(p.caged&&allTeamCaptive(this))return {text:'Hold E: take turns gripping your cell walls',idle:true};if(p.caged&&['police','airport'].includes(p.cageDistrict))return {text:'Pick one prison lock per captured animal (E)',idle:true};return p.caged?{text:'Wait for a rescue; if everyone is caged, each animal must ram the door twice',idle:true}:p.shopping?{text:p.location==='hardware'?'Choose a tool for the team habitat':p.location==='grocery'?'Choose food to lure the lion':'Choose your disguise',idle:true}:super.abilityTarget(p);}
 inOwnEnclosure(p){return !!p.caged;}
 _stepPlayer(p,dt){if(p.inVehicle&&this.cars){const car=this.cars.find(c=>c.id===p.vehicleId);if(car){p.x=car.x;p.y=car.y;p.moving=false;return;}}if(p.shopping||p.chapterStation!=null||p.prisonGame!=null||p.arcade||p.inPlane){p.moving=false;return;}super._stepPlayer(p,dt);}
 _near(a,b,r=1.65){return dist(a.x,a.y,b.x,b.y)<r&&lineOfSight(a.x,a.y,b.x,b.y,(x,y)=>this.visionBlocked(x,y));}
 interactTarget(p){
  const cell=cellTarget(this,p);if(cell)return cell;
  if(p.dragging!=null)return {text:'Hold Bite and move to drag; release to let go',idle:true};
  if(p.inVehicle||p.prisonGame!=null||p.capturedT>0||p.under||p.hop||p.slide)return null;
  if(p.caged&&!allTeamCaptive(this))return {text:'A teammate must open the cage from outside',idle:true};
  if(p.caged&&['police','airport'].includes(p.cageDistrict)){const lock=this.objects.filter(o=>o.kind==='prisonLock'&&(o.prison==='airport'?p.location==='airport':p.location==='police')&&dist(p.x,p.y,o.x+.5,o.y+.5)<1.9).sort((a,b)=>dist(p.x,p.y,a.x+.5,a.y+.5)-dist(p.x,p.y,b.x+.5,b.y+.5))[0];return lock?prisonObject(this,p,lock):{text:`Open ${this.activePlayers().filter(q=>q.caged&&q.cageDistrict===p.cageDistrict).length} locks — one per captured animal`,idle:true};}
  const prison=p.location==='airport'?this.airportPrison:p.location==='police'?this.prison:null;
  if(prison?.active&&!p.caged&&prison.layout.doorTiles.some(([x,y])=>dist(p.x,p.y,x+.5,y+.5)<2)){
   const lock=prison.locks.find(l=>!l.done&&!l.owner);
   if(lock)return prisonObject(this,p,this.obj(prison.prefix+lock.id));
  }
  const districtTarget=rescueTarget(this,p);if(districtTarget)return districtTarget;
  if(p.caged){const all=this.activePlayers().every(q=>q.caged&&q.capturedT<=0);if(!all)return {text:'A teammate must open the outside cage latch',idle:true};if(dist(p.x,p.y,...this.zoo.controlLayout.door.map(v=>v+.5))>2.5)return {text:'Everyone move to the cage door, then hold E to ram it twice each',idle:true};if(p.cageHits>=2)return {text:'Your two hits are done — wait for your teammates',idle:true};return {text:`Hold E: ram the cage door (${p.cageHits}/2)`,run:()=>{p.hold={kind:'cityRam',btn:'e',t:0,need:.9};}};}
  const world=this._worldInteractTarget(p,1.7);if(world?.run)return world;
  const car=carTarget(this,p);if(car?.run)return car;
  const theft=this._theftTarget(p);if(theft)return theft;
  if(p.location==='street'){const n=this.humans.find(n=>n.scene==='street'&&n.carId&&!p.carKeys.includes(n.carId)&&this._near(p,n,1.8));if(n)return {text:'Hold E: steal car keys',run:()=>{p.hold={kind:'cityCarKey',btn:'e',human:n.id,t:0,need:1.1};}};}
  const human=this._cashPeople().find(n=>n.scene===p.location&&this._near(p,n)&&n.wallet>0&&(n.asleep||!n.picked));
  if(human)return {text:human.asleep?'Hold E: take wallet ($20)':`Hold E: pickpocket ($${this._walletAmount(human)})`,run:()=>{p.hold={kind:'citySteal',btn:'e',human:human.id,t:0,need:human.asleep?.7:1.5};}};
  return world||car;
 }
 _objectInteraction(p,o){
  const activity=arcadeObject(this,p,o)||airportObject(this,p,o);if(activity)return activity;
  const lock=prisonObject(this,p,o);if(lock)return lock;
  const shop=shopObject(this,p,o);if(shop)return shop;
  if(o.kind==='vehicle')return this.cars?carTarget(this,p):super._objectInteraction(p,o);

  const district=rescueObject(this,p,o);if(district)return district;
  if(o.kind==='cityDoor'&&o.scene==='airport'&&!allRescued(this))return {text:'Free every zoo, pet-store and Animal Control animal before leaving for the airport',idle:true};
  if(o.kind==='cityDoor')return {text:o.label+' (E)',run:()=>this._enter(p,o.scene,o.from)};

  if(o.kind==='vaultWheel')return this.gate('city-vault')?.state?{text:'Vault open — collect the cash inside',idle:true}:p.vaultDone?{text:'Your turn is done. Each teammate must turn the wheel.',idle:true}:{text:'Hold E: turn the vault wheel for 3 seconds',run:()=>{if(p.location==='bank')p.hold={kind:'cityVault',btn:'e',t:0,need:Infinity};}};
  if(o.kind==='vaultCash')return {text:this.vaultCash?`Hold E for 5 seconds: take vault money ($${this.vaultCash} left)`:'The vault is empty',...(this.vaultCash?{run:()=>{if(p.location==='bank'&&this.gate('city-vault').state&&p.x>this.zoo.bankLayout.wallX)p.hold={kind:'vaultCash',btn:'e',obj:o.id,t:0,need:5};}}:{idle:true})};
  if(o.kind==='controlLatch')return {text:'Open the cage and rescue every captured animal',run:()=>{if(p.location==='control'&&!p.caged)this._releaseCityCage(p);}};
  return super._objectInteraction(p,o);
 }
 _enter(p,scene,from,arrival){
  if(p.dragging!=null){this.msg(p,'Release Bite before using a doorway.');return;}
  if(p.inVehicle||p.caged||p.capturedT>0||!p.connected)return;
  let point;if(scene==='street'){const door=this.obj('enter-'+(from||p.location));if(!door)return;point=[door.stand[0]+.5,door.stand[1]+.5];}else{const room=this.zoo.interiors[scene];if(!room)return;point=(arrival||room.spawn).map(v=>v+.5);}
  point=safeArrival(this,p.animal,scene,point);if(!point){this.msg(p,'The doorway is blocked. Make some space outside.');return;}
  if(p.location==='airport'&&scene!=='airport'){p.airportPaid=false;p.airportCleared=null;p.airportAirside=false;}p.arcade=null;p.location=scene;p.shopping=false;p.shopShelf=null;p.hold=null;p.shell=false;p.slide=null;p.hop=null;p.under=null;p.x=point[0];p.y=point[1];p.safe=point;p.grace=Math.max(3,(p.policeEscapeUntil||0)-this.time);p.input={};if(scene==='street')reportShoplifting(this,p);this.emit({k:'cityenter',pid:p.id,scene});
 }
 cityAction(pid,msg){
  if(this.players.get(pid)?.sleepUntil>this.time)return;
  const p=this.players.get(pid);if(this.phase!=='play'||!p?.active||!p.connected||p.capturedT>0||p.caged||p.inVehicle)return;
  if(shopAction(this,p,msg))return;
  if(['leaveShop','leaveHardware'].includes(msg.op)&&['thrift','hardware'].includes(p.location)){this._enter(p,'street',p.location);return;}

 }
 _bite(p){
  if(p.caged||p.shopping||p.chapterStation!=null||p.inPlane||p.under||p.hop||p.slide||p.shell)return;

  if(p.capturedT<=0&&!p.inVehicle){
   const [fx,fy]=DIRS[p.face],human=this.humans.find(n=>n.scene===p.location&&!n.asleep&&this._near(p,n,1.75)&&(n.x-p.x)*fx+(n.y-p.y)*fy>-.35);
   if(human){if(p.muzzled){this.msg(p,'Your muzzle prevents biting. A teammate can bite it off.');return true;}human.asleep=true;human.wallet=human.walletLooted?0:20;panicCrowd(this,p);p.biteCool=0;p.biteAnimT=.4;p.hold=null;const exposed=!p.uniform||uniformCrime(this,p);if(exposed)p.disguiseBlown=true;this._callLocalControl(p);airportCrime(this,p,true);this.emit({k:'citybite',pid:p.id});if(this.police?.active&&exposed)policeExpose(this,p);return true;}
  }
  const down=this.staff.filter(s=>s.downUntil>this.time).length;const bit=super._bite(p);if(this.staff.filter(s=>s.downUntil>this.time).length>down){if(!p.uniform||uniformCrime(this,p))p.disguiseBlown=true;for(const s of this.staff)if(s.downUntil>this.time&&!s.walletLooted)s.wallet=20;panicCrowd(this,p);this._callLocalControl(p);airportCrime(this,p,true);if(isRescueScene(p.location))exposeRescue(this,p);}
  return bit;
 }
 _exposeDancer(p,guard){
  p.disguiseBlown=true;
  if(guard.police)policeExpose(this,p);
  else if(isRescueScene(p.location))exposeRescue(this,p);
  this._radio(guard,p);
 }
 noise(x,y,r,src,delay=0){const all=this.staff;this.staff=all.filter(s=>(s.scene||'street')===(src?.location||'street'));try{return super.noise(x,y,r,src,delay);}finally{this.staff=all;}}
 _walletAmount(person){return person.asleep?20:Math.min(person.wallet,this.humans.includes(person)?3:1);}
 _cashPeople(){for(const s of this.staff){s.scene=s.scene||'street';if(s.wallet==null)s.wallet=20;s.asleep=!!s.permanentDown||s.downUntil>this.time;}return [...this.humans,...this.staff.filter(s=>!s.inCar&&s.keysLooted&&!s.walletLooted)];}
 _callLocalControl(p){
  // Bank staff use the displayed response timer, never the faster neighborhood response.
  const bank=p.location==='bank';
  if(bank&&!this.bankBiteReported&&!this.bankAlarmTriggered&&!this.gate('city-vault').state){this.controlAlarm=null;this.controlArrived=false;this.controlKind='animal';}
  this._callControl();this.localControl=this.localControl||[];
  if(bank)this.bankBiteReported=true;
  else if(!this.localControl.some(r=>!r.done&&r.scene===p.location))this.localControl.push({scene:p.location,x:p.x,y:p.y,at:this.time+12});
  this.msg(p,'Animal control is coming to this area!');
 }
 _callControl(seconds=120,kind='animal'){
  if(this.controlArrived&&(kind!=='police'||this.controlKind==='police'))return;
  const initial=this.controlAlarm===null,shorter=!initial&&seconds<this.controlAlarm,upgrade=kind==='police'&&this.controlKind!=='police';
  if(initial||shorter||upgrade){this.controlAlarm=initial?seconds:Math.min(this.controlAlarm,seconds);if(initial||upgrade)this.controlLimit=seconds;if(kind==='police'||initial)this.controlKind=kind;this.controlArrived=false;this.emit({k:'controlcalled',seconds:this.controlAlarm,kind:this.controlKind});}
 }
 _continueHold(p,inp,dt){
  uniformHoldCrime(this,p,inp);
  if(uniformHold(this,p,inp,dt)||arcadeHold(this,p,inp,dt)||prisonHold(this,p,inp,dt)||shopHold(this,p,inp,dt)||rescueHold(this,p,inp,dt))return;
  if(p.hold.kind==='vaultCash'){const h=p.hold,o=this.obj(h.obj);if(!inp.e||Math.hypot(inp.mx||0,inp.my||0)>.15||!p.connected||p.caged||p.capturedT>0||p.location!=='bank'||!o||!this._near(p,{x:o.x+.5,y:o.y+.5},1.9)||p.x<=this.zoo.bankLayout.wallX||!this.gate('city-vault').state){p.hold=null;return;}h.t+=dt;if(h.t>=5){const amount=Math.min(500,this.vaultCash);this.vaultCash-=amount;p.money+=amount;p.hold=null;if(amount)this.emit({k:'cash',pid:p.id,amount});}return;}
  const h=p.hold;if(h.kind==='cityCarKey'){const n=this.humans.find(n=>n.id===h.human);if(!inp.e||p.location!=='street'||!n||!this._near(p,n,1.8)){p.hold=null;return;}h.t+=dt;if(h.t>=h.need){if(!p.carKeys.includes(n.carId))p.carKeys.push(n.carId);p.carFob=n.carId;p.hold=null;this.emit({k:'keystolen',pid:p.id,car:n.carId});this.msg(p,'Car keys stolen! Use your key fob to find and unlock the car.');}return;}if(!['citySteal','cityVault','cityRam'].includes(h.kind))return super._continueHold(p,inp,dt);
  if(!inp.e||!p.connected||p.capturedT>0){p.hold=null;return;}
  if(h.kind==='cityVault'){if(p.location!=='bank'||p.caged||dist(p.x,p.y,...this.zoo.bankLayout.wheel.map(v=>v+.5))>2.8||this.gate('city-vault').state)p.hold=null;return;}
  if(h.kind==='citySteal'){const human=this._cashPeople().find(n=>n.id===h.human);if(p.caged||p.location!==human?.scene||!human||!this._near(p,human)||!human.wallet||(!human.asleep&&human.picked)){p.hold=null;return;}h.t+=dt;if(h.t>=h.need){const amount=this._walletAmount(human);if(human.asleep){human.walletLooted=true;human.wallet=20;}human.wallet-=amount;human.picked=true;p.money+=amount;p.hold=null;this.emit({k:'cash',pid:p.id,amount});uniformCrime(this,p);airportCrime(this,p);}return;}
  if(!p.caged||!this.activePlayers().every(q=>q.caged&&q.capturedT<=0)||dist(p.x,p.y,...this.zoo.controlLayout.door.map(v=>v+.5))>2.5){p.hold=null;return;}
  h.t+=dt;if(h.t>=h.need){p.cageHits=Math.min(2,p.cageHits+1);p.hold=null;this.emit({k:'cageram',pid:p.id});if(this.activePlayers().every(q=>q.cageHits>=2))this._releaseCityCage();}
 }
 _returnToEnclosure(p){
  if(p.location==='airport')p.captureOrigin='airportPolice';
  if(['police','airportPolice'].includes(p.captureOrigin)){policeImprison(this,p);return;}
  this.policeWanted?.delete(p.id);
  if(rescueReturn(this,p))return;p.cageDistrict='city';
  p.capturedT=0;p.inVehicle=false;p.shopping=false;p.caged=true;p.location='control';p.hold=null;p.cageHits=0;p.cageKeys=0;p.shell=false;p.slide=null;p.hop=null;p.under=null;
  const index=this.order.indexOf(p.id),slot=this.zoo.controlLayout.slots[index];p.x=slot[0]+.5;p.y=slot[1]+.5;p.safe=[p.x,p.y];p.grace=5;if(this.gate('city-cage').rescued)p.caged=false;else this.closeGate(this.gate('city-cage'));
 }
 _prisonEscape(prisoners){if(prisoners[0]?.location==='airport'){this._raiseAlert();for(const p of prisoners){p.policeEscapeUntil=this.time+20;p.grace=20;}for(const s of this.staff.filter(s=>s.airport)){s.state='investigate';s.path=null;s.goal=[52,397];}this.emit({k:'prisonescape',seconds:20});return;}alertPrisonEscape(this,prisoners);}
 _capture(s,p){const localAirport=p.location==='airport',policeArrest=!!s.police||localAirport;if(policeArrest&&p.policeEscapeUntil>this.time)return;if(policeArrest){if(p.uniform)compromiseUniform(this,p.uniform);p.uniform=null;p.uniformsOwned=[];p.uniformCompromised=false;p.money=0;p.outfit={};p.owned=[];p.cart=(p.cart||[]).filter(item=>item.type!=='clothes');p.shopShelf=null;p.airportCleared=null;this.checkpointWardrobe=(this.checkpointWardrobe||[]).filter(m=>m.a!==ANIMAL_IDS.indexOf(p.animal));}const car=this.cars?.find(c=>c.id===p.vehicleId);p.inVehicle=false;p.vehicleId=null;p.carKeys=[];p.carFob=null;if(car)assignCrew(this,car);cancelPrisonGame(this,p);p.arcade=null;p.captureOrigin=localAirport?'airportPolice':s.police?'police':isRescueScene(p.location)?'rescue':'city';p.chapterStation=null;p.inPlane=false;p.shopping=false;super._capture(s,p);}
 _releaseCityCage(by){this.openGate(this.gate('city-cage'),by);for(const p of this.activePlayers())if(p.caged&&p.cageDistrict==='city'){p.caged=false;p.cageHits=0;p.hold=null;p.grace=5;}this.emit({k:'cityrescue'});}
 _stepKeysAndExit(dt){if(this.flightChapter){stepRunway(this,dt);return;}stepFleet(this,dt);for(const p of this.activePlayers())recoverCityPlayer(this,p);this._stepCity(dt);stepRescue(this,dt);stepPolice(this,dt);stepPrison(this);stepAirport(this,dt);}
 _stepCity(dt){
  let bankOpened=false;
  stepCrowds(this,dt);
  for(const r of this.localControl||[])if(!r.done&&this.time>=r.at){r.done=true;if(r.scene==='bank')continue;const tile=this._nearestStaffTile(Math.floor(r.x),Math.floor(r.y));if(tile){const cops=makeKeepers([{route:[tile,...[[3,0],[0,3],[-3,0],[0,-3]].map(([dx,dy])=>[tile[0]+dx,tile[1]+dy]).filter(([x,y])=>this._staffPass(x,y))],start:0},{route:[tile,...[[3,0],[0,3],[-3,0],[0,-3]].map(([dx,dy])=>[tile[0]+dx,tile[1]+dy]).filter(([x,y])=>this._staffPass(x,y))],start:0}],2);for(const s of cops){s.id=this.nid++;s.scene=r.scene;s.state='investigate';s.goal=tile;s.animalControl=true;s.reinforcement=true;this.staff.push(s);}}}
  const crew=this.activePlayers();
  const bank=crew.filter(p=>p.location==='bank'&&!p.caged&&p.capturedT<=0);
  const {wallX,vault:bounds}=this.zoo.bankLayout;
  const vault=bank.filter(p=>p.x>wallX&&this.inRect(p.x,p.y,bounds));
  if(this.bankPoliceDispatched&&this.controlKind==='police'&&this.controlArrived&&!this.bankRepeatReady){
   this.bankEmptyFor=bank.length?0:(this.bankEmptyFor||0)+dt;
   if(this.bankEmptyFor>=120-1e-8)this._standDownBankPolice();
  }
  if(vault.length){
   this._raiseAlert();
   if(this.bankRepeatReady){
    this.bankRepeatReady=false;
    this.controlAlarm=null;
    this._callControl(20,'police');
    bankOpened=true; // Give the full countdown on the trigger tick.
   }else if(!this.bankAlarmTriggered){
    this.bankAlarmTriggered=true;
    if(this.controlKind!=='police'){this.controlAlarm=null;this._callControl(30,'police');}
   }
   const p=vault[0];
   this.vaultSearch=[Math.floor(p.x),Math.floor(p.y)];
   for(const s of this.staff.filter(s=>s.police&&s.scene==='bank')){
    for(const q of vault)if(this.detectable(q)&&this._policeVisible(s,q))policeExpose(this,q);
    if(s.state==='chase'||s.downUntil>this.time)continue;
    if(s.goal?.[0]!==this.vaultSearch[0]||s.goal?.[1]!==this.vaultSearch[1]){
     s.goal=[...this.vaultSearch];s.path=null;s.look=0;
    }
    s.state='investigate';
   }
  }

  if(crew.length&&crew.every(p=>p.caged&&p.cageHits>=2))this._releaseCityCage();
  for(const p of crew){
   if(p.vaultDone)continue;
   const valid=bank.includes(p)&&p.connected&&p.hold?.kind==='cityVault'&&p.input.e&&dist(p.x,p.y,...this.zoo.bankLayout.wheel.map(v=>v+.5))<2.8;
   p.wheelTime=valid?(p.wheelTime||0)+dt:0;
   if(p.wheelTime>=3){p.vaultDone=true;p.hold=null;this.msg(p,'Your vault turn is complete');}
  }
  this.vaultProgress=crew.length?Math.min(...crew.map(p=>p.vaultDone?3:p.wheelTime||0)):0;
  if(this.vaultProgress>=3&&!this.gate('city-vault').state){
   this.openGate(this.gate('city-vault'));
   for(const p of crew)if(p.hold?.kind==='cityVault')p.hold=null;
   this.emit({k:'vaultopen'});
   if(!this.bankAlarmTriggered){
    this.bankAlarmTriggered=true;
    this.controlAlarm=null;
    this._callControl(30,'police');
    bankOpened=true;
   }
  }
  if(this.controlAlarm!==null&&!bankOpened){
   this.controlAlarm=this.controlAlarm<=dt+1e-8?0:this.controlAlarm-dt;
   if(this.controlAlarm===0)this._dispatchBankResponse(bank,crew.length);
  }
 }
 _dispatchBankResponse(bank,teamSize){
  const police=this.controlKind==='police';
  const repeat=!!this.bankPoliceDispatched;
  this.controlAlarm=null;
  this.controlArrived=true;
  if(police){
   const door=this.zoo.interiors.bank.exit;
   const routes=[{route:[door,[21,148],[21,141],[15,145]],start:0},
    {route:[[door[0]+1,door[1]],[21,148],[21,141],[19,148]],start:0}];
   for(const s of makeKeepers(routes,2)){
    Object.assign(s,{id:this.nid++,scene:'bank',police:true,bankResponse:true,reinforcement:true,
     state:'investigate',goal:this.vaultSearch?[...this.vaultSearch]:[21,141]});
    this.staff.push(s);
   }
   this.bankPoliceDispatched=true;
   this.bankEmptyFor=0;
  }else for(const p of bank)this._capture({},p);
  if(!police||!repeat){
   const routes=[{route:[[70,44],[88,44],[88,76],[70,76]],start:0},
    {route:[[126,76],[88,76],[88,44],[126,44]],start:0}];
   for(const s of makeKeepers(routes,streetResponseCount(teamSize))){
    Object.assign(s,{id:this.nid++,scene:'street',police,reinforcement:true,bankResponse:police});
    this.staff.push(s);
   }
  }
  if(police)startPolicePatrols(this);
  this._raiseAlert();
  this.emit({k:'controlarrived',kind:this.controlKind,repeat:police&&repeat});
 }
 _standDownBankPolice(){
  const leaving=new Set(this.staff.filter(s=>s.bankResponse).map(s=>s.id));
  this.staff=this.staff.filter(s=>!leaving.has(s.id));
  const departedCars=new Set(this.cars.filter(c=>c.police&&!c.stolen&&leaving.has(c.driver)&&
   !this.activePlayers().some(p=>p.inVehicle&&p.vehicleId===c.id)).map(c=>c.id));
  this.cars=this.cars.filter(c=>!departedCars.has(c.id));
  for(const s of this.staff)if(departedCars.has(s.carId))s.carId=null;
  this.rebuildBlock();
  this.police.active=this.staff.some(s=>s.police&&!s.airport)||!!this.police.backupQueue?.length;
  this.controlArrived=false;
  this.bankRepeatReady=true;
  this.bankEmptyFor=0;
  this.vaultSearch=null;
  this.emit({k:'bankpoliceleft'});
 }

 _stepCityVisits(){for(const d of this.zoo.destinations)if(!this.visited.has(d.id)&&dist(this.vehicle.x,this.vehicle.y,d.x,d.y)<3&&Math.abs(this.vehicle.speed)<.7){this.visited.add(d.id);this.emit({k:'cityvisit',name:d.name});}}
 objectives(){const o=super.objectives();o.stage='city';o.parking.city={destinations:this.zoo.destinations.map(d=>({...d,visited:!!this.visited?.has(d.id)})),visited:this.visited?.size||0,selected:this.vehicle.values.navigation,alarm:this.controlAlarm??null,alarmKind:this.controlKind,alarmLimit:this.controlLimit,arrived:!!this.controlArrived,repeat:!!this.bankPoliceDispatched&&this.controlLimit===20,vaultOpen:!!this.gate('city-vault')?.state,vaultProgress:this.vaultProgress||0,vaultCash:this.vaultCash??12000,need:this.activePlayers().length,captured:this.activePlayers().filter(p=>p.caged&&p.cageDistrict!=='police'&&p.cageDistrict!=='rescue'&&p.cageDistrict!=='airport').length,airportImprisoned:this.activePlayers().filter(p=>p.caged&&p.cageDistrict==='airport').length,imprisoned:this.activePlayers().filter(p=>p.caged&&['police','airport'].includes(p.cageDistrict)).length};return o;}
 personal(pid){const o=Game.prototype.personal.call(this,pid),p=this.players.get(pid);if(!o)return o;if(o.hold&&p.hold){const h=p.hold;if(h.kind==='rescueTeam')o.hold.p=Math.min(1,(h.t||0)/2.5);if(h.kind==='rescueBrace')o.hold.p=Math.min(1,this.rescue.cageProgress/1.5);if(h.kind==='cityVault')o.hold.p=Math.min(1,(p.wheelTime||0)/3);}
 o.vaultDone=!!p.vaultDone;o.vehicle=fleetPersonal(this,p);o.carPush=pushPersonal(p);o.fob=!!(p.carFob||p.cageKeys);if(o.vehicle){o.pe=null;o.ps=null;}o.special=o.special||p.inVehicle||p.chapterStation!=null||p.inPlane;Object.assign(o,rescuePersonal(this,p));o.airportCleared=p.airportCleared;o.airportPaid=p.airportPaid; o.prison=prisonPersonal(this,p);o.arcade=arcadePersonal(this,p);o.special=o.special||p.prisonGame!=null||!!p.arcade;o.city={keys:[...(p.staffKeys||[])],wanted:wantedInRescue(this,p)||policeRecognized(this,p),...policePersonal(this,p),money:p.money||0,location:p.location||'street',disguised:isDisguised(p),owned:p.owned||[],outfit:p.outfit||{},cageHits:p.cageHits||0,shopping:!!p.shopping,...shopPersonal(this,p),tools:p.tools||[],toolShop:p.location==='hardware',catalog:shopPersonal(this,p).catalog};const car=this.cars.find(c=>c.id===p.vehicleId);if(o.vehicle&&car?.owners.navigation===pid)o.gps={...gpsFor(this,car),destinations:this.zoo.destinations.map(d=>d.name)};return o;}
 snapshot(){const s=super.snapshot();s.rescue=rescuePublic(this);s.cars=this.cars.map(publicCar);s.humans=(this.humans||[]).map(n=>({id:n.id,scene:n.scene||'street',x:n.x,y:n.y,d:n.angle,asleep:n.asleep,color:n.color,visitor:!!n.visitor,moving:!!n.moving,running:!!n.panic,calling:(n.phoneUntil||0)>this.time,empty:n.wallet===0}));s.st=s.st.map((q,i)=>({...q,police:!!this.staff[i].police,scene:this.staff[i].scene||'street',inCar:!!this.staff[i].inCar,keysLooted:!!this.staff[i].keysLooted}));s.pl=s.pl.map(q=>{const p=this.players.get(q.id);return {...q,tool:p.hold?.tool||null,outfit:p.outfit||{},location:p.location,cageDistrict:p.cageDistrict,plane:!!p.inPlane,carId:p.vehicleId,disguised:isDisguised(p)};});return s;}
 results(){return {...super.results(),zoo:this.flightChapter?'Wildwing takeoff':this.zoo.name,stage:this.flightChapter?'takeoff':'city',next:this.flightChapter?null:'takeoff',flightEscaped:this.rescue.flight.phase==='departed',districtRescued:this.rescue.animals.filter(a=>a.state==='escaped').length,districtTotal:this.rescue.animals.length};}
}
